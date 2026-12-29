"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GraphData } from "../types";

export interface GraphError {
  message: string;
  code: string;
  retryAfter: number | null;
}

export function usePaperGraph(focusId: string | null) {
  const [data, setData] = useState<GraphData | null>(null);
  const [loading, setLoading] = useState(Boolean(focusId));
  const [error, setError] = useState<GraphError | null>(null);
  const [tick, setTick] = useState(0);
  const reqRef = useRef(0);

  const retry = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!focusId) {
      setData(null);
      setLoading(false);
      setError(null);
      return;
    }
    const controller = new AbortController();
    const req = ++reqRef.current;
    setLoading(true);
    setError(null);

    fetch(`/api/graph?id=${encodeURIComponent(focusId)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as
          | (GraphData & { error?: { message?: string; code?: string; retryAfter?: number | null } })
          | null;
        if (!res.ok || !body || body.error || !body.focus) {
          const err = new Error(body?.error?.message ?? "The citation map could not be loaded.") as Error & {
            code?: string;
            retryAfter?: number | null;
          };
          err.code = body?.error?.code ?? "graph_error";
          err.retryAfter = body?.error?.retryAfter ?? null;
          throw err;
        }
        return body;
      })
      .then((body) => {
        if (req !== reqRef.current) return;
        setData(body);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || req !== reqRef.current) return;
        const e = err as Error & { code?: string; retryAfter?: number | null };
        setError({
          message: e?.message || "The citation map could not be loaded.",
          code: e?.code ?? "graph_error",
          retryAfter: typeof e?.retryAfter === "number" ? e.retryAfter : null,
        });
        setLoading(false);
      });

    return () => controller.abort();
  }, [focusId, tick]);

  return {
    data,
    loading,
    error,
    retry,
    stale: Boolean(focusId && (!data || data.focus.id !== focusId)),
  };
}
