"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  Link2,
  LoaderCircle,
  MessageSquare,
  Plus,
  Quote,
  RefreshCw,
  Scale,
  Send,
  Sigma,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import type { CitationStyle } from "@/lib/citations";
import { citationFor } from "@/lib/citations";
import {
  AI_PROVIDER_LABELS,
  AiRequestError,
  effectiveAiProvider,
  missingAccessMessage,
  providerLabel,
  streamAiText,
} from "@/lib/ai-client";
import {
  getAiChat,
  getAiSection,
  hasAiSection,
  setAiChat,
  setAiSection,
  type CachedChatMessage,
  type CachedTask,
} from "@/lib/ai-cache";
import { pushClientError } from "@/lib/client-log";
import { authorLine, cn, copyToClipboard, formatNumber, openAlexWorkUrl } from "@/lib/format";
import type { GraphData, Paper } from "@/lib/types";
import type { GraphError } from "@/lib/hooks/use-paper-graph";
import { toast } from "@/lib/toast";
import { useWorkspace } from "@/lib/workspace";
import AiErrorNotice from "./AiErrorNotice";
import MathText from "./MathText";

interface PaperDrawerProps {
  paper: Paper | null;
  onClose: () => void;
  onOpenPaper: (paper: Paper) => void;
  graph: {
    data: GraphData | null;
    loading: boolean;
    error: GraphError | null;
    stale: boolean;
    retry: () => void;
  };
  publikConnected: boolean;
  onOpenSettings: () => void;
}

type RelatedTab = "prior" | "derivative" | "related";
type AiScope = "task" | "chat";

const AI_TASKS: {
  key: CachedTask;
  label: string;
  blurb: string;
  icon: typeof Sparkles;
}[] = [
  {
    key: "explain",
    label: "Plain-English breakdown",
    blurb: "The intuition, without the jargon.",
    icon: Sparkles,
  },
  {
    key: "equations",
    label: "Key equations & derivations",
    blurb: "Formulas, symbols and assumptions.",
    icon: Sigma,
  },
  {
    key: "critique",
    label: "Critique & limitations",
    blurb: "Weak points and open questions.",
    icon: Scale,
  },
];

const TASK_LABEL: Record<CachedTask, string> = {
  explain: "Plain-English breakdown",
  equations: "Key equations & derivations",
  critique: "Critique & limitations",
};

const RELATED_TABS: { key: RelatedTab; label: string }[] = [
  { key: "prior", label: "Foundational" },
  { key: "derivative", label: "Citing" },
  { key: "related", label: "Related" },
];

const WORK_TYPE: Record<string, string> = {
  article: "Journal article",
  preprint: "Preprint",
  review: "Review",
  "book-chapter": "Book chapter",
  book: "Book",
  dissertation: "Dissertation",
  report: "Report",
  "proceedings-article": "Conference paper",
  "conference-paper": "Conference paper",
  dataset: "Dataset",
  editorial: "Editorial",
  letter: "Letter",
  erratum: "Erratum",
  paratext: "Paratext",
  other: "Other",
};

function workTypeLabel(type: string | null): string | null {
  if (!type) return null;
  return WORK_TYPE[type] ?? type.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export default function PaperDrawer({
  paper,
  onClose,
  onOpenPaper,
  graph,
  publikConnected,
  onOpenSettings,
}: PaperDrawerProps) {
  const workspace = useWorkspace();
  const { aiConfig, collections, addPaperToCollection, removePaperFromCollection, createCollection, updateAiConfig } =
    workspace;

  const [rendered, setRendered] = useState<Paper | null>(paper);
  const [open, setOpen] = useState(false);
  const [authorsExpanded, setAuthorsExpanded] = useState(false);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>("bibtex");
  const [copied, setCopied] = useState(false);
  const [savePanelOpen, setSavePanelOpen] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [relatedTab, setRelatedTab] = useState<RelatedTab>("prior");
  const [activeTask, setActiveTask] = useState<CachedTask | null>(null);
  const [output, setOutput] = useState("");
  const [aiLoading, setAiLoading] = useState<CachedTask | "chat" | null>(null);
  const [aiError, setAiError] = useState<AiRequestError | null>(null);
  const [aiErrorScope, setAiErrorScope] = useState<AiScope>("task");
  const [chat, setChat] = useState<CachedChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");

  const panelRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const effective = effectiveAiProvider(aiConfig, publikConnected);
  const providerText = providerLabel(effective, aiConfig);

  /* Open / close plate animation. Keeps the last paper mounted while sliding out. */
  useEffect(() => {
    if (paper) {
      setRendered(paper);
      const frame = window.requestAnimationFrame(() => setOpen(true));
      return () => window.cancelAnimationFrame(frame);
    }
    setOpen(false);
    abortRef.current?.abort();
    setAiLoading(null);
    const timer = window.setTimeout(() => setRendered(null), 380);
    return () => window.clearTimeout(timer);
  }, [paper]);

  /* Scroll lock + Escape + focus return. */
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 80);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".modal-backdrop")) return;
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
      const previous = previousFocusRef.current;
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [open]);

  /* Reset reading state whenever a different paper is shown. */
  useEffect(() => {
    if (!rendered) return;
    abortRef.current?.abort();
    runIdRef.current += 1;
    setAuthorsExpanded(false);
    setCitationStyle("bibtex");
    setCopied(false);
    setSavePanelOpen(false);
    setNewCollectionName("");
    setAiError(null);
    setAiLoading(null);
    setChatInput("");
    scrollRef.current?.scrollTo({ top: 0 });

    const cached =
      AI_TASKS.map((task) => task.key).find((key) => hasAiSection(rendered.id, key)) ?? null;
    setActiveTask(cached);
    setOutput(cached ? getAiSection(rendered.id, cached) : "");
    setChat(getAiChat(rendered.id));
    // Only the paper id should reset the copilot; cache lookups read fresh state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rendered?.id]);

  /* Pick the first non-empty related tab as soon as this paper's graph lands. */
  useEffect(() => {
    if (!rendered) return;
    const g = graph.data && graph.data.focus.id === rendered.id ? graph.data : null;
    if (!g) return;
    if (g.counts.prior > 0) setRelatedTab("prior");
    else if (g.counts.derivative > 0) setRelatedTab("derivative");
    else if (g.counts.related > 0) setRelatedTab("related");
    else setRelatedTab("prior");
  }, [graph.data, rendered]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!chat.length && aiLoading !== "chat") return;
    chatEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [chat, aiLoading]);

  const resetErrorOnNewAction = () => {
    setAiError(null);
  };

  const runTask = useCallback(
    async (task: CachedTask) => {
      if (!rendered) return;
      abortRef.current?.abort();
      runIdRef.current += 1;
      const runId = runIdRef.current;

      if (hasAiSection(rendered.id, task)) {
        setAiError(null);
        setAiLoading(null);
        setActiveTask(task);
        setOutput(getAiSection(rendered.id, task));
        return;
      }

      setActiveTask(task);
      setAiError(null);
      setAiErrorScope("task");
      setAiLoading(task);
      setOutput("");

      if (effective === "none") {
        setAiLoading(null);
        setAiError(new AiRequestError(missingAccessMessage(aiConfig, publikConnected), 428, "ai_not_configured"));
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      const paperId = rendered.id;
      let buffer = "";
      let lastFlush = 0;
      let timer: number | null = null;

      const flush = () => {
        timer = null;
        if (runIdRef.current === runId) setOutput(buffer);
      };

      try {
        const result = await streamAiText(
          { task, paper: rendered },
          { config: aiConfig, publikConnected },
          (_delta, full) => {
            if (runIdRef.current !== runId) return;
            buffer = full;
            const now = performance.now();
            if (now - lastFlush > 80) {
              lastFlush = now;
              setOutput(full);
            } else if (timer == null) {
              timer = window.setTimeout(flush, 80);
            }
          },
          controller.signal,
        );
        if (runIdRef.current !== runId) return;
        if (timer != null) window.clearTimeout(timer);
        buffer = result;
        setAiSection(paperId, task, result);
        setOutput(result);
      } catch (error) {
        if (runIdRef.current !== runId) return;
        if (timer != null) window.clearTimeout(timer);
        if (error instanceof DOMException && error.name === "AbortError") {
          if (buffer.trim()) {
            setAiSection(paperId, task, buffer);
            setOutput(buffer);
          }
        } else {
          const err =
            error instanceof AiRequestError
              ? error
              : new AiRequestError(
                  error instanceof Error ? error.message : "The copilot could not answer. Try again.",
                  0,
                  "unknown",
                );
          pushClientError(err.message);
          setAiError(err);
        }
      } finally {
        if (timer != null) window.clearTimeout(timer);
        if (runIdRef.current === runId) {
          if (abortRef.current === controller) abortRef.current = null;
          setAiLoading((prev) => (prev === task ? null : prev));
        }
      }
    },
    [rendered, effective, aiConfig, publikConnected],
  );

  const sendChat = useCallback(
    async (resend?: CachedChatMessage[]) => {
      if (!rendered) return;
      const isResend = Array.isArray(resend);
      let baseMessages = isResend ? resend! : chat;
      if (!isResend) {
        const question = chatInput.trim();
        if (!question) return;
        baseMessages = [...chat, { role: "user", content: question }];
        setChat(baseMessages);
        setAiChat(rendered.id, baseMessages);
        setChatInput("");
      }
      if (!baseMessages.length) return;

      abortRef.current?.abort();
      runIdRef.current += 1;
      const runId = runIdRef.current;
      setAiError(null);
      setAiErrorScope("chat");

      if (effective === "none") {
        setAiError(new AiRequestError(missingAccessMessage(aiConfig, publikConnected), 428, "ai_not_configured"));
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      const paperId = rendered.id;
      const history = [...baseMessages];
      setAiLoading("chat");

      let buffer = "";
      let lastFlush = 0;
      let timer: number | null = null;
      const paint = (text: string) => {
        if (runIdRef.current !== runId) return;
        setChat([...history, { role: "assistant", content: text }]);
      };
      const flush = () => {
        timer = null;
        paint(buffer);
      };

      try {
        const result = await streamAiText(
          { task: "chat", paper: rendered, messages: history },
          { config: aiConfig, publikConnected },
          (_delta, full) => {
            if (runIdRef.current !== runId) return;
            buffer = full;
            const now = performance.now();
            if (now - lastFlush > 80) {
              lastFlush = now;
              paint(full);
            } else if (timer == null) {
              timer = window.setTimeout(flush, 80);
            }
          },
          controller.signal,
        );
        if (runIdRef.current !== runId) return;
        if (timer != null) window.clearTimeout(timer);
        const final: CachedChatMessage[] = [...history, { role: "assistant", content: result }];
        setAiChat(paperId, final);
        setChat(final);
      } catch (error) {
        if (runIdRef.current !== runId) return;
        if (timer != null) window.clearTimeout(timer);
        if (error instanceof DOMException && error.name === "AbortError") {
          if (buffer.trim()) {
            const partial: CachedChatMessage[] = [...history, { role: "assistant", content: buffer }];
            setAiChat(paperId, partial);
            setChat(partial);
          } else {
            setChat(history);
          }
        } else {
          const err =
            error instanceof AiRequestError
              ? error
              : new AiRequestError(
                  error instanceof Error ? error.message : "The copilot could not answer. Try again.",
                  0,
                  "unknown",
                );
          pushClientError(err.message);
          setChat(history);
          setAiError(err);
        }
      } finally {
        if (timer != null) window.clearTimeout(timer);
        if (runIdRef.current === runId) {
          if (abortRef.current === controller) abortRef.current = null;
          setAiLoading((prev) => (prev === "chat" ? null : prev));
        }
      }
    },
    [rendered, chat, chatInput, effective, aiConfig, publikConnected],
  );

  if (!rendered) return null;

  const contains = (collectionId: string) =>
    collections.some((c) => c.id === collectionId && c.paperIds.includes(rendered.id));
  const savedCollections = collections.filter((c) => c.paperIds.includes(rendered.id));
  const isSaved = savedCollections.length > 0;
  const citationText = citationFor(rendered, citationStyle);
  const authors = rendered.authors;
  const shownAuthors = authorsExpanded ? authors : authors.slice(0, 6);
  const typeLabel = workTypeLabel(rendered.type);

  const relatedGraph = graph.data && graph.data.focus.id === rendered.id ? graph.data : null;
  const relatedNodes = relatedGraph
    ? relatedGraph.nodes.filter((node) => node.group === relatedTab)
    : [];
  const relatedCounts: Record<RelatedTab, number> = {
    prior: relatedGraph?.counts.prior ?? 0,
    derivative: relatedGraph?.counts.derivative ?? 0,
    related: relatedGraph?.counts.related ?? 0,
  };
  const relatedCaption = (() => {
    if (!relatedGraph) return "";
    if (relatedTab === "prior") {
      return relatedGraph.sourceCounts.referenced > relatedCounts.prior
        ? `Top ${relatedCounts.prior} of ${formatNumber(relatedGraph.sourceCounts.referenced)} referenced works, by citation count.`
        : `${relatedCounts.prior} referenced work${relatedCounts.prior === 1 ? "" : "s"}.`;
    }
    if (relatedTab === "derivative") {
      return relatedGraph.sourceCounts.citing > relatedCounts.derivative
        ? `Top ${relatedCounts.derivative} of ${formatNumber(relatedGraph.sourceCounts.citing)} citing works, by citation count.`
        : `${relatedCounts.derivative} citing work${relatedCounts.derivative === 1 ? "" : "s"}.`;
    }
    return `${relatedCounts.related} work${relatedCounts.related === 1 ? "" : "s"} closest in meaning to this paper.`;
  })();

  const copyCitation = async () => {
    const ok = await copyToClipboard(citationText);
    if (!ok) {
      toast("Could not copy automatically. Select the citation text and copy it.", "error");
      return;
    }
    setCopied(true);
    if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1900);
  };

  const createAndSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newCollectionName.trim();
    if (!name) return;
    const id = createCollection(name);
    if (!id) return;
    addPaperToCollection(rendered, id);
    setNewCollectionName("");
    toast(`Created “${name}” and saved this paper.`, "success");
  };

  const stopAi = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    runIdRef.current += 1;
    setAiLoading(null);
  };

  const retryAi = () => {
    if (aiErrorScope === "chat") {
      void sendChat(chat);
    } else if (activeTask) {
      void runTask(activeTask);
    }
  };

  const useOwnKey = () => {
    updateAiConfig({ mode: "own" });
    onOpenSettings();
  };

  const providerTitle =
    effective === "publik"
      ? "publik API"
      : effective === "own"
        ? `Your ${AI_PROVIDER_LABELS[aiConfig.provider]} key`
        : "Not connected";

  return (
    <div className={cn("drawer-root", open && "is-open")}>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside
        className="drawer-panel"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
      >
        <header className="drawer-head">
          <div className="drawer-head-copy">
            <span className="eyebrow">Reading view</span>
            <span className="drawer-head-meta">
              {rendered.year ?? "n.d."} · {formatNumber(rendered.citations)} citation
              {rendered.citations === 1 ? "" : "s"}
            </span>
          </div>
          <div className="drawer-head-actions">
            <button
              type="button"
              className={cn("btn btn-secondary btn-sm save-trigger", isSaved && "is-saved")}
              onClick={() => setSavePanelOpen((value) => !value)}
              aria-expanded={savePanelOpen}
            >
              {isSaved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
              <span>{isSaved ? "Saved" : "Save"}</span>
              <ChevronDown size={14} className={cn("save-chevron", savePanelOpen && "is-open")} />
            </button>
            <button
              ref={closeRef}
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close reading view"
              title="Close"
            >
              <X size={19} />
            </button>
          </div>
        </header>

        <div className="drawer-scroll" ref={scrollRef}>
          {savePanelOpen && (
            <section className="save-panel glass" aria-label="Save to collection">
              <div className="save-panel-head">
                <span className="eyebrow">Save to collection</span>
                <button
                  type="button"
                  className="icon-btn icon-btn-xs"
                  onClick={() => setSavePanelOpen(false)}
                  aria-label="Close save panel"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="save-collection-list">
                {collections.map((collection) => {
                  const checked = collection.paperIds.includes(rendered.id);
                  return (
                    <button
                      key={collection.id}
                      type="button"
                      className={cn("save-collection-row", checked && "is-saved")}
                      aria-pressed={checked}
                      onClick={() => {
                        if (checked) removePaperFromCollection(rendered.id, collection.id);
                        else addPaperToCollection(rendered, collection.id);
                      }}
                    >
                      <span className="save-check" aria-hidden="true">
                        {checked && <Check size={13} />}
                      </span>
                      <span className="save-collection-name">{collection.name}</span>
                      <small>
                        {collection.paperIds.length} paper{collection.paperIds.length === 1 ? "" : "s"}
                      </small>
                    </button>
                  );
                })}
              </div>
              <form className="save-new" onSubmit={createAndSave}>
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(event) => setNewCollectionName(event.target.value.slice(0, 48))}
                  placeholder="New collection name"
                  aria-label="New collection name"
                  maxLength={48}
                />
                <button
                  type="submit"
                  className="btn btn-secondary btn-sm"
                  disabled={!newCollectionName.trim()}
                >
                  <Plus size={14} /> Create & save
                </button>
              </form>
            </section>
          )}

          <div className="drawer-top">
            <div className="drawer-badges">
              {rendered.isRetracted && <span className="pill pill-danger">Retracted</span>}
              {rendered.pdfUrl ? (
                <span className="pill pill-oa">
                  <FileText size={11} /> Open access PDF
                </span>
              ) : rendered.isOa ? (
                <span className="pill pill-soft">Open access</span>
              ) : null}
              {typeLabel && <span className="pill pill-soft">{typeLabel}</span>}
              {rendered.fields.slice(0, 3).map((field) => (
                <span key={field} className="pill pill-ghost">
                  {field}
                </span>
              ))}
            </div>

            <h2 id="drawer-title" className="drawer-title">
              {rendered.title}
            </h2>

            <p className="drawer-authors">
              {authors.length ? (
                <>
                  {shownAuthors.map((author, index) => (
                    <span key={`${author.id ?? author.name}-${index}`}>
                      {author.name}
                      {index < shownAuthors.length - 1 ? ", " : ""}
                    </span>
                  ))}
                  {!authorsExpanded && rendered.authorCount > shownAuthors.length && (
                    <span> and {formatNumber(rendered.authorCount - shownAuthors.length)} more</span>
                  )}
                  {rendered.authorCount > 6 && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setAuthorsExpanded((value) => !value)}
                      >
                        {authorsExpanded ? "Show fewer" : "Show all authors"}
                      </button>
                    </>
                  )}
                </>
              ) : (
                "Authors not listed in OpenAlex"
              )}
            </p>

            <div className="drawer-venue-row">
              {rendered.venue && (
                <span className="drawer-venue">
                  <BookOpen size={14} /> {rendered.venue}
                </span>
              )}
              <span className="drawer-venue">
                <Quote size={14} /> {formatNumber(rendered.citations)} citations
              </span>
            </div>

            <div className="drawer-actions">
              {rendered.pdfUrl ? (
                <a
                  className="btn btn-primary"
                  href={rendered.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText size={15} /> Read PDF <ArrowUpRight size={14} />
                </a>
              ) : rendered.oaUrl ? (
                <a
                  className="btn btn-primary"
                  href={rendered.oaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText size={15} /> Open access copy <ArrowUpRight size={14} />
                </a>
              ) : null}
              {rendered.doi && (
                <a
                  className="btn btn-secondary"
                  href={`https://doi.org/${rendered.doi}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Link2 size={15} /> DOI
                </a>
              )}
              <a
                className="btn btn-ghost"
                href={openAlexWorkUrl(rendered.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                OpenAlex <ExternalLink size={13} />
              </a>
            </div>
            {rendered.doi && <p className="drawer-doi">doi:{rendered.doi}</p>}
          </div>

          <section className="drawer-section">
            <div className="section-heading">
              <span className="eyebrow">Abstract</span>
            </div>
            {rendered.abstract ? (
              <MathText text={rendered.abstract} className="abstract-text" />
            ) : (
              <p className="muted-copy">
                OpenAlex does not provide an abstract for this work. The title, authors, venue and citation links
                are still real. Copilot tools will say plainly when they can only work from metadata.
              </p>
            )}
          </section>

          <section className="drawer-section">
            <div className="section-heading">
              <span className="eyebrow">Cite this paper</span>
            </div>
            <div className="citation-box">
              <div className="citation-tabs" role="tablist" aria-label="Citation style">
                {(["bibtex", "apa", "mla"] as CitationStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    role="tab"
                    aria-selected={citationStyle === style}
                    className={cn("citation-tab", citationStyle === style && "is-active")}
                    onClick={() => {
                      setCitationStyle(style);
                      setCopied(false);
                    }}
                  >
                    {style === "bibtex" ? "BibTeX" : style.toUpperCase()}
                  </button>
                ))}
                <button type="button" className="citation-copy" onClick={copyCitation}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="citation-body">{citationText}</pre>
            </div>
          </section>

          <section className="drawer-section copilot-section">
            <div className="copilot-head">
              <div>
                <span className="eyebrow">
                  <Sparkles size={12} /> Research copilot
                </span>
                <h3>Go deeper on this paper</h3>
              </div>
              <span className={cn("ai-provider-chip", effective === "none" && "is-muted")} title={providerTitle}>
                <i /> {providerText}
              </span>
            </div>

            {effective === "none" && (
              <div className="ai-connect">
                <p>
                  The copilot is not connected yet. Add your own OpenAI, OpenRouter or DeepSeek key to break this
                  paper down, extract its equations and quiz yourself.
                </p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSettings}>
                  <Sparkles size={14} /> Set up AI
                </button>
              </div>
            )}

            <div className="ai-task-grid" role="group" aria-label="Copilot actions">
              {AI_TASKS.map((task) => {
                const Icon = task.icon;
                const active = activeTask === task.key;
                const loadingThis = aiLoading === task.key;
                return (
                  <button
                    key={task.key}
                    type="button"
                    className={cn("ai-task-btn", active && "is-active", loadingThis && "is-loading")}
                    onClick={() => void runTask(task.key)}
                    aria-pressed={active}
                  >
                    <span className="ai-task-icon">
                      {loadingThis ? <LoaderCircle size={17} className="spin" /> : <Icon size={17} />}
                    </span>
                    <span className="ai-task-copy">
                      <strong>{task.label}</strong>
                      <small>{task.blurb}</small>
                    </span>
                    <ArrowUpRight size={14} className="ai-task-arrow" />
                  </button>
                );
              })}
            </div>

            {aiError && aiErrorScope === "task" && (
              <AiErrorNotice
                error={aiError}
                onRetry={activeTask ? retryAi : undefined}
                onOpenSettings={onOpenSettings}
                onUseOwnKey={useOwnKey}
              />
            )}

            {activeTask && (
              <div className="ai-output glass" aria-live="polite">
                <div className="ai-output-head">
                  <span className="ai-output-title">{TASK_LABEL[activeTask]}</span>
                  {aiLoading === activeTask ? (
                    <button type="button" className="ai-stop" onClick={stopAi}>
                      <Square size={11} fill="currentColor" /> Stop
                    </button>
                  ) : output ? (
                    <span className="ai-output-done">
                      <Check size={12} /> Ready
                    </span>
                  ) : null}
                </div>
                {output ? (
                  <MathText text={output} markdown className="ai-markdown" />
                ) : aiLoading === activeTask ? (
                  <div className="ai-thinking" role="status">
                    <span className="typing-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <p>Reading the paper closely…</p>
                    <div className="sk sk-line" />
                    <div className="sk sk-line sk-meta" />
                    <div className="sk sk-line sk-short" />
                  </div>
                ) : (
                  <p className="muted-copy">Press the button again to try this action.</p>
                )}
              </div>
            )}

            <div className="ai-chat">
              <div className="ai-chat-head">
                <div>
                  <span className="ai-chat-title">
                    <MessageSquare size={15} /> Ask this paper
                  </span>
                  <small>Follow-up questions grounded in the material above.</small>
                </div>
                {aiLoading === "chat" && (
                  <button type="button" className="ai-stop" onClick={stopAi}>
                    <Square size={11} fill="currentColor" /> Stop
                  </button>
                )}
              </div>

              {chat.length > 0 && (
                <div className="ai-chat-log">
                  {chat.map((message, index) => {
                    const isUser = message.role === "user";
                    const isPending =
                      !isUser && message.content === "" && aiLoading === "chat" && index === chat.length - 1;
                    return (
                      <div
                        key={index}
                        className={cn("chat-bubble", isUser ? "chat-bubble-user" : "chat-bubble-ai")}
                      >
                        {isPending ? (
                          <span className="typing-dots" aria-label="Thinking">
                            <i />
                            <i />
                            <i />
                          </span>
                        ) : isUser ? (
                          <MathText text={message.content} className="chat-text" />
                        ) : (
                          <MathText text={message.content} markdown className="ai-markdown" />
                        )}
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>
              )}

              {aiError && aiErrorScope === "chat" && (
                <AiErrorNotice
                  error={aiError}
                  onRetry={chat.length ? retryAi : undefined}
                  onOpenSettings={onOpenSettings}
                  onUseOwnKey={useOwnKey}
                />
              )}

              <form
                className="ai-chat-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendChat();
                }}
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(event) => setChatInput(event.target.value)}
                  placeholder="Ask about an assumption, a step, or a limitation…"
                  aria-label="Ask this paper a question"
                  maxLength={1500}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm ai-chat-send"
                  disabled={!chatInput.trim() || aiLoading === "chat"}
                  aria-label="Send question"
                  title="Send question"
                >
                  {aiLoading === "chat" ? <LoaderCircle size={15} className="spin" /> : <Send size={15} />}
                </button>
              </form>
            </div>
          </section>

          <section className="drawer-section related-section">
            <div className="section-heading">
              <span className="eyebrow">Connected works</span>
            </div>

            <div className="related-tabs" role="tablist" aria-label="Connected works">
              {RELATED_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={relatedTab === tab.key}
                  className={cn("related-tab", relatedTab === tab.key && "is-active")}
                  disabled={!relatedGraph || relatedCounts[tab.key] === 0}
                  onClick={() => setRelatedTab(tab.key)}
                >
                  {tab.label}
                  <span>{relatedGraph ? relatedCounts[tab.key] : "·"}</span>
                </button>
              ))}
            </div>

            {!relatedGraph && graph.error && graph.stale && (
              <div className="related-error" role="alert">
                <AlertTriangle size={16} />
                <p>{graph.error.message}</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={graph.retry}>
                  <RefreshCw size={13} /> Try again
                </button>
              </div>
            )}

            {!relatedGraph && !graph.error && (
              <div className="related-skeleton" aria-hidden="true">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="related-skeleton-row">
                    <span className="sk sk-dot" />
                    <div>
                      <div className="sk sk-line" />
                      <div className="sk sk-line sk-meta" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {relatedGraph && (
              <>
                {relatedCaption && <p className="related-caption">{relatedCaption}</p>}
                {relatedNodes.length > 0 ? (
                  <div className="related-list">
                    {relatedNodes.map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        className="related-row"
                        onClick={() => onOpenPaper(node)}
                      >
                        <span className={`related-dot dot-${node.group}`} aria-hidden="true" />
                        <span className="related-copy">
                          <strong>{node.title}</strong>
                          <small>
                            {authorLine(node.authors, node.authorCount, 2)} · {node.year ?? "n.d."}
                          </small>
                        </span>
                        <span className="related-cites" title={`${formatNumber(node.citations)} citations`}>
                          <Quote size={12} /> {formatNumber(node.citations)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="muted-copy">OpenAlex lists no {relatedTab === "prior" ? "referenced" : relatedTab === "derivative" ? "citing" : "related"} works for this paper.</p>
                )}
              </>
            )}
          </section>

          <footer className="drawer-foot">
            Metadata and citation links come from OpenAlex. Ideas and claims belong to the authors.
          </footer>
        </div>
      </aside>
    </div>
  );
}
