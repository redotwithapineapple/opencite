import { NextResponse, type NextRequest } from "next/server";
import { OpenAlexError, searchWorks } from "@/lib/openalex";
import type { SearchFilters, SearchScope, SortKey } from "@/lib/types";

export const dynamic = "force-dynamic";

const SORTS: SortKey[] = ["relevance", "cited", "newest"];
const SCOPES: SearchScope[] = ["all", "title_abstract", "author", "doi"];

function numberOrNull(value: string | null): number | null {
  if (value == null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").slice(0, 300);
  const sortRaw = sp.get("sort") as SortKey;
  const scopeRaw = sp.get("scope") as SearchScope;
  const filters: SearchFilters = {
    from: numberOrNull(sp.get("from")),
    to: numberOrNull(sp.get("to")),
    oaOnly: sp.get("oa") === "1" || sp.get("oa") === "true",
    minCitations: numberOrNull(sp.get("minCites")),
    sort: SORTS.includes(sortRaw) ? sortRaw : "relevance",
    scope: SCOPES.includes(scopeRaw) ? scopeRaw : "all",
  };
  const page = Math.max(1, Math.min(50, numberOrNull(sp.get("page")) ?? 1));

  try {
    const data = await searchWorks({ q, filters, page });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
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
