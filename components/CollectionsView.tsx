"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Bookmark,
  Check,
  Download,
  Folder,
  FolderOpen,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { collectionMarkdown } from "@/lib/export";
import { authorLine, cn, downloadText, formatNumber, slugify, truncate } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { Paper } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

interface CollectionsViewProps {
  onOpenPaper: (paper: Paper) => void;
  onGoDiscover: () => void;
}

export default function CollectionsView({ onOpenPaper, onGoDiscover }: CollectionsViewProps) {
  const workspace = useWorkspace();
  const {
    papers,
    collections,
    matrix,
    matrixIds,
    toggleMatrix,
    createCollection,
    deleteCollection,
    removePaperFromCollection,
  } = workspace;

  const [selectedId, setSelectedId] = useState(collections[0]?.id ?? "");
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const active = collections.find((c) => c.id === selectedId) ?? collections[0] ?? null;

  useEffect(() => {
    if (active && active.id !== selectedId) setSelectedId(active.id);
  }, [active, selectedId]);

  const activePapers = active
    ? active.paperIds.map((id) => papers[id]).filter((p): p is Paper => Boolean(p))
    : [];

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const id = createCollection(name);
    if (!id) return;
    setSelectedId(id);
    setNewName("");
    setNewOpen(false);
    toast(`Collection “${name}” created.`, "success");
  };

  const confirmDelete = (id: string) => {
    const remaining = collections.filter((c) => c.id !== id);
    deleteCollection(id);
    setPendingDelete(null);
    if (active?.id === id && remaining[0]) setSelectedId(remaining[0].id);
    toast("Collection deleted. Its papers stay in your library.", "info");
  };

  const exportMarkdown = () => {
    if (!active) return;
    downloadText(
      `${slugify(active.name)}-opencite.md`,
      collectionMarkdown(active, papers),
      "text/markdown;charset=utf-8",
    );
    toast(`“${active.name}” exported as Markdown.`, "success");
  };

  const toggleCompare = (paper: Paper) => {
    if (!toggleMatrix(paper.id)) {
      toast("Compare up to 5 papers at once. Remove one from the matrix first.", "info");
    }
  };

  return (
    <div className="collections-grid">
      <aside className="collection-side glass" aria-label="Collections">
        <div className="collection-side-head">
          <span className="eyebrow">Collections</span>
          <button
            type="button"
            className="icon-btn icon-btn-xs"
            onClick={() => setNewOpen((value) => !value)}
            aria-label="New collection"
            title="New collection"
          >
            <Plus size={16} />
          </button>
        </div>

        {newOpen && (
          <form className="new-collection-form" onSubmit={create}>
            <input
              type="text"
              value={newName}
              onChange={(event) => setNewName(event.target.value.slice(0, 48))}
              placeholder="Collection name"
              aria-label="New collection name"
              maxLength={48}
              autoFocus
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!newName.trim()}>
              Add
            </button>
          </form>
        )}

        <div className="collection-list">
          {collections.map((collection) => {
            const isActive = active?.id === collection.id;
            return (
              <div key={collection.id} className={cn("collection-item", isActive && "is-active")}>
                <button
                  type="button"
                  className="collection-select"
                  onClick={() => {
                    setSelectedId(collection.id);
                    setPendingDelete(null);
                  }}
                  aria-current={isActive ? "true" : undefined}
                >
                  <span className="collection-icon">
                    {isActive ? <FolderOpen size={16} /> : <Folder size={16} />}
                  </span>
                  <span className="collection-name">{collection.name}</span>
                  <small>{collection.paperIds.length}</small>
                </button>

                {collections.length > 1 &&
                  (pendingDelete === collection.id ? (
                    <span className="collection-confirm">
                      <button type="button" className="confirm-delete" onClick={() => confirmDelete(collection.id)}>
                        Delete
                      </button>
                      <button type="button" onClick={() => setPendingDelete(null)}>
                        Keep
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="collection-delete"
                      onClick={() => setPendingDelete(collection.id)}
                      aria-label={`Delete collection ${collection.name}`}
                      title="Delete collection"
                    >
                      <Trash2 size={14} />
                    </button>
                  ))}
              </div>
            );
          })}
        </div>

        <p className="collection-side-note">
          Collections live in this browser. Export them as JSON or Markdown from the top of the Library.
        </p>
      </aside>

      <section className="collection-main glass" aria-label={active ? active.name : "Collection"}>
        {active ? (
          <>
            <header className="collection-head">
              <div>
                <span className="eyebrow">Collection</span>
                <h2>{active.name}</h2>
                <p>
                  {activePapers.length} paper{activePapers.length === 1 ? "" : "s"} · saved in this browser
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={exportMarkdown}>
                <Download size={14} /> Export .md
              </button>
            </header>

            {activePapers.length === 0 ? (
              <div className="empty-state empty-inline">
                <span className="empty-icon">
                  <Bookmark size={22} />
                </span>
                <h3>This collection is empty.</h3>
                <p>
                  Search for a topic, then press the bookmark on any paper or use the Save button in its reading
                  view.
                </p>
                <button type="button" className="btn btn-primary" onClick={onGoDiscover}>
                  Find papers
                </button>
              </div>
            ) : (
              <div className="collection-papers">
                {activePapers.map((paper, index) => {
                  const inMatrix = matrixIds.includes(paper.id);
                  const matrixFull = matrixIds.length >= 5 && !inMatrix;
                  return (
                    <article
                      key={paper.id}
                      className="collection-row"
                      role="button"
                      tabIndex={0}
                      aria-label={`Open details for ${paper.title}`}
                      onClick={() => onOpenPaper(paper)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onOpenPaper(paper);
                        }
                      }}
                    >
                      <span className="collection-row-index">{String(index + 1).padStart(2, "0")}</span>
                      <div className="collection-row-main">
                        <h3>{paper.title}</h3>
                        <p className="collection-row-authors">
                          {authorLine(paper.authors, paper.authorCount, 3)} · {paper.year ?? "n.d."}
                        </p>
                        <p className="collection-row-meta">
                          {paper.venue ? `${truncate(paper.venue, 60)} · ` : ""}
                          {formatNumber(paper.citations)} citations
                          {paper.pdfUrl ? " · OA PDF" : ""}
                        </p>
                      </div>
                      <div className="collection-row-actions">
                        <button
                          type="button"
                          className={cn("compare-toggle", inMatrix && "is-on")}
                          aria-pressed={inMatrix}
                          disabled={matrixFull}
                          title={
                            matrixFull
                              ? "The comparison matrix already has 5 papers."
                              : inMatrix
                                ? "Remove from comparison matrix"
                                : "Add to comparison matrix"
                          }
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleCompare(paper);
                          }}
                        >
                          {inMatrix ? <Check size={13} /> : <Plus size={13} />}
                          <span>{inMatrix ? "In matrix" : "Compare"}</span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-xs collection-remove"
                          aria-label={`Remove ${paper.title} from ${active.name}`}
                          title="Remove from this collection"
                          onClick={(event) => {
                            event.stopPropagation();
                            removePaperFromCollection(paper.id, active.id);
                            toast(`Removed from ${active.name}.`, "info");
                          }}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="empty-state empty-inline">
            <span className="empty-icon">
              <Folder size={22} />
            </span>
            <h3>No collections yet.</h3>
            <p>Create one with the plus button to start sorting your reading.</p>
          </div>
        )}
      </section>
    </div>
  );
}
