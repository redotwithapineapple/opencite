import { NextResponse, type NextRequest } from "next/server";
import { OpenAlexError, fetchGraph } from "@/lib/openalex";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const id = (request.nextUrl.searchParams.get("id") ?? "").trim();
  if (!/^[A-Z]\d+$/.test(id)) {
    return NextResponse.json(
      { error: { code: "not_found", message: "That paper id is not valid." } },
      { status: 400 },
    );
  }
  try {
    const data = await fetchGraph(id);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OpenAlexError) {
      const headers: Record<string, string> = {};
      if (error.retryAfter) headers["Retry-After"] = String(Math.ceil(error.retryAfter));
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
            retryAfter: error.retryAfter,
          },
        },
        { status: error.status, headers },
      );
    }
    return NextResponse.json(
      {
        error: {
          code: "upstream_error",
          message: "OpenAlex returned an unexpected response. Please try again.",
        },
      },
      { status: 502 },
    );
  }
}
