import { NextResponse } from "next/server";
import { planFor, publikConfigured } from "@/lib/publik";
import { readUserId } from "@/lib/request-user";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!publikConfigured()) {
    return NextResponse.json(
      { insideUrl: null, url: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const userId = await readUserId();
  if (!userId) return NextResponse.json({ insideUrl: null, url: null });
  const plan = await planFor(userId).catch(() => ({ insideUrl: null, url: null }));
  return NextResponse.json(plan, { headers: { "Cache-Control": "no-store" } });
}
