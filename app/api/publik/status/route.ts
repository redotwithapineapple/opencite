import { NextResponse, type NextRequest } from "next/server";
import {
  ensureUser,
  publikConfigured,
  setUsage,
  trackActive,
} from "@/lib/publik";
import { getOrCreateUserId } from "@/lib/request-user";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!publikConfigured()) {
    return NextResponse.json(
      { configured: false, state: "unconfigured" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const userId = await getOrCreateUserId();
  const state = await ensureUser(userId);
  if (state.state === "claimed") {
    await trackActive(userId).catch(() => undefined);
  }
  return NextResponse.json(
    { configured: true, ...state },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!publikConfigured()) {
    return NextResponse.json(
      { ok: false, error: "publik is not configured on this server." },
      { status: 400 },
    );
  }
  const body = (await request.json().catch(() => null)) as { usage?: unknown } | null;
  if (typeof body?.usage !== "boolean") {
    return NextResponse.json(
      { ok: false, error: "Send usage as true or false." },
      { status: 400 },
    );
  }
  const userId = await getOrCreateUserId();
  const state = await ensureUser(userId);
  if (state.state !== "claimed") {
    return NextResponse.json(
      { ok: false, error: "Sign in with publik first." },
      { status: 403 },
    );
  }
  await setUsage(userId, body.usage);
  return NextResponse.json({ ok: true, usage: body.usage });
}
