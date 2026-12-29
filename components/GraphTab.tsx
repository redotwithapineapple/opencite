"use client";

import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Compass,
  ExternalLink,
  FileText,
  MousePointer2,
  Quote,
  Search,
  Waypoints,
} from "lucide-react";
import type { GraphData, Paper } from "@/lib/types";
import type { GraphError } from "@/lib/hooks/use-paper-graph";
import { authorLine, cn, formatNumber, openAlexWorkUrl } from "@/lib/format";
import { toast } from "@/lib/toast";
import { useWorkspace } from "@/lib/workspace";
import GraphPanel from "./GraphPanel";
import MathText from "./MathText";

interface GraphTabProps {
  focusPaper: Paper | null;
  graph: {
    data: GraphData | null;
    loading: boolean;
    error: GraphError | null;
    stale: boolean;
    retry: () => void;
  };
  onNodeFocus: (paper: Paper) => void;
  onOpenReading: (paper: Paper) => void;
  onFindPaper: () => void;
}

export default function GraphTab({
  focusPaper,
  graph,
  onNodeFocus,
  onOpenReading,
  onFindPaper,
}: GraphTabProps) {
  const workspace = useWorkspace();
  const readingList = workspace.collections[0];
  const paper = focusPaper ?? graph.data?.focus ?? null;
  const graphMatches = Boolean(paper && graph.data && graph.data.focus.id === paper.id);
  const saved = Boolean(readingList && paper && readingList.paperIds.includes(paper.id));

  const toggleSave = () => {
    if (!paper || !readingList) return;
    if (saved) {
      workspace.removePaperFromCollection(paper.id, readingList.id);
      toast(`Removed from ${readingList.name}.`, "info");
    } else {
      workspace.addPaperToCollection(paper, readingList.id);
      toast(`Saved to ${readingList.name}.`, "success");
    }
  };

  return (
    <div className="view graph-view">
      <header className="page-head">
        <div>
          <span className="eyebrow eyebrow-accent">Citation graph</span>
          <h1>
            Follow the <em>thread.</em>
          </h1>
          <p className="page-lede">
            Start anywhere. Every node is a real paper. Click one to rebuild the map around it and read its story
            in the panel beside it.
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={onFindPaper}>
            <Search size={15} /> Find a paper
          </button>
        </div>
      </header>

      <div className="graph-page-grid">
        <GraphPanel
          data={graph.data}
          loading={graph.loading}
          error={graph.error}
          stale={graph.stale}
          focusTitle={paper?.title}
          onRetry={graph.retry}
          onNodeClick={onNodeFocus}
          className="graph-page-panel"
        />

        <aside className="inspector glass" aria-label="Paper in focus">
          {paper ? (
            <>
              <div className="inspector-head">
                <span className="eyebrow">In focus</span>
                <div className="inspector-badges">
                  {paper.pdfUrl && (
                    <span className="pill pill-oa">
                      <FileText size={11} /> OA PDF
                    </span>
                  )}
                  {paper.isRetracted && <span className="pill pill-danger">Retracted</span>}
                </div>
              </div>

              <h2 className="inspector-title">{paper.title}</h2>
              <p className="inspector-authors">{authorLine(paper.authors, paper.authorCount, 4)}</p>
              {paper.venue && <p className="inspector-venue">{paper.venue}</p>}

              <div className="inspector-stats">
                <div>
                  <strong>{formatNumber(paper.citations)}</strong>
                  <span>Citations</span>
                </div>
                <div>
                  <strong>{formatNumber(paper.referencedWorks.length)}</strong>
                  <span>References</span>
                </div>
                <div>
                  <strong>{paper.year ?? "n.d."}</strong>
                  <span>Published</span>
                </div>
              </div>

              <div className="inspector-actions">
                <button type="button" className="btn btn-primary" onClick={() => onOpenReading(paper)}>
                  <BookOpen size={15} /> Open reading view
                </button>
                <button
                  type="button"
                  className={cn("btn btn-secondary", saved && "is-saved")}
                  onClick={toggleSave}
                  aria-pressed={saved}
                >
                  {saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
                  {saved ? "Saved" : "Save"}
                </button>
              </div>

              <div className="inspector-abstract">
                <span className="eyebrow">Abstract</span>
                {paper.abstract ? (
                  <MathText text={paper.abstract} className="inspector-abstract-text" />
                ) : (
                  <p className="muted-copy">No abstract is available in OpenAlex for this paper.</p>
                )}
              </div>

              <div className="inspector-map-notes">
                <span className="eyebrow">Reading the map</span>
                <div className="inspector-legend-row">
                  <i className="dot dot-prior" />
                  <div>
                    <strong>Foundational</strong>
                    <span>Works this paper cites.</span>
                  </div>
                  <b>{graphMatches ? graph.data!.counts.prior : "…"}</b>
                </div>
                <div className="inspector-legend-row">
                  <i className="dot dot-derivative" />
                  <div>
                    <strong>Citing</strong>
                    <span>Later works that cite this paper.</span>
                  </div>
                  <b>{graphMatches ? graph.data!.counts.derivative : "…"}</b>
                </div>
                <div className="inspector-legend-row">
                  <i className="dot dot-related" />
                  <div>
                    <strong>Related</strong>
                    <span>Closest in meaning, by OpenAlex.</span>
                  </div>
                  <b>{graphMatches ? graph.data!.counts.related : "…"}</b>
                </div>
              </div>

              <div className="inspector-hints">
                <p>
                  <MousePointer2 size={14} /> Click a node to center the map on it.
                </p>
                <p>
                  <Waypoints size={14} /> Drag nodes to rearrange. Scroll to zoom, drag the canvas to pan.
                </p>
              </div>

              <div className="inspector-links">
                {paper.pdfUrl && (
                  <a href={paper.pdfUrl} target="_blank" rel="noopener noreferrer">
                    <FileText size={14} /> Read the PDF <ArrowUpRight size={13} />
                  </a>
                )}
                <a href={openAlexWorkUrl(paper.id)} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} /> View on OpenAlex
                </a>
              </div>
            </>
          ) : (
            <div className="inspector-empty">
              <span className="empty-icon">
                <Compass size={22} />
              </span>
              <h2>Nothing in focus yet</h2>
              <p>Choose a paper in Discover, or search for a topic to start a new citation map.</p>
              <button type="button" className="btn btn-primary" onClick={onFindPaper}>
                <Search size={15} /> Find a paper
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
