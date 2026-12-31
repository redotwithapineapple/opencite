import { cleanDoiInput } from "./format";
import type {
  GraphData,
  GraphLink,
  GraphNode,
  Paper,
  SearchFilters,
  SearchResponse,
} from "./types";

const API_BASE = "https://api.openalex.org";

const WORK_SELECT = [
  "id",
  "doi",
  "display_name",
  "publication_year",
  "publication_date",
  "cited_by_count",
  "type",
  "authorships",
  "primary_location",
  "best_oa_location",
  "open_access",
  "abstract_inverted_index",
  "referenced_works",
  "related_works",
  "cited_by_api_url",
  "biblio",
  "keywords",
  "topics",
  "is_retracted",
].join(",");

const PRIOR_LIMIT = 16;
const DERIVATIVE_LIMIT = 14;
const RELATED_LIMIT = 8;
const SEARCH_PER_PAGE = 20;

export class OpenAlexError extends Error {
  code: "rate_limited" | "not_found" | "upstream_error";
  status: number;
  retryAfter: number | null;

  constructor(
    code: OpenAlexError["code"],
    message: string,
    status = 502,
    retryAfter: number | null = null,
  ) {
    super(message);
    this.name = "OpenAlexError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const cache = new Map<string, { at: number; data: unknown }>();
const inFlight = new Map<string, Promise<unknown>>();

function apiKey(): string {
  return (process.env.OPENALEX_API_KEY ?? "").trim();
}

function mailto(): string {
  return (process.env.OPENALEX_MAILTO ?? "").trim();
}

function withAuth(url: URL): URL {
  const key = apiKey();
  const email = mailto();
  if (key) url.searchParams.set("api_key", key);
  else if (email) url.searchParams.set("mailto", email);
  return url;
}

function friendlyRateLimit(seconds: number | null): string {
  const wait = seconds && seconds > 0 ? ` about ${seconds} seconds` : " a moment";
  return `OpenAlex is busy right now. Try again in${wait}.`;
}

async function oaFetch<T>(url: URL, ttlMs = 5 * 60_000): Promise<T> {
  const href = withAuth(url).toString();
  const hit = cache.get(href);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;

  const existing = inFlight.get(href);
  if (existing) return existing as Promise<T>;

  const work = (async () => {
    const headers: Record<string, string> = { Accept: "application/json" };
    const email = mailto();
    headers["User-Agent"] = `OpenCite/1.0${email ? ` (mailto:${email})` : ""}`;
    let res: Response;
    try {
      res = await fetch(href, {
        headers,
        next: { revalidate: Math.max(60, Math.round(ttlMs / 1000)) },
      });
    } catch {
      throw new OpenAlexError(
        "upstream_error",
        "OpenAlex could not be reached. Check your connection and try again.",
        502,
      );
    }
    const data = (await res.json().catch(() => null)) as
      | (Record<string, unknown> & { error?: string; message?: string; meta?: { count?: number } })
      | null;
    if (!res.ok || !data || data.error) {
      const retryHeader = Number(res.headers.get("retry-after") ?? "");
      const retryBody = Number((data as { retryAfter?: number } | null)?.retryAfter ?? "");
      const retryAfter =
        Number.isFinite(retryHeader) && retryHeader > 0
          ? retryHeader
          : Number.isFinite(retryBody) && retryBody > 0
            ? retryBody
            : null;
      const message = String(data?.message ?? data?.error ?? "");
      if (res.status === 429 || /rate limit/i.test(message)) {
        throw new OpenAlexError("rate_limited", friendlyRateLimit(retryAfter), 429, retryAfter);
      }
      if (res.status === 404) {
        throw new OpenAlexError("not_found", "That paper could not be found in OpenAlex.", 404);
      }
      throw new OpenAlexError(
        "upstream_error",
        "OpenAlex returned an unexpected response. Please try again.",
        502,
      );
    }
    cache.set(href, { at: Date.now(), data });
    if (cache.size > 400) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    return data as T;
  })();

  inFlight.set(href, work);
  try {
    return await work;
  } finally {
    inFlight.delete(href);
  }
}

/* ------------------------------------------------------------------ */
/* Normalization                                                       */
/* ------------------------------------------------------------------ */

type RawIndex = Record<string, number[]> | null | undefined;

export function reconstructAbstract(index: RawIndex): string | null {
  if (!index || typeof index !== "object") return null;
  const words: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const position of positions) {
      if (typeof position === "number") words.push([position, word]);
    }
  }
  if (!words.length) return null;
  words.sort((a, b) => a[0] - b[0]);
  return words
    .map(([, word]) => word)
    .join(" ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

function stripId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.match(/([A-Z]\d+)$/);
  return match ? match[1] : value.split("/").pop() || null;
}

type RawWork = Record<string, any>;

export function normalizeWork(work: RawWork): Paper {
  const rawAuthors = Array.isArray(work.authorships) ? work.authorships : [];
  const authors = rawAuthors
    .slice(0, 60)
    .map((a: RawWork) => ({
      id: stripId(a?.author?.id),
      name: String(a?.author?.display_name ?? a?.raw_author_name ?? "").trim(),
    }))
    .filter((a: { name: string }) => a.name.length > 0);

  const primary = work.primary_location ?? null;
  const best = work.best_oa_location ?? null;
  const source = primary?.source ?? best?.source ?? null;
  const venue =
    source?.display_name ??
    primary?.raw_source_name ??
    best?.raw_source_name ??
    null;

  const doiRaw = typeof work.doi === "string" ? work.doi : null;
  const doi = doiRaw ? doiRaw.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "") : null;
  const oaUrl =
    best?.landing_page_url ??
    work.open_access?.oa_url ??
    (work.open_access?.is_oa ? primary?.landing_page_url : null) ??
    null;
  const pdfUrl =
    best?.pdf_url ??
    primary?.pdf_url ??
    (typeof oaUrl === "string" && /\.pdf(\?|$)/i.test(oaUrl) ? oaUrl : null) ??
    null;

  const fieldNames: string[] = [];
  const pushField = (value: unknown) => {
    if (typeof value !== "string") return;
    const clean = value.trim();
    if (!clean) return;
    if (!fieldNames.some((f) => f.toLowerCase() === clean.toLowerCase())) fieldNames.push(clean);
  };
  if (Array.isArray(work.keywords)) {
    for (const k of work.keywords) pushField(k?.display_name);
  }
  if (Array.isArray(work.topics)) {
    for (const t of work.topics) pushField(t?.display_name);
  }

  const biblio = work.biblio ?? {};
  const asText = (v: unknown) => (v == null ? null : String(v));

  return {
    id: stripId(work.id) ?? String(work.id ?? ""),
    doi,
    title: String(work.display_name ?? work.title ?? "Untitled work").trim(),
    year: typeof work.publication_year === "number" ? work.publication_year : null,
    date: typeof work.publication_date === "string" ? work.publication_date : null,
    citations: typeof work.cited_by_count === "number" ? work.cited_by_count : 0,
    type: typeof work.type === "string" ? work.type : null,
    authors,
    authorCount: Math.max(rawAuthors.length, authors.length),
    venue,
    abstract: reconstructAbstract(work.abstract_inverted_index),
    pdfUrl,
    landingUrl: primary?.landing_page_url ?? (doi ? `https://doi.org/${doi}` : null),
    oaUrl,
    isOa: Boolean(work.open_access?.is_oa || best?.is_oa),
    referencedWorks: Array.isArray(work.referenced_works)
      ? work.referenced_works.map(stripId).filter((v: string | null): v is string => Boolean(v))
      : [],
    relatedWorks: Array.isArray(work.related_works)
      ? work.related_works.map(stripId).filter((v: string | null): v is string => Boolean(v))
      : [],
    citedByApiUrl: typeof work.cited_by_api_url === "string" ? work.cited_by_api_url : null,
    fields: fieldNames.slice(0, 6),
    biblio: {
      volume: asText(biblio.volume),
      issue: asText(biblio.issue),
      firstPage: asText(biblio.first_page),
      lastPage: asText(biblio.last_page),
    },
    isRetracted: Boolean(work.is_retracted),
  };
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

export interface SearchInput {
  q: string;
  filters: SearchFilters;
  page: number;
}

function workUrl(params: URLSearchParams): URL {
  const url = new URL(`${API_BASE}/works`);
  url.search = params.toString();
  return url;
}

export async function searchWorks(input: SearchInput): Promise<SearchResponse> {
  const started = Date.now();
  const q = input.q.trim().slice(0, 300);
  const page = Math.max(1, Math.min(50, Math.floor(input.page) || 1));
  const f = input.filters;

  const filterParts: string[] = [];
  const params = new URLSearchParams();
  let useSearch = false;
  const doi = cleanDoiInput(q);

  if (q) {
    if (f.scope === "doi") {
      if (!doi) {
        return {
          results: [],
          total: 0,
          page,
          perPage: SEARCH_PER_PAGE,
          hasMore: false,
          elapsedMs: Date.now() - started,
          notice: "Enter a DOI such as 10.1103/PhysRev.47.777 to search by DOI.",
        };
      }
      filterParts.push(`doi:https://doi.org/${doi}`);
    } else if (f.scope === "author") {
      filterParts.push(`raw_author_name.search:${q.replace(/,/g, " ")}`);
    } else if (f.scope === "title_abstract") {
      filterParts.push(`title_and_abstract.search:${q.replace(/,/g, " ")}`);
      params.set("search", q);
      useSearch = true;
    } else if (doi && /^(https?:\/\/(dx\.)?doi\.org\/|doi:|10\.)/i.test(q)) {
      filterParts.push(`doi:https://doi.org/${doi}`);
    } else {
      params.set("search", q);
      useSearch = true;
    }
  }

  let from = f.from;
  let to = f.to;
  if (from != null && to != null && from > to) [from, to] = [to, from];
  if (from != null && to != null) {
    filterParts.push(`publication_year:${Math.round(from)}-${Math.round(to)}`);
  } else if (from != null) {
    filterParts.push(`publication_year:>${Math.round(from) - 1}`);
  } else if (to != null) {
    filterParts.push(`publication_year:<${Math.round(to) + 1}`);
  }
  if (f.oaOnly) {
    filterParts.push("open_access.is_oa:true");
    filterParts.push("has_content.pdf:true");
  }
  if (f.minCitations != null && f.minCitations > 0) {
    filterParts.push(`cited_by_count:>${Math.max(0, Math.round(f.minCitations) - 1)}`);
  }

  if (filterParts.length) params.set("filter", filterParts.join(","));
  if (useSearch && f.sort === "relevance") params.set("sort", "relevance_score:desc");
  else if (f.sort === "newest") params.set("sort", "publication_date:desc");
  else params.set("sort", "cited_by_count:desc");

  params.set("per_page", String(SEARCH_PER_PAGE));
  params.set("page", String(page));
  params.set("select", WORK_SELECT);

  const data = await oaFetch<{ results?: RawWork[]; meta?: { count?: number } }>(
    workUrl(params),
    4 * 60_000,
  );
  const results = (data.results ?? []).map(normalizeWork).filter((p) => p.id);
  const total = typeof data.meta?.count === "number" ? data.meta.count : results.length;
  return {
    results,
    total,
    page,
    perPage: SEARCH_PER_PAGE,
    hasMore: page < 50 && page * SEARCH_PER_PAGE < total && results.length > 0,
    elapsedMs: Date.now() - started,
  };
}

/* ------------------------------------------------------------------ */
/* Citation graph                                                      */
/* ------------------------------------------------------------------ */

export async function fetchGraph(focusId: string, focusWork?: RawWork): Promise<GraphData> {
  if (!/^[A-Z]\d+$/.test(focusId)) {
    throw new OpenAlexError("not_found", "That paper id is not valid.", 400);
  }

  let rawFocus = focusWork;
  if (!rawFocus) {
    const url = workUrl(new URLSearchParams({ select: WORK_SELECT }));
    url.pathname = `/works/${focusId}`;
    rawFocus = await oaFetch<RawWork>(url, 30 * 60_000);
  }

  const focus = normalizeWork(rawFocus);
  if (!focus.id) {
    throw new OpenAlexError("not_found", "That paper could not be found in OpenAlex.", 404);
  }

  const priorIds = focus.referencedWorks.slice(0, 80);
  const relatedIds = focus.relatedWorks.slice(0, 10);

  const makeList = (parts: string[], ttl: number, perPage: number, sort?: string) => {
    const params = new URLSearchParams();
    params.set("filter", parts.join(","));
    if (sort) params.set("sort", sort);
    params.set("per_page", String(perPage));
    params.set("select", WORK_SELECT);
    return oaFetch<{ results?: RawWork[] }>(workUrl(params), ttl);
  };

  const priorPromise = priorIds.length
    ? makeList([`openalex:${priorIds.join("|")}`], 30 * 60_000, 80)
    : Promise.resolve({ results: [] as RawWork[] });
  const derivativePromise =
    focus.citations > 0
      ? makeList([`cites:${focus.id}`], 20 * 60_000, DERIVATIVE_LIMIT, "cited_by_count:desc")
      : Promise.resolve({ results: [] as RawWork[] });
  const relatedPromise = relatedIds.length
    ? makeList([`openalex:${relatedIds.join("|")}`], 30 * 60_000, 10)
    : Promise.resolve({ results: [] as RawWork[] });

  const [priorRes, derivativeRes, relatedRes] = await Promise.allSettled([
    priorPromise,
    derivativePromise,
    relatedPromise,
  ]);

  // If every lookup that was needed failed, say so instead of showing an empty map.
  const wanted = [
    priorIds.length ? priorRes : null,
    focus.citations > 0 ? derivativeRes : null,
    relatedIds.length ? relatedRes : null,
  ].filter((result): result is PromiseSettledResult<{ results?: RawWork[] }> => result !== null);
  if (wanted.length && wanted.every((result) => result.status === "rejected")) {
    const reason = (wanted[0] as PromiseRejectedResult).reason;
    if (reason instanceof OpenAlexError) throw reason;
    throw new OpenAlexError(
      "upstream_error",
      "OpenAlex could not build the citation map. Please try again.",
      502,
    );
  }

  const pick = (result: PromiseSettledResult<{ results?: RawWork[] }>): RawWork[] =>
    result.status === "fulfilled" ? (result.value.results ?? []) : [];

  const priorRaw = pick(priorRes)
    .map(normalizeWork)
    .filter((p) => p.id && p.id !== focus.id)
    .sort((a, b) => b.citations - a.citations)
    .slice(0, PRIOR_LIMIT);

  const priorSet = new Set(priorRaw.map((p) => p.id));
  const derivativeRaw = pick(derivativeRes)
    .map(normalizeWork)
    .filter((p) => p.id && p.id !== focus.id && !priorSet.has(p.id))
    .sort((a, b) => b.citations - a.citations)
    .slice(0, DERIVATIVE_LIMIT);

  const taken = new Set([focus.id, ...priorSet, ...derivativeRaw.map((p) => p.id)]);
  const relatedRaw = pick(relatedRes)
    .map(normalizeWork)
    .filter((p) => p.id && !taken.has(p.id))
    .slice(0, RELATED_LIMIT);

  const nodes: GraphNode[] = [
    { ...focus, group: "focus" },
    ...priorRaw.map((p) => ({ ...p, group: "prior" as const })),
    ...derivativeRaw.map((p) => ({ ...p, group: "derivative" as const })),
    ...relatedRaw.map((p) => ({ ...p, group: "related" as const })),
  ];

  const links: GraphLink[] = [
    ...priorRaw.map((p) => ({ source: focus.id, target: p.id, type: "cites" as const })),
    ...derivativeRaw.map((p) => ({ source: p.id, target: focus.id, type: "cited_by" as const })),
    ...relatedRaw.map((p) => ({ source: focus.id, target: p.id, type: "related" as const })),
  ];

  return {
    focus,
    nodes,
    links,
    counts: {
      prior: priorRaw.length,
      derivative: derivativeRaw.length,
      related: relatedRaw.length,
    },
    sourceCounts: {
      referenced: focus.referencedWorks.length,
      citing: focus.citations,
    },
    generatedAt: Date.now(),
  };
}
