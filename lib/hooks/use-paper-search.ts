"use client";

import { useEffect, useRef, useState } from "react";
import type { Paper, SearchFilters, SearchResponse } from "../types";

export const DEFAULT_QUERY = "Schrödinger equation";

export const DEFAULT_FILTERS: SearchFilters = {
  from: null,
  to: null,
  oaOnly: false,
  minCitations: null,
  sort: "relevance",
  scope: "all",
};

export interface SearchError {
  message: string;
  code: string;
  retryAfter: number | null;
  auto: boolean;
}

interface LastAttempt {
  q: string;
  filters: SearchFilters;
  page: number;
  append: boolean;
}

function buildQuery(q: string, filters: SearchFilters, page: number): string {
  const params = new URLSearchParams();
  params.set("q", q);
  params.set("page", String(page));
  if (filters.from != null) params.set("from", String(filters.from));
  if (filters.to != null) params.set("to", String(filters.to));
  if (filters.oaOnly) params.set("oa", "1");
  if (filters.minCitations != null) params.set("minCites", String(filters.minCitations));
  params.set("sort", filters.sort);
  params.set("scope", filters.scope);
  return params.toString();
}

export function usePaperSearch(onFocusTop: (paper: Paper | null) => void) {
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [committedQuery, setCommittedQuery] = useState(DEFAULT_QUERY);
  const [results, setResults] = useState<Paper[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<SearchError | null>(null);

  const resultsRef = useRef<Paper[]>([]);
  const committedRef = useRef(DEFAULT_QUERY);
  const filtersRef = useRef<SearchFilters>(DEFAULT_FILTERS);
  const queryRef = useRef(DEFAULT_QUERY);
  const onFocusTopRef = useRef(onFocusTop);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);
  const reqRef = useRef(0);
  const lastAttemptRef = useRef<LastAttempt | null>(null);

  onFocusTopRef.current = onFocusTop;
  filtersRef.current = filters;
  queryRef.current = query;

  const clearTimer = () => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const execute = (
    q: string,
    f: SearchFilters,
    targetPage: number,
    append: boolean,
    attempt = 0,
  ) => {
    abortRef.current?.abort();
    clearTimer();
    const controller = new AbortController();
    abortRef.current = controller;
    const req = ++reqRef.current;
    lastAttemptRef.current = { q, filters: f, page: targetPage, append };

    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setLoadingMore(false);
      setError(null);
      setNotice(null);
      resultsRef.current = [];
      setResults([]);
      setHasMore(false);
      setPage(1);
    }

    fetch(`/api/search?${buildQuery(q, f, targetPage)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as
          | (SearchResponse & {
              error?: { message?: string; code?: string; retryAfter?: number | null };
            })
          | null;
        if (!res.ok || !body || body.error || !Array.isArray(body.results)) {
          const err = new Error(
            body?.error?.message ?? "OpenAlex returned an unexpected response. Please try again.",
          ) as Error & { code?: string; retryAfter?: number | null };
          err.code = body?.error?.code ?? "search_error";
          err.retryAfter = body?.error?.retryAfter ?? null;
          throw err;
        }
        return body;
      })
      .then((body) => {
        if (req !== reqRef.current) return;
        const merged = append
          ? [
              ...resultsRef.current,
              ...body.results.filter((p) => !resultsRef.current.some((old) => old.id === p.id)),
            ]
          : body.results;
        resultsRef.current = merged;
        setResults(merged);
        setTotal(body.total);
        setPage(body.page);
        setHasMore(body.hasMore);
        setElapsedMs(body.elapsedMs ?? 0);
        setNotice(body.notice ?? null);
        setError(null);
        setLoading(false);
        setLoadingMore(false);
        if (!append) {
          committedRef.current = q;
          setCommittedQuery(q);
          onFocusTopRef.current(merged[0] ?? null);
          try {
            const next = q ? `?q=${encodeURIComponent(q)}` : window.location.pathname;
            window.history.replaceState(null, "", next);
          } catch {
            // History can be unavailable inside some embedded web views.
          }
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || req !== reqRef.current) return;
        const e = err as Error & { code?: string; retryAfter?: number | null };
        const code = e?.code ?? "search_error";
        const wait =
          typeof e?.retryAfter === "number" && e.retryAfter > 0 ? Math.min(20, Math.ceil(e.retryAfter)) : 4;
        if (code === "rate_limited" && attempt < 2) {
          setLoadingMore(false);
          setLoading(true);
          setError({
            message: `OpenAlex is busy right now. Retrying in about ${wait} second${wait === 1 ? "" : "s"}…`,
            code,
            retryAfter: wait,
            auto: true,
          });
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            execute(q, f, targetPage, append, attempt + 1);
          }, wait * 1000);
          return;
        }
        setLoadingMore(false);
        setLoading(false);
        setError({
          message: e?.message || "OpenAlex could not be reached. Check your connection and try again.",
          code,
          retryAfter: typeof e?.retryAfter === "number" ? e.retryAfter : null,
          auto: false,
        });
      });
  };

  useEffect(() => {
    let initial = DEFAULT_QUERY;
    try {
      const fromUrl = new URLSearchParams(window.location.search).get("q");
      if (fromUrl && fromUrl.trim()) initial = fromUrl.trim().slice(0, 300);
    } catch {
      // Use the default query.
    }
    setQuery(initial);
    queryRef.current = initial;
    execute(initial, DEFAULT_FILTERS, 1, false);
    return () => {
      abortRef.current?.abort();
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // Runs once per mount. In development StrictMode the first fetch is aborted
    // by cleanup and this effect starts the live search again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitSearch = (override?: string, patch?: Partial<SearchFilters>) => {
    const q = (override ?? queryRef.current).trim();
    if (override !== undefined) {
      setQuery(override);
      queryRef.current = override;
    }
    let next = filtersRef.current;
    if (patch) {
      next = { ...next, ...patch };
      if (next.from != null && next.to != null && next.from > next.to) {
        next = { ...next, to: next.from };
      }
      filtersRef.current = next;
      setFilters(next);
    }
    execute(q, next, 1, false);
  };

  const updateFilters = (patch: Partial<SearchFilters>) => {
    const next: SearchFilters = { ...filtersRef.current, ...patch };
    if (next.from != null && next.to != null && next.from > next.to) {
      if (patch.from !== undefined) next.to = next.from;
      else next.from = next.to;
    }
    filtersRef.current = next;
    setFilters(next);
    execute(queryRef.current.trim(), next, 1, false);
  };

  const clearFilters = () => {
    const next = { ...DEFAULT_FILTERS, scope: filtersRef.current.scope, sort: filtersRef.current.sort };
    filtersRef.current = next;
    setFilters(next);
    execute(queryRef.current.trim(), next, 1, false);
  };

  const resetAllFilters = () => {
    filtersRef.current = { ...DEFAULT_FILTERS };
    setFilters({ ...DEFAULT_FILTERS });
    execute(queryRef.current.trim(), { ...DEFAULT_FILTERS }, 1, false);
  };

  const loadMore = () => {
    if (loading || loadingMore || !hasMore) return;
    execute(committedRef.current, filtersRef.current, page + 1, true);
  };

  const retry = () => {
    const last = lastAttemptRef.current;
    if (!last) {
      execute(committedRef.current, filtersRef.current, 1, false);
      return;
    }
    execute(last.q, last.filters, last.page, last.append);
  };

  const hasActiveFilters =
    filters.from != null ||
    filters.to != null ||
    filters.oaOnly ||
    filters.minCitations != null ||
    filters.scope !== "all" ||
    filters.sort !== "relevance";

  return {
    query,
    setQuery,
    filters,
    committedQuery,
    results,
    total,
    page,
    hasMore,
    elapsedMs,
    notice,
    loading,
    loadingMore,
    error,
    hasActiveFilters,
    submitSearch,
    updateFilters,
    clearFilters,
    resetAllFilters,
    loadMore,
    retry,
  };
}
