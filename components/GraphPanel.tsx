"use client";

import { AlertTriangle, LoaderCircle, Maximize2, RefreshCw, Waypoints } from "lucide-react";
import type { GraphData, GraphNode } from "@/lib/types";
import type { GraphError } from "@/lib/hooks/use-paper-graph";
import { cn } from "@/lib/format";
import GraphCanvas from "./GraphCanvas";

interface GraphPanelProps {
  data: GraphData | null;
  loading: boolean;
  error: GraphError | null;
  stale: boolean;
  focusTitle?: string | null;
  onRetry: () => void;
  onNodeClick: (node: GraphNode) => void;
  onExpand?: () => void;
  className?: string;
}

export default function GraphPanel({
  data,
  loading,
  error,
  stale,
  focusTitle,
  onRetry,
  onNodeClick,
  onExpand,
  className,
}: GraphPanelProps) {
  const title = stale && focusTitle ? focusTitle : data?.focus.title ?? focusTitle ?? null;
  const showLoadingPill = Boolean(data && (loading || stale) && !(error && stale));

  return (
    <section className={cn("graph-panel glass", className)} aria-label="Citation map">
      <header className="graph-panel-head">
        <div className="graph-panel-title">
          <span className="eyebrow">Citation map</span>
          <h3 title={title ?? undefined}>{title ?? "No paper in focus"}</h3>
        </div>
        {onExpand && (
          <button
            type="button"
            className="icon-btn"
            onClick={onExpand}
            aria-label="Open full citation graph"
            title="Open full graph"
          >
            <Maximize2 size={16} />
          </button>
        )}
      </header>

      <div className={cn("graph-panel-body", stale && data && "is-stale")}>
        {data && <GraphCanvas data={data} onNodeClick={onNodeClick} />}

        {!data && loading && (
          <div className="graph-placeholder" role="status" aria-live="polite">
            <div className="graph-orbit" aria-hidden="true">
              <span className="orbit-core" />
              <span className="orbit-ring orbit-ring-one" />
              <span className="orbit-ring orbit-ring-two" />
              <span className="orbit-dot orbit-dot-one" />
              <span className="orbit-dot orbit-dot-two" />
              <span className="orbit-dot orbit-dot-three" />
            </div>
            <p className="graph-placeholder-title">Tracing the citation neighborhood…</p>
            <p className="graph-placeholder-copy">Reading references and later citations from OpenAlex.</p>
          </div>
        )}

        {!data && !loading && error && (
          <div className="graph-placeholder graph-placeholder-error" role="alert">
            <span className="empty-icon">
              <AlertTriangle size={20} />
            </span>
            <p className="graph-placeholder-title">The map did not load</p>
            <p className="graph-placeholder-copy">{error.message}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
              <RefreshCw size={14} /> Try again
            </button>
          </div>
        )}

        {!data && !loading && !error && (
          <div className="graph-placeholder">
            <span className="empty-icon">
              <Waypoints size={20} />
            </span>
            <p className="graph-placeholder-title">No paper in focus yet</p>
            <p className="graph-placeholder-copy">
              Choose a paper and its foundational and citing works will appear here.
            </p>
          </div>
        )}

        {showLoadingPill && (
          <div className="graph-loading-pill" role="status" aria-live="polite">
            <LoaderCircle size={14} className="spin" /> Rebuilding the map…
          </div>
        )}

        {data && error && stale && (
          <div className="graph-overlay-error" role="alert">
            <AlertTriangle size={18} />
            <div>
              <strong>Could not map that paper</strong>
              <p>{error.message}</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
              Try again
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
