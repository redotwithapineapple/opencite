import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";

const UID_COOKIE = "oc_uid";
const UID_RE = /^[a-zA-Z0-9-]{16,64}$/;

export function secureCookies(): boolean {
  return (
    process.env.PUBLIK_COOKIE_SECURE === "1" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production"
  );
}

export async function readUserId(): Promise<string | null> {
  const jar = await cookies();
  const value = jar.get(UID_COOKIE)?.value;
  return value && UID_RE.test(value) ? value : null;
}

export async function getOrCreateUserId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(UID_COOKIE)?.value;
  if (existing && UID_RE.test(existing)) return existing;
  const id = randomUUID();
  jar.set(UID_COOKIE, id, {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: 180 * 24 * 60 * 60,
  });
  return id;
}
