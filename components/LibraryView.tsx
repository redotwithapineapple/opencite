"use client";

import { useState } from "react";
import { BookMarked, Download, FileJson, FileText, LibraryBig, TableProperties } from "lucide-react";
import { exportableWorkspace, workspaceMarkdown } from "@/lib/export";
import { cn, downloadText, formatNumber } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { LibraryTab, Paper } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import CollectionsView from "./CollectionsView";
import MatrixView from "./MatrixView";

interface LibraryViewProps {
  onOpenPaper: (paper: Paper) => void;
  onGoDiscover: () => void;
  publikConnected: boolean;
  onOpenSettings: () => void;
}

export default function LibraryView({
  onOpenPaper,
  onGoDiscover,
  publikConnected,
  onOpenSettings,
}: LibraryViewProps) {
  const workspace = useWorkspace();
  const [tab, setTab] = useState<LibraryTab>("collections");
  const savedCount = Object.keys(workspace.papers).length;

  const exportJson = () => {
    downloadText(
      "opencite-workspace.json",
      JSON.stringify(exportableWorkspace(workspace), null, 2),
      "application/json;charset=utf-8",
    );
    toast("Workspace exported as JSON.", "success");
  };

  const exportMarkdown = () => {
    downloadText(
      "opencite-workspace.md",
      workspaceMarkdown(workspace),
      "text/markdown;charset=utf-8",
    );
    toast("Workspace exported as Markdown.", "success");
  };

  return (
    <div className="view library-view">
      <header className="page-head">
        <div>
          <span className="eyebrow eyebrow-accent">
            <LibraryBig size={13} /> Library
          </span>
          <h1>
            Your research, <em>kept.</em>
          </h1>
          <p className="page-lede">
            Collections for the papers you want to keep, and a comparison matrix for the ones you need to weigh
            side by side.
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={exportJson}>
            <FileJson size={15} /> Export JSON
          </button>
          <button type="button" className="btn btn-secondary" onClick={exportMarkdown}>
            <FileText size={15} /> Export Markdown
          </button>
        </div>
      </header>

      <div className="subtabs" role="tablist" aria-label="Library sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "collections"}
          className={cn("subtab", tab === "collections" && "is-active")}
          onClick={() => setTab("collections")}
        >
          <BookMarked size={15} /> Collections
          <span className="subtab-count">{formatNumber(savedCount)}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "matrix"}
          className={cn("subtab", tab === "matrix" && "is-active")}
          onClick={() => setTab("matrix")}
        >
          <TableProperties size={15} /> Comparison matrix
          <span className="subtab-count">{workspace.matrixIds.length} / 5</span>
        </button>
      </div>

      {tab === "collections" ? (
        <CollectionsView onOpenPaper={onOpenPaper} onGoDiscover={onGoDiscover} />
      ) : (
        <MatrixView
          publikConnected={publikConnected}
          onOpenSettings={onOpenSettings}
          onGoDiscover={onGoDiscover}
        />
      )}
    </div>
  );
}
