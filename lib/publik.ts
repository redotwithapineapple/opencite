import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";
import { cookies } from "next/headers";

export const APP_SLUG = "opencite";
export const APP_VERSION = "1.0.0";
export const USES_AI = true;
const ORIGIN = process.env.PUBLIK_ORIGIN || "https://publikhq.com";
export const DEFAULT_BASE_URL = `${ORIGIN}/api/v1`;
export const MODELS = {
  fast: "publik-fast",
  balanced: "publik-balanced",
  smart: "publik-smart",
} as const;
const CLAIMED_RECHECK_MS = 10 * 60_000;
const UNREACHABLE = "publik is not reachable. Check your connection.";
const STORE_COOKIE = "oc_publik";
const MAX_COOKIE_AGE = 180 * 24 * 60 * 60;

export interface PublikUsage {
  usedPercent: number | null;
  remainingPercent: number | null;
  prepaidRemainingPercent: number | null;
  resetsAt: string | null;
  planLabel: string | null;
  handle: string | null;
}

export interface PublikUser extends PublikUsage {
  installId: string;
  key: string;
  generation: number;
  claimed: boolean;
  checkedAt: number;
  hasPlan: boolean;
  topUpUrl: string | null;
  seenAt: number;
  eventAt: number;
  usage?: boolean;
}

export interface PublikStore {
  get(userId: string): Promise<PublikUser | null>;
  set(userId: string, user: PublikUser): Promise<void>;
  delete(userId: string): Promise<void>;
}

export type UserState =
  | ({ state: "claimed"; hasPlan: boolean; topUpUrl: string | null; usageEnabled: boolean } & PublikUsage)
  | { state: "sign_in"; claimUrl: string; embedUrl: string | null }
  | { state: "unreachable"; message: string };

export function publikConfigured(): boolean {
  const token = process.env.PUBLIK_APP_TOKEN?.trim() ?? "";
  const secret = process.env.PUBLIK_INSTALL_SECRET ?? "";
  return token.startsWith("pat_") && secret.length >= 32;
}

/* ------------------------------------------------------------------ */
/* Encrypted HttpOnly cookie store: no key ever reaches the browser    */
/* ------------------------------------------------------------------ */

function encryptionKey(): Buffer {
  const secret = process.env.PUBLIK_INSTALL_SECRET ?? "";
  return createHash("sha256").update(`opencite-store\n${secret}`).digest();
}

function encryptRecord(userId: string, user: PublikUser): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const body = Buffer.from(JSON.stringify({ userId, user }), "utf8");
  const encrypted = Buffer.concat([cipher.update(body), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptRecord(value: string | undefined): { userId: string; user: PublikUser } | null {
  if (!value) return null;
  try {
    const [ivPart, tagPart, bodyPart] = value.split(".");
    if (!ivPart || !tagPart || !bodyPart) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivPart, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const raw = Buffer.concat([
      decipher.update(Buffer.from(bodyPart, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(raw) as { userId?: unknown; user?: PublikUser };
    if (typeof parsed.userId !== "string" || !parsed.user?.key) return null;
    return { userId: parsed.userId, user: parsed.user };
  } catch {
    return null;
  }
}

const cookieStore: PublikStore = {
  async get(userId) {
    const jar = await cookies();
    const record = decryptRecord(jar.get(STORE_COOKIE)?.value);
    return record && record.userId === userId ? record.user : null;
  },
  async set(userId, user) {
    const jar = await cookies();
    const secure =
      process.env.PUBLIK_COOKIE_SECURE === "1" || process.env.VERCEL === "1" || process.env.VERCEL_ENV === "production";
    jar.set(STORE_COOKIE, encryptRecord(userId, user), {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: MAX_COOKIE_AGE,
    });
  },
  async delete() {
    const jar = await cookies();
    jar.delete(STORE_COOKIE);
  },
};

/* ------------------------------------------------------------------ */
/* Publik hosted-web module (adapted from publikhq.com/sdk/publik.server.ts.md) */
/* ------------------------------------------------------------------ */

export function installIdFor(userId: string, generation = 0): string {
  const secret = process.env.PUBLIK_INSTALL_SECRET ?? "";
  if (secret.length < 32) {
    throw new Error("Set PUBLIK_INSTALL_SECRET on the server: 32 or more random characters.");
  }
  const h = createHmac("sha256", secret)
    .update(`${APP_SLUG}\n${userId}\n${generation}`)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${
    "89ab"[parseInt(h[16]!, 16) & 3]
  }${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function mint(
  installId: string,
): Promise<{ status: number; key: string | null; type: string | null; message: string | null }> {
  const token = process.env.PUBLIK_APP_TOKEN?.trim() ?? "";
  if (!token.startsWith("pat_")) {
    throw new Error("The server has no publik app token. Set PUBLIK_APP_TOKEN.");
  }
  const res = await fetch(`${ORIGIN}/api/v1/installs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      app_token: token,
      app_slug: APP_SLUG,
      app_version: APP_VERSION,
      os: "web",
      install_id: installId,
      disclosure_version: 1,
      dialects: ["chat_completions"],
    }),
  });
  const b = (await res.json().catch(() => ({}))) as Record<string, any>;
  return {
    status: res.status,
    key: typeof b.key === "string" && b.key.startsWith("pk_") ? b.key : null,
    type: b.error?.type ?? null,
    message: b.error?.message ?? null,
  };
}

const pending = new Map<string, Promise<PublikUser>>();

function provision(userId: string, from: number): Promise<PublikUser> {
  const running = pending.get(userId);
  if (running) return running;
  const work = (async () => {
    for (let generation = from; generation < from + 8; generation++) {
      const installId = installIdFor(userId, generation);
      const r = await mint(installId);
      if (r.status === 201 && r.key) {
        const u: PublikUser = {
          installId,
          key: r.key,
          generation,
          claimed: false,
          checkedAt: 0,
          hasPlan: false,
          topUpUrl: null,
          seenAt: 0,
          eventAt: 0,
          usedPercent: null,
          remainingPercent: null,
          prepaidRemainingPercent: null,
          resetsAt: null,
          planLabel: null,
          handle: null,
        };
        await cookieStore.set(userId, u);
        return u;
      }
      if (r.status === 200) {
        for (let i = 0; i < 3; i++) {
          await new Promise((done) => setTimeout(done, 400));
          const u = await cookieStore.get(userId);
          if (u?.installId === installId) return u;
        }
        continue;
      }
      if (r.type === "install_revoked") continue;
      throw new Error(r.message ?? `publik could not set up this person (${r.status}).`);
    }
    throw new Error("publik could not set up this person.");
  })();
  pending.set(userId, work);
  return work.finally(() => pending.delete(userId));
}

async function readWallet(
  key: string,
): Promise<{ wallet: Record<string, any> | null; ended: boolean; message: string | null }> {
  const res = await fetch(`${ORIGIN}/api/v1/wallet`, {
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(15_000),
  });
  const b = (await res.json().catch(() => null)) as Record<string, any> | null;
  if (res.ok && typeof b?.claim_state === "string") {
    return { wallet: b, ended: false, message: null };
  }
  const busy = res.status === 408 || res.status === 429 || res.status >= 500;
  return {
    wallet: null,
    ended: (res.status === 401 || res.status === 403) && typeof b?.error?.type === "string",
    message: busy ? null : (b?.error?.message ?? null),
  };
}

function percentOf(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
}

function usageFromWallet(w: Record<string, any>): PublikUsage {
  return {
    usedPercent: percentOf(w.used_percent),
    remainingPercent: percentOf(w.remaining_percent),
    prepaidRemainingPercent: percentOf(w.prepaid_remaining_percent),
    resetsAt: typeof w.resets_at === "string" ? w.resets_at : null,
    planLabel: typeof w.plan?.label === "string" ? w.plan.label : null,
    handle: typeof w.account?.handle === "string" ? w.account.handle : null,
  };
}

const claimedState = (u: PublikUser): Extract<UserState, { state: "claimed" }> => ({
  state: "claimed",
  hasPlan: u.hasPlan,
  topUpUrl: u.topUpUrl,
  usedPercent: u.usedPercent ?? null,
  remainingPercent: u.remainingPercent ?? null,
  prepaidRemainingPercent: u.prepaidRemainingPercent ?? null,
  resetsAt: u.resetsAt ?? null,
  planLabel: u.planLabel ?? null,
  handle: u.handle ?? null,
  usageEnabled: u.usage !== false,
});

export async function ensureUser(userId: string): Promise<UserState> {
  try {
    let u = (await cookieStore.get(userId)) ?? (await provision(userId, 0));
    if (u.claimed && Date.now() - u.checkedAt < CLAIMED_RECHECK_MS) return claimedState(u);
    for (let fresh = 0; ; fresh++) {
      const r = await readWallet(u.key);
      if (r.ended && fresh === 0) {
        await cookieStore.delete(userId);
        u = await provision(userId, u.generation + 1);
        continue;
      }
      if (!r.wallet) {
        return u.claimed && !r.ended ? claimedState(u) : { state: "unreachable", message: r.message ?? UNREACHABLE };
      }
      const w = r.wallet;
      const usage = usageFromWallet(w);
      u = {
        ...u,
        ...usage,
        claimed: w.claim_state === "claimed",
        checkedAt: Date.now(),
        hasPlan: (w.plan?.kind ?? "none") !== "none" || (w.balance_micros ?? 0) > 0,
        topUpUrl: w.top_up_url ?? null,
      };
      await cookieStore.set(userId, u);
      if (u.claimed) return claimedState(u);
      const embedUrl: string | null =
        w.embed_url ??
        (w.claim_url ? String(w.claim_url).replace("/claim/", "/embed/claim/") : null);
      return {
        state: "sign_in",
        claimUrl: w.claim_url ?? `${ORIGIN}/wallet`,
        embedUrl,
      };
    }
  } catch (e) {
    const known = await cookieStore.get(userId).catch(() => null);
    if (known?.claimed) return claimedState(known);
    const offline =
      e instanceof TypeError || (e instanceof Error && /abort|timeout/i.test(e.name));
    return {
      state: "unreachable",
      message: offline ? UNREACHABLE : e instanceof Error ? e.message : String(e),
    };
  }
}

export async function keyFor(userId: string): Promise<string | null> {
  const u = await cookieStore.get(userId);
  return u?.claimed ? u.key : null;
}

function publikPage(url: unknown, path: string): string | null {
  try {
    const u = new URL(String(url));
    return u.origin === new URL(ORIGIN).origin && u.pathname.startsWith(path) ? u.href : null;
  } catch {
    return null;
  }
}

export function insideUrlOf(
  e: { plan_embed_url?: unknown; embed_url?: unknown } | null | undefined,
): string | null {
  return publikPage(e?.plan_embed_url, "/embed/plan/") ?? publikPage(e?.embed_url, "/embed/claim/");
}

export function topUpUrlFrom402(body: unknown): {
  message: string;
  url: string | null;
  insideUrl: string | null;
  why: string | null;
  features: string[];
} {
  const e = (body as {
    error?: {
      message?: string;
      top_up_url?: string;
      plan_embed_url?: string | null;
      embed_url?: string | null;
      why?: string;
      features?: unknown;
    };
  } | null)?.error;
  return {
    message: e?.message ?? "Not enough publik API balance.",
    url: e?.top_up_url ?? null,
    insideUrl: insideUrlOf(e),
    why: typeof e?.why === "string" ? e.why : null,
    features: Array.isArray(e?.features) ? e!.features.filter((x: unknown): x is string => typeof x === "string") : [],
  };
}

export async function planFor(
  userId: string,
): Promise<{ insideUrl: string | null; url: string | null }> {
  const u = await cookieStore.get(userId);
  if (!u) return { insideUrl: null, url: null };
  const w = (await readWallet(u.key).catch(() => null))?.wallet ?? null;
  return { insideUrl: insideUrlOf(w), url: w?.top_up_url ?? u.topUpUrl };
}

/* ------------------------------------------------------------------ */
/* Usage counting: app_opened, then active_session every 30 minutes    */
/* ------------------------------------------------------------------ */

const interval = () => {
  const s = Number(process.env.PUBLIK_TELEMETRY_INTERVAL_SECONDS);
  return (s >= 1 && s <= 86_400 ? s : 1_800) * 1000;
};

function usageOff(u: PublikUser): boolean {
  const dnt = (process.env.DO_NOT_TRACK ?? "").trim().toLowerCase();
  if (dnt !== "" && dnt !== "0" && dnt !== "false") return true;
  if (["0", "false", "off"].includes((process.env.PUBLIK_TELEMETRY ?? "").trim().toLowerCase())) return true;
  return u.usage === false;
}

export async function setUsage(userId: string, on: boolean): Promise<void> {
  const u = await cookieStore.get(userId);
  if (u) await cookieStore.set(userId, { ...u, usage: on });
}

async function track(userId: string, openOnly: boolean): Promise<void> {
  const say = (r: unknown) => {
    if (process.env.PUBLIK_TELEMETRY_DEBUG === "1") process.stderr.write(`publik-telemetry: ${r}\n`);
  };
  try {
    const u = await cookieStore.get(userId);
    if (!u?.claimed) return;
    if (usageOff(u)) return say("off (opt-out)");
    const now = Date.now();
    const every = interval();
    const event =
      now - u.seenAt > every
        ? "app_opened"
        : !openOnly && now - u.eventAt >= every
          ? "active_session"
          : null;
    if (event || now - u.seenAt > Math.min(60_000, every / 4)) {
      await cookieStore.set(userId, { ...u, seenAt: now, eventAt: event ? now : u.eventAt });
    }
    if (!event) return;
    const res = await fetch(process.env.PUBLIK_TELEMETRY_URL || `${ORIGIN}/api/v1/telemetry`, {
      method: "POST",
      signal: AbortSignal.timeout(5_000),
      headers: { "content-type": "application/json", authorization: `Bearer ${u.key}` },
      body: JSON.stringify({
        v: 1,
        app: APP_SLUG,
        install_id: u.installId,
        event,
        app_version: APP_VERSION.replace(/^v/i, ""),
        os: "web",
      }),
    });
    say(`${event} -> ${res.status}`);
  } catch (e) {
    say(`error ${e instanceof Error ? e.name : ""}`);
  }
}

export const trackOpen = (userId: string) => track(userId, true);
export const trackActive = (userId: string) => track(userId, false);
