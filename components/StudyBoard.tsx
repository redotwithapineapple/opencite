"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowUpRight,
  FilePlus2,
  FileText,
  GripHorizontal,
  Layers,
  Maximize2,
  Minus,
  Plus,
  Sparkles,
  SquarePen,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import {
  AiRequestError,
  effectiveAiProvider,
  missingAccessMessage,
  requestAiText,
} from "@/lib/ai-client";
import {
  normalizeConceptMap,
  parseJsonLoose,
} from "@/lib/ai-prompts";
import { pushClientError } from "@/lib/client-log";
import { cn, formatNumber, truncate } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { BoardNote, NoteColor, Paper } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import AiErrorNotice from "./AiErrorNotice";

interface StudyBoardProps {
  currentPaper: Paper | null;
  publikConnected: boolean;
  onOpenSettings: () => void;
  onOpenPaper: (paper: Paper) => void;
}

interface View {
  x: number;
  y: number;
  k: number;
}

const NOTE_W = 248;
const NOTE_H = 218;
const COLORS: NoteColor[] = ["amber", "mint", "violet", "rose", "sky"];
const CONCEPT_COLORS: NoteColor[] = ["mint", "sky", "amber", "rose", "violet", "mint"];
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function newId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${random}`;
}

export default function StudyBoard({
  currentPaper,
  publikConnected,
  onOpenSettings,
  onOpenPaper,
}: StudyBoardProps) {
  const workspace = useWorkspace();
  const { papers, notes, edges, hydrated, aiConfig, addNote, addBoardItems, updateNote, deleteNote, updateAiConfig } =
    workspace;

  const candidates: Paper[] = [];
  if (currentPaper) candidates.push(currentPaper);
  for (const paper of Object.values(papers)) {
    if (!candidates.some((p) => p.id === paper.id)) candidates.push(paper);
  }

  const boardRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<View>({ x: 40, y: 40, k: 1 });
  const dimsRef = useRef({ w: 0, h: 0 });
  const updateNoteRef = useRef(updateNote);
  updateNoteRef.current = updateNote;

  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [dragPreview, setDragPreview] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragPreviewRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickedPaperId, setPickedPaperId] = useState(currentPaper?.id ?? candidates[0]?.id ?? "");
  const [mapping, setMapping] = useState(false);
  const [mapError, setMapError] = useState<AiRequestError | null>(null);
  const [mapTarget, setMapTarget] = useState<Paper | null>(null);
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null);
  const didFitRef = useRef(false);

  const noteDragRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    k: number;
    moved: boolean;
    latestX: number;
    latestY: number;
  } | null>(null);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    viewX: number;
    viewY: number;
    viewK: number;
    moved: boolean;
  } | null>(null);

  const effective = effectiveAiProvider(aiConfig, publikConnected);
  const pickedPaper = candidates.find((p) => p.id === pickedPaperId) ?? candidates[0] ?? null;

  viewRef.current = view;
  dimsRef.current = dims;
  dragPreviewRef.current = dragPreview;

  const effectiveNotes = notes.map((note) =>
    dragPreview && dragPreview.id === note.id ? { ...note, x: dragPreview.x, y: dragPreview.y } : note,
  );
  const effectiveById = new Map(effectiveNotes.map((note) => [note.id, note]));

  function fitToNotes(list: BoardNote[]) {
    const { w, h } = dimsRef.current;
    if (w < 10 || h < 10) return;
    if (!list.length) {
      setView({ x: 40, y: 40, k: 1 });
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const note of list) {
      minX = Math.min(minX, note.x);
      maxX = Math.max(maxX, note.x + NOTE_W);
      minY = Math.min(minY, note.y);
      maxY = Math.max(maxY, note.y + NOTE_H);
    }
    const pad = w < 600 ? 28 : 64;
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const k = clamp(Math.min((w - pad * 2) / bw, (h - pad * 2) / bh), 0.35, 1.05);
    setView({
      k,
      x: (w - bw * k) / 2 - minX * k,
      y: (h - bh * k) / 2 - minY * k,
    });
  }

  /* Size the board. */
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const rect = el.getBoundingClientRect();
      const next = { w: Math.max(1, Math.round(rect.width)), h: Math.max(1, Math.round(rect.height)) };
      setDims((prev) => (prev.w === next.w && prev.h === next.h ? prev : next));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /* Fit saved work into view once when the board opens. */
  useEffect(() => {
    if (!hydrated || didFitRef.current || dims.w < 10) return;
    didFitRef.current = true;
    if (notes.length) fitToNotes(notes);
    // Only the first usable size should move the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, dims.w, dims.h, notes.length]);

  /* Global drag handlers for notes and canvas panning. */
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = noteDragRef.current;
      if (drag && drag.pointerId === event.pointerId) {
        const dx = (event.clientX - drag.startX) / drag.k;
        const dy = (event.clientY - drag.startY) / drag.k;
        if (!drag.moved && Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) > 3) {
          drag.moved = true;
        }
        if (drag.moved) {
          drag.latestX = drag.origX + dx;
          drag.latestY = drag.origY + dy;
          setDragPreview({ id: drag.id, x: drag.latestX, y: drag.latestY });
          event.preventDefault();
        }
        return;
      }
      const pan = panRef.current;
      if (pan && pan.pointerId === event.pointerId) {
        const dx = event.clientX - pan.startX;
        const dy = event.clientY - pan.startY;
        if (!pan.moved && Math.abs(dx) + Math.abs(dy) > 3) pan.moved = true;
        if (pan.moved) {
          setView({ x: pan.viewX + dx, y: pan.viewY + dy, k: pan.viewK });
          event.preventDefault();
        }
      }
    };

    const finish = (event: PointerEvent, cancelled: boolean) => {
      const drag = noteDragRef.current;
      if (drag && drag.pointerId === event.pointerId) {
        noteDragRef.current = null;
        if (drag.moved && !cancelled) {
          updateNoteRef.current(drag.id, { x: drag.latestX, y: drag.latestY });
        }
        setDragPreview(null);
        setFocusNoteId(null);
      }
      const pan = panRef.current;
      if (pan && pan.pointerId === event.pointerId) {
        panRef.current = null;
        setPanning(false);
      }
    };

    const onUp = (event: PointerEvent) => finish(event, false);
    const onCancel = (event: PointerEvent) => finish(event, true);
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, []);

  /* Scroll to pan, Ctrl/⌘ + scroll to zoom around the pointer. */
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if ((event.target as Element | null)?.closest("[data-board-ui]")) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const dx = event.deltaMode === 1 ? event.deltaX * 18 : event.deltaX;
      const dy = event.deltaMode === 1 ? event.deltaY * 18 : event.deltaY;
      if (event.ctrlKey || event.metaKey) {
        const factor = clamp(Math.exp(-dy * 0.0016), 0.75, 1.35);
        setView((prev) => {
          const k = clamp(prev.k * factor, 0.35, 1.8);
          if (k === prev.k) return prev;
          return {
            k,
            x: px - (px - prev.x) * (k / prev.k),
            y: py - (py - prev.y) * (k / prev.k),
          };
        });
      } else {
        setView((prev) => ({ ...prev, x: prev.x - dx, y: prev.y - dy }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /* Escape closes the paper picker unless an AI settings modal is above it. */
  useEffect(() => {
    if (!pickerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".modal-backdrop")) return;
      if (!mapping) setPickerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pickerOpen, mapping]);

  const startNoteDrag = (note: BoardNote, event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    noteDragRef.current = {
      id: note.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origX: note.x,
      origY: note.y,
      k: view.k,
      moved: false,
      latestX: note.x,
      latestY: note.y,
    };
  };

  const startPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as Element | null;
    if (target?.closest("[data-note]") || target?.closest("[data-board-ui]")) return;
    panRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      viewX: view.x,
      viewY: view.y,
      viewK: view.k,
      moved: false,
    };
    setPanning(true);
    if (boardRef.current) {
      try {
        boardRef.current.setPointerCapture(event.pointerId);
      } catch {
        // pointer capture is optional
      }
    }
    event.preventDefault();
  };

  const zoomAtCenter = (factor: number) => {
    setView((prev) => {
      const k = clamp(prev.k * factor, 0.35, 1.8);
      const cx = dimsRef.current.w / 2;
      const cy = dimsRef.current.h / 2;
      return {
        k,
        x: cx - (cx - prev.x) * (k / prev.k),
        y: cy - (cy - prev.y) * (k / prev.k),
      };
    });
  };

  /** Center of the visible board in world coordinates, nudged like a stack when notes already sit there. */
  const freeSpotNearCenter = () => {
    const { w, h } = dimsRef.current;
    let x = (w / 2 - view.x) / view.k - NOTE_W / 2;
    let y = (h / 2 - view.y) / view.k - NOTE_H / 2;
    const occupied = (cx: number, cy: number) =>
      notes.some(
        (note) => Math.abs(note.x - cx) < 24 && Math.abs(note.y - cy) < 24,
      );
    for (let step = 0; step < 16 && occupied(x, y); step += 1) {
      x += 28;
      y += 28;
    }
    return { x, y };
  };

  const addManualNote = () => {
    const spot = freeSpotNearCenter();
    const now = Date.now();
    const id = addNote({
      title: "",
      text: "",
      color: COLORS[notes.length % COLORS.length],
      x: spot.x,
      y: spot.y,
      paperId: null,
      isPaper: false,
    });
    setFocusNoteId(id);
    setPickerOpen(false);
  };

  const pinPaper = (paper: Paper) => {
    const spot = freeSpotNearCenter();
    const id = addNote({
      title: paper.title,
      text: "Why it matters: ",
      color: "violet",
      x: spot.x,
      y: spot.y,
      paperId: paper.id,
      isPaper: true,
    });
    setFocusNoteId(id);
    setPickerOpen(false);
    toast("Paper pinned to the board. Add your own takeaway.", "success");
  };

  const mapPaper = async (paper: Paper) => {
    setMapTarget(paper);
    setMapError(null);

    if (effective === "none") {
      setMapError(
        new AiRequestError(
          missingAccessMessage(aiConfig, publikConnected),
          428,
          "ai_not_configured",
        ),
      );
      return;
    }

    setMapping(true);
    try {
      const result = await requestAiText(
        { task: "concepts", paper },
        { config: aiConfig, publikConnected },
      );
      const parsed = normalizeConceptMap(parseJsonLoose<unknown>(result.text));
      if (!parsed) {
        throw new AiRequestError(
          "The concept map came back in an unexpected shape. Try again.",
          502,
          "bad_format",
        );
      }

      const now = Date.now();
      const maxExistingX = notes.length
        ? Math.max(...notes.map((note) => note.x + NOTE_W))
        : null;
      const { w, h } = dimsRef.current;
      const groupCenterX =
        maxExistingX != null ? maxExistingX + 170 + 380 : (w / 2 - view.x) / view.k;
      const groupCenterY =
        maxExistingX != null
          ? Math.min(...notes.map((note) => note.y)) + 260
          : (h / 2 - view.y) / view.k;

      const limit = parsed.concepts.length;
      const coreId = newId("note");
      const coreNote: BoardNote = {
        id: coreId,
        title: paper.title,
        text: parsed.core,
        color: "violet",
        x: groupCenterX - NOTE_W / 2,
        y: groupCenterY - 105,
        paperId: paper.id,
        isPaper: true,
        createdAt: now,
        updatedAt: now,
      };

      const rx = limit >= 5 ? 356 : 392;
      const ry = limit >= 5 ? 330 : 270;
      const conceptIds: string[] = [];
      const conceptNotes: BoardNote[] = parsed.concepts.map((concept, i) => {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / limit + (limit % 2 === 0 ? Math.PI / limit : 0);
        const cx = groupCenterX + Math.cos(angle) * rx;
        const cy = groupCenterY + Math.sin(angle) * ry * 0.82;
        const id = newId("note");
        conceptIds.push(id);
        return {
          id,
          title: concept.label,
          text: concept.explanation,
          color: CONCEPT_COLORS[i % CONCEPT_COLORS.length],
          x: cx - NOTE_W / 2,
          y: cy - 100,
          paperId: null,
          isPaper: false,
          createdAt: now,
          updatedAt: now,
        };
      });

      const coreRelation = new Map<number, string>();
      const extraLinks: { from: string; to: string; label: string }[] = [];
      const seenPairs = new Set<string>();
      for (const link of parsed.links) {
        if (link.from === -1 || link.to === -1) {
          const other = link.from === -1 ? link.to : link.from;
          if (other >= 0 && other < limit) coreRelation.set(other, link.relation);
        } else {
          const from = conceptIds[link.from];
          const to = conceptIds[link.to];
          if (!from || !to) continue;
          const pair = [from, to].sort().join("|");
          if (seenPairs.has(pair)) continue;
          seenPairs.add(pair);
          extraLinks.push({ from, to, label: link.relation });
        }
      }

      const newEdges = [
        ...conceptIds.map((id, i) => ({
          id: newId("edge"),
          from: coreId,
          to: id,
          label: coreRelation.get(i) ?? "key idea",
        })),
        ...extraLinks.slice(0, 8).map((link) => ({ id: newId("edge"), ...link })),
      ];
      const newNotes = [coreNote, ...conceptNotes];

      addBoardItems(newNotes, newEdges);
      setPickerOpen(false);
      setFocusNoteId(null);
      toast("Concept map added. Drag any note to reshape it.", "success");
      window.requestAnimationFrame(() => fitToNotes(newNotes));
    } catch (e) {
      const err =
        e instanceof AiRequestError
          ? e
          : new AiRequestError(
              e instanceof Error ? e.message : "The concept map could not be made. Try again.",
              0,
              "unknown",
            );
      pushClientError(err.message);
      setMapError(err);
    } finally {
      setMapping(false);
    }
  };

  const useOwnKey = () => {
    updateAiConfig({ mode: "own" });
    onOpenSettings();
  };

  const paperForNote = (paperId: string | null): Paper | undefined => {
    if (!paperId) return undefined;
    return papers[paperId] ?? (currentPaper?.id === paperId ? currentPaper : undefined);
  };

  const edgeCount = edges.filter((edge) => effectiveById.has(edge.from) && effectiveById.has(edge.to)).length;

  return (
    <div
      className={cn("board-surface", panning && "is-panning")}
      ref={boardRef}
      onPointerDown={startPan}
      aria-label="Infinite visual study board"
    >
      <div className="board-toolbar glass" data-board-ui>
        <button type="button" className="btn btn-secondary btn-sm" onClick={addManualNote}>
          <SquarePen size={15} /> Add note
        </button>
        <button
          type="button"
          className={cn("btn btn-primary btn-sm", pickerOpen && "is-open")}
          onClick={() => {
            if (mapping) return;
            setPickerOpen((value) => !value);
            setMapError(null);
            if (!pickedPaper && candidates[0]) setPickedPaperId(candidates[0].id);
          }}
          aria-expanded={pickerOpen}
        >
          <Sparkles size={15} /> Map a paper
        </button>
      </div>

      {pickerOpen && (
        <section className="board-picker glass" data-board-ui aria-label="Paper picker for the concept map">
          <div className="board-picker-head">
            <span className="eyebrow">Work with a paper</span>
            <button
              type="button"
              className="icon-btn icon-btn-xs"
              onClick={() => setPickerOpen(false)}
              disabled={mapping}
              aria-label="Close paper picker"
            >
              <X size={14} />
            </button>
          </div>

          {candidates.length ? (
            <>
              <label className="field">
                <span>Paper</span>
                <select
                  value={pickedPaper?.id ?? ""}
                  onChange={(event) => {
                    setPickedPaperId(event.target.value);
                    setMapError(null);
                  }}
                  disabled={mapping}
                >
                  {candidates.map((paper) => (
                    <option key={paper.id} value={paper.id}>
                      {paper.year ? `${paper.year} · ` : ""}
                      {truncate(paper.title, 70)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="board-picker-copy">
                Make a concept map around the paper&apos;s core idea, or pin it as a card and add your own sticky
                notes.
              </p>
              {mapError && (
                <AiErrorNotice
                  error={mapError}
                  onOpenSettings={onOpenSettings}
                  onUseOwnKey={useOwnKey}
                  onRetry={
                    mapError.code === "ai_not_configured"
                      ? undefined
                      : pickedPaper
                        ? () => void mapPaper(pickedPaper)
                        : undefined
                  }
                />
              )}
              <div className="board-picker-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => pickedPaper && void mapPaper(pickedPaper)}
                  disabled={mapping || !pickedPaper}
                >
                  {mapping ? (
                    <>
                      <span className="typing-dots typing-dots-inline" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      Sketching the map…
                    </>
                  ) : (
                    <>
                      <Sparkles size={15} /> Make concept map
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => pickedPaper && pinPaper(pickedPaper)}
                  disabled={mapping || !pickedPaper}
                >
                  <FilePlus2 size={15} /> Pin as card
                </button>
              </div>
            </>
          ) : (
            <p className="muted-copy">
              Open a paper in Discover, or save one to your library, and it will show up here.
            </p>
          )}
        </section>
      )}

      <div className="board-count glass" data-board-ui>
        <Layers size={14} /> {formatNumber(notes.length)} note{notes.length === 1 ? "" : "s"} ·{" "}
        {formatNumber(edgeCount)} link{edgeCount === 1 ? "" : "s"}
      </div>

      <div
        className="board-world"
        style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.k})` }}
      >
        <svg className="board-edges" aria-hidden="true">
          {edges.map((edge) => {
            const from = effectiveById.get(edge.from);
            const to = effectiveById.get(edge.to);
            if (!from || !to) return null;
            const x1 = from.x + NOTE_W / 2;
            const y1 = from.y + NOTE_H / 2;
            const x2 = to.x + NOTE_W / 2;
            const y2 = to.y + NOTE_H / 2;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const bend = Math.min(46, len * 0.075);
            const nx = -dy / len;
            const ny = dx / len;
            const mx = (x1 + x2) / 2 + nx * bend;
            const my = (y1 + y2) / 2 + ny * bend;
            const lx = (x1 + 2 * mx + x2) / 4;
            const ly = (y1 + 2 * my + y2) / 4;
            return (
              <g key={edge.id}>
                <path
                  d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`}
                  fill="none"
                  stroke="rgba(202,190,255,0.34)"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <circle cx={x1} cy={y1} r="2.4" fill="rgba(202,190,255,0.55)" />
                <circle cx={x2} cy={y2} r="2.4" fill="rgba(202,190,255,0.55)" />
                {edge.label && view.k >= 0.52 && (
                  <text x={lx} y={ly - 5} textAnchor="middle">
                    {truncate(edge.label, 24)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {effectiveNotes.map((note) => {
          const linkedPaper = paperForNote(note.paperId);
          return (
            <article
              key={note.id}
              data-note
              className={cn(
                "board-note",
                `note-${note.color}`,
                note.isPaper && "is-paper",
                dragPreview?.id === note.id && "is-dragging",
              )}
              style={{ transform: `translate3d(${note.x}px, ${note.y}px, 0)` }}
            >
              <div
                className="note-head"
                onPointerDown={(event) => startNoteDrag(note, event)}
                title="Drag to move this note"
              >
                <span className="note-grip" aria-hidden="true">
                  <GripHorizontal size={16} />
                </span>
                <span className="note-kind">
                  {note.isPaper ? (
                    <>
                      <FileText size={11} /> Paper
                    </>
                  ) : (
                    "Note"
                  )}
                </span>
                <button
                  type="button"
                  className="note-delete"
                  aria-label={`Delete note ${note.title || "untitled"}`}
                  title="Delete note"
                  onClick={() => deleteNote(note.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>

              <input
                type="text"
                className="note-title-input"
                value={note.title}
                onChange={(event) => updateNote(note.id, { title: event.target.value.slice(0, 200) })}
                placeholder={note.isPaper ? "Paper title" : "Untitled idea"}
                aria-label="Note title"
              />
              <textarea
                className="note-text-input"
                value={note.text}
                onChange={(event) => updateNote(note.id, { text: event.target.value.slice(0, 1800) })}
                placeholder={
                  note.isPaper
                    ? "Add your takeaway, a criticism, or a question…"
                    : "Write the thought before it slips…"
                }
                aria-label="Note text"
                autoFocus={focusNoteId === note.id}
                spellCheck
              />

              <div className="note-foot">
                <div className="note-colors" role="group" aria-label="Note color">
                  {COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={cn("note-color", `is-${color}`, note.color === color && "is-active")}
                      aria-label={`Use ${color} for this note`}
                      aria-pressed={note.color === color}
                      onClick={() => updateNote(note.id, { color })}
                    />
                  ))}
                </div>
                {note.isPaper && linkedPaper && (
                  <button type="button" className="note-open" onClick={() => onOpenPaper(linkedPaper)}>
                    Read paper <ArrowUpRight size={12} />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {notes.length === 0 && (
        <div className="board-empty glass" data-board-ui>
          <span className="empty-icon empty-icon-glow">
            <StickyNote size={24} />
          </span>
          <h3>A blank wall for your thinking.</h3>
          <p>
            Add a sticky note, or let the copilot turn a paper into a concept map around its core idea. Everything
            stays pinned when you come back.
          </p>
          <div className="board-empty-actions">
            <button type="button" className="btn btn-primary" onClick={addManualNote}>
              <SquarePen size={15} /> Add your first note
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setPickerOpen(true)}>
              <Sparkles size={15} /> Map a paper
            </button>
          </div>
        </div>
      )}

      <div className="board-hint glass" data-board-ui>
        <span className="board-hint-desktop">Drag the canvas to pan · Scroll to pan · Ctrl/⌘ + scroll to zoom</span>
        <span className="board-hint-mobile">Drag the canvas to pan · Use + and − to zoom</span>
      </div>

      <div className="board-zoom glass" data-board-ui role="group" aria-label="Board zoom controls">
        <button type="button" onClick={() => zoomAtCenter(1.25)} aria-label="Zoom in" title="Zoom in">
          <Plus size={16} />
        </button>
        <button type="button" onClick={() => zoomAtCenter(0.8)} aria-label="Zoom out" title="Zoom out">
          <Minus size={16} />
        </button>
        <button
          type="button"
          onClick={() => fitToNotes(effectiveNotes)}
          aria-label="Fit all notes in view"
          title="Fit all notes"
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
}
