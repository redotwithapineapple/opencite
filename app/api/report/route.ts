import { NextResponse, type NextRequest } from "next/server";
import { APP_SLUG, APP_VERSION, keyFor } from "@/lib/publik";
import { readUserId } from "@/lib/request-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ORIGIN = process.env.PUBLIK_ORIGIN || "https://publikhq.com";

export async function POST(request: NextRequest) {
  const app = request.nextUrl.searchParams.get("app") ?? APP_SLUG;
  if (app !== APP_SLUG) {
    return NextResponse.json({ ok: false, error: "This report form is for OpenCite." }, { status: 400 });
  }

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "The report could not be read. Please try again." },
      { status: 400 },
    );
  }

  const description = String(incoming.get("description") ?? "").trim();
  const email = String(incoming.get("email") ?? "").trim();
  if (description.length < 10) {
    return NextResponse.json(
      { ok: false, error: "Tell us a little more about what went wrong." },
      { status: 400 },
    );
  }
  if (description.length > 5000) {
    return NextResponse.json(
      { ok: false, error: "The report is too long. Keep it under 5,000 characters." },
      { status: 400 },
    );
  }
  if (email && (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return NextResponse.json({ ok: false, error: "That email address does not look valid." }, { status: 400 });
  }

  const screenshots = incoming
    .getAll("screenshots")
    .filter((item): item is File => typeof item === "object" && item !== null && "arrayBuffer" in item)
    .slice(0, 3);
  for (const file of screenshots) {
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { ok: false, error: "Each screenshot must be smaller than 5 MB." },
        { status: 400 },
      );
    }
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
      return NextResponse.json(
        { ok: false, error: "Screenshots must be PNG, JPEG or WebP images." },
        { status: 400 },
      );
    }
  }

  const out = new FormData();
  out.set("appSlug", APP_SLUG);
  out.set("surface", "in_app");
  out.set("appVersion", APP_VERSION);
  out.set("platform", "web");
  out.set("description", description);
  if (email) out.set("email", email);
  screenshots.forEach((file, index) => {
    out.append("screenshots", file, file.name || `screenshot-${index + 1}.jpg`);
  });

  const headers: Record<string, string> = {};
  const userId = await readUserId();
  if (userId) {
    const key = await keyFor(userId).catch(() => null);
    if (key) headers.Authorization = `Bearer ${key}`;
  }

  let res: Response;
  try {
    res = await fetch(`${ORIGIN}/api/report`, {
      method: "POST",
      headers,
      body: out,
      signal: AbortSignal.timeout(55_000),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "We could not reach the report service. Your message is still here — try again." },
      { status: 504 },
    );
  }

  const data = (await res.json().catch(() => null)) as
    | { ok?: boolean; error?: string | { message?: string }; statusPath?: string }
    | null;
  if (res.ok && data?.ok) {
    return NextResponse.json({ ok: true, statusPath: data.statusPath ?? null });
  }
  const rawError = data?.error;
  const message =
    typeof rawError === "string"
      ? rawError
      : typeof rawError?.message === "string"
        ? rawError.message
        : "The report could not be sent right now. Your message is still here — try again.";
  return NextResponse.json(
    { ok: false, error: message },
    { status: res.status >= 400 ? res.status : 502 },
  );
}
