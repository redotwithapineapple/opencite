"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type {
  AiConfig,
  Author,
  BoardEdge,
  BoardNote,
  Collection,
  FeynmanEntry,
  FeynmanFeedback,
  Flashcard,
  MatrixAnalysis,
  NoteColor,
  Paper,
} from "./types";
import { toast } from "./toast";

const STORAGE_KEY = "opencite:workspace:v1";

export const DEFAULT_AI_CONFIG: AiConfig = {
  mode: "publik",
  provider: "openai",
  apiKey: "",
  model: "gpt-4o-mini",
};

export interface WorkspaceState {
  version: 1;
  papers: Record<string, Paper>;
  collections: Collection[];
  notes: BoardNote[];
  edges: BoardEdge[];
  flashcards: Flashcard[];
  feynman: FeynmanEntry[];
  matrix: Record<string, MatrixAnalysis>;
  matrixIds: string[];
  aiConfig: AiConfig;
}

export type NewBoardNote = Omit<BoardNote, "id" | "createdAt" | "updatedAt"> & { id?: string };

interface WorkspaceContextValue extends WorkspaceState {
  hydrated: boolean;
  addPaperToCollection: (paper: Paper, collectionId: string) => void;
  removePaperFromCollection: (paperId: string, collectionId: string) => void;
  quickSavePaper: (paper: Paper) => boolean;
  createCollection: (name: string) => string | null;
  deleteCollection: (id: string) => void;
  renameCollection: (id: string, name: string) => void;
  addNote: (input: NewBoardNote) => string;
  addBoardItems: (notes: BoardNote[], edges: BoardEdge[]) => void;
  updateNote: (id: string, patch: Partial<Pick<BoardNote, "title" | "text" | "color" | "x" | "y">>) => void;
  deleteNote: (id: string) => void;
  clearBoard: () => void;
  addFlashcards: (paperId: string, cards: { front: string; back: string }[]) => number;
  rateFlashcard: (id: string, rating: 1 | 2 | 3) => void;
  deleteFlashcard: (id: string) => void;
  saveFeynman: (paperId: string, explanation: string, feedback: FeynmanFeedback) => string;
  saveMatrix: (paperId: string, analysis: MatrixAnalysis) => void;
  toggleMatrix: (paperId: string) => boolean;
  updateAiConfig: (patch: Partial<AiConfig>) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function newId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${random}`;
}

function defaultState(): WorkspaceState {
  return {
    version: 1,
    papers: {},
    collections: [
      { id: "reading-list", name: "Reading list", paperIds: [], createdAt: 0 },
    ],
    notes: [],
    edges: [],
    flashcards: [],
    feynman: [],
    matrix: {},
    matrixIds: [],
    aiConfig: { ...DEFAULT_AI_CONFIG },
  };
}

const NOTE_COLORS: NoteColor[] = ["amber", "mint", "violet", "rose", "sky"];

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const textOr = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);

const finiteNumber = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const optionalText = (value: unknown): string | null => (typeof value === "string" ? value : null);

function normalizePaper(id: string, value: unknown): Paper | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  const authors: Author[] = Array.isArray(p.authors)
    ? p.authors
        .filter(
          (a): a is { id?: unknown; name: string } =>
            Boolean(a) && typeof a === "object" && typeof (a as { name?: unknown }).name === "string",
        )
        .map((a) => ({ id: optionalText(a.id), name: a.name }))
    : [];
  const biblio =
    p.biblio && typeof p.biblio === "object" && !Array.isArray(p.biblio)
      ? (p.biblio as Record<string, unknown>)
      : {};
  return {
    id: textOr(p.id) || id,
    doi: optionalText(p.doi),
    title: textOr(p.title) || "Untitled work",
    year: typeof p.year === "number" && Number.isFinite(p.year) ? p.year : null,
    date: optionalText(p.date),
    citations: finiteNumber(p.citations, 0),
    type: optionalText(p.type),
    authors,
    authorCount: Math.max(finiteNumber(p.authorCount, authors.length), authors.length),
    venue: optionalText(p.venue),
    abstract: optionalText(p.abstract),
    pdfUrl: optionalText(p.pdfUrl),
    landingUrl: optionalText(p.landingUrl),
    oaUrl: optionalText(p.oaUrl),
    isOa: Boolean(p.isOa),
    referencedWorks: stringList(p.referencedWorks),
    relatedWorks: stringList(p.relatedWorks),
    citedByApiUrl: optionalText(p.citedByApiUrl),
    fields: stringList(p.fields),
    biblio: {
      volume: optionalText(biblio.volume),
      issue: optionalText(biblio.issue),
      firstPage: optionalText(biblio.firstPage),
      lastPage: optionalText(biblio.lastPage),
    },
    isRetracted: Boolean(p.isRetracted),
  };
}

function normalizePapers(raw: unknown): Record<string, Paper> {
  const out: Record<string, Paper> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!id) continue;
    const paper = normalizePaper(id, value);
    if (paper) out[id] = paper;
  }
  return out;
}

function normalizeFeynmanFeedback(raw: unknown): FeynmanFeedback | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const f = raw as Record<string, unknown>;
  if (typeof f.score !== "number" || !Number.isFinite(f.score)) return null;
  return {
    score: Math.max(0, Math.min(100, Math.round(f.score))),
    verdict: textOr(f.verdict),
    strengths: stringList(f.strengths),
    gaps: stringList(f.gaps),
    missingAssumptions: stringList(f.missingAssumptions),
    modelExplanation: textOr(f.modelExplanation),
    flashcards: Array.isArray(f.flashcards)
      ? f.flashcards
          .filter(
            (card): card is { front: string; back: string } =>
              Boolean(card) &&
              typeof card === "object" &&
              typeof (card as { front?: unknown }).front === "string" &&
              typeof (card as { back?: unknown }).back === "string",
          )
          .map((card) => ({ front: card.front, back: card.back }))
      : [],
  };
}

function normalizeLoaded(raw: unknown): WorkspaceState {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<WorkspaceState>;
  const collections = Array.isArray(r.collections)
    ? r.collections
        .filter((c): c is Collection => Boolean(c && typeof c.id === "string" && typeof c.name === "string"))
        .map((c) => ({
          id: c.id,
          name: String(c.name).slice(0, 60) || "Untitled",
          paperIds: Array.isArray(c.paperIds) ? c.paperIds.filter((id) => typeof id === "string") : [],
          createdAt: typeof c.createdAt === "number" ? c.createdAt : Date.now(),
        }))
    : base.collections;
  const notes: BoardNote[] = Array.isArray(r.notes)
    ? r.notes
        .filter((n): n is BoardNote => Boolean(n && typeof n.id === "string"))
        .map((n) => ({
          id: n.id,
          title: typeof n.title === "string" ? n.title : "",
          text: typeof n.text === "string" ? n.text : "",
          color: NOTE_COLORS.includes(n.color) ? n.color : "amber",
          x: typeof n.x === "number" ? n.x : 0,
          y: typeof n.y === "number" ? n.y : 0,
          paperId: typeof n.paperId === "string" ? n.paperId : null,
          isPaper: Boolean(n.isPaper),
          createdAt: typeof n.createdAt === "number" ? n.createdAt : Date.now(),
          updatedAt: typeof n.updatedAt === "number" ? n.updatedAt : Date.now(),
        }))
    : [];
  const edges: BoardEdge[] = Array.isArray(r.edges)
    ? r.edges
        .filter((e): e is BoardEdge => Boolean(e && typeof e.id === "string" && e.from && e.to))
        .map((e) => ({
          id: e.id,
          from: e.from,
          to: e.to,
          label: typeof e.label === "string" ? e.label : "",
        }))
    : [];
  const flashcards: Flashcard[] = Array.isArray(r.flashcards)
    ? r.flashcards
        .filter((c): c is Flashcard => Boolean(c && typeof c.id === "string" && c.front && c.back))
        .map((c) => ({
          id: c.id,
          paperId: String(c.paperId ?? ""),
          front: String(c.front),
          back: String(c.back),
          createdAt: typeof c.createdAt === "number" ? c.createdAt : Date.now(),
          dueAt: typeof c.dueAt === "number" ? c.dueAt : Date.now(),
          rating: [0, 1, 2, 3].includes(c.rating) ? c.rating : 0,
          reviews: typeof c.reviews === "number" ? c.reviews : 0,
        }))
    : [];
  const feynman: FeynmanEntry[] = Array.isArray(r.feynman)
    ? r.feynman.flatMap((entry) => {
        if (!entry || typeof entry !== "object" || typeof entry.id !== "string") return [];
        const feedback = normalizeFeynmanFeedback(entry.feedback);
        if (!feedback) return [];
        return [
          {
            id: entry.id,
            paperId: textOr(entry.paperId),
            explanation: textOr(entry.explanation),
            feedback,
            createdAt: finiteNumber(entry.createdAt, Date.now()),
          },
        ];
      })
    : [];
  const matrix: Record<string, MatrixAnalysis> = {};
  if (r.matrix && typeof r.matrix === "object" && !Array.isArray(r.matrix)) {
    for (const [id, value] of Object.entries(r.matrix as Record<string, unknown>)) {
      if (!id || !value || typeof value !== "object" || Array.isArray(value)) continue;
      const m = value as Record<string, unknown>;
      matrix[id] = {
        methodology: textOr(m.methodology),
        keyFinding: textOr(m.keyFinding),
        mathFramework: textOr(m.mathFramework),
        limitations: textOr(m.limitations),
        analyzedAt: finiteNumber(m.analyzedAt, Date.now()),
      };
    }
  }
  const matrixIds = Array.isArray(r.matrixIds)
    ? r.matrixIds.filter((id): id is string => typeof id === "string").slice(0, 5)
    : [];
  const aiConfig: AiConfig = {
    ...DEFAULT_AI_CONFIG,
    ...(r.aiConfig && typeof r.aiConfig === "object" ? r.aiConfig : {}),
  };
  if (!["openai", "openrouter", "deepseek"].includes(aiConfig.provider)) {
    aiConfig.provider = "openai";
  }
  if (!["publik", "own"].includes(aiConfig.mode)) aiConfig.mode = "publik";
  aiConfig.apiKey = typeof aiConfig.apiKey === "string" ? aiConfig.apiKey : "";
  aiConfig.model = typeof aiConfig.model === "string" ? aiConfig.model : "";

  return {
    version: 1,
    papers: normalizePapers(r.papers),
    collections: collections.length ? collections : base.collections,
    notes,
    edges,
    flashcards,
    feynman,
    matrix,
    matrixIds,
    aiConfig,
  };
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(defaultState);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setState(normalizeLoaded(JSON.parse(raw)));
    } catch {
      // A corrupt or blocked store should never stop the app from opening.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Private mode or a full quota: keep going with in-memory state.
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [state, hydrated]);

  const addPaperToCollection = (paper: Paper, collectionId: string) => {
    setState((prev) => {
      if (!prev.collections.some((c) => c.id === collectionId)) return prev;
      return {
        ...prev,
        papers: { ...prev.papers, [paper.id]: paper },
        collections: prev.collections.map((c) =>
          c.id === collectionId
            ? { ...c, paperIds: c.paperIds.includes(paper.id) ? c.paperIds : [...c.paperIds, paper.id] }
            : c,
        ),
      };
    });
  };

  const removePaperFromCollection = (paperId: string, collectionId: string) => {
    setState((prev) => ({
      ...prev,
      collections: prev.collections.map((c) =>
        c.id === collectionId ? { ...c, paperIds: c.paperIds.filter((id) => id !== paperId) } : c,
      ),
    }));
  };

  const quickSavePaper = (paper: Paper): boolean => {
    const target = state.collections[0];
    if (!target) return false;
    if (target.paperIds.includes(paper.id)) return false;
    addPaperToCollection(paper, target.id);
    return true;
  };

  const createCollection = (name: string): string | null => {
    const clean = name.trim().slice(0, 48);
    if (!clean) return null;
    const id = newId("col");
    setState((prev) => ({
      ...prev,
      collections: [...prev.collections, { id, name: clean, paperIds: [], createdAt: Date.now() }],
    }));
    return id;
  };

  const deleteCollection = (id: string) => {
    if (state.collections.length <= 1) {
      toast("Keep at least one collection.", "info");
      return;
    }
    setState((prev) => ({
      ...prev,
      collections: prev.collections.length <= 1 ? prev.collections : prev.collections.filter((c) => c.id !== id),
    }));
  };

  const renameCollection = (id: string, name: string) => {
    const clean = name.trim().slice(0, 48);
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      collections: prev.collections.map((c) => (c.id === id ? { ...c, name: clean } : c)),
    }));
  };

  const addNote = (input: NewBoardNote): string => {
    const id = input.id ?? newId("note");
    const now = Date.now();
    const note: BoardNote = {
      ...input,
      id,
      createdAt: now,
      updatedAt: now,
      paperId: input.paperId ?? null,
      isPaper: Boolean(input.isPaper),
    };
    setState((prev) => ({ ...prev, notes: [...prev.notes, note] }));
    return id;
  };

  const addBoardItems = (newNotes: BoardNote[], newEdges: BoardEdge[]) => {
    setState((prev) => {
      const noteIds = new Set(newNotes.map((n) => n.id));
      const edgeIds = new Set(newEdges.map((e) => e.id));
      return {
        ...prev,
        notes: [...prev.notes.filter((n) => !noteIds.has(n.id)), ...newNotes],
        edges: [...prev.edges.filter((e) => !edgeIds.has(e.id)), ...newEdges],
      };
    });
  };

  const updateNote = (
    id: string,
    patch: Partial<Pick<BoardNote, "title" | "text" | "color" | "x" | "y">>,
  ) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)),
    }));
  };

  const deleteNote = (id: string) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== id),
      edges: prev.edges.filter((e) => e.from !== id && e.to !== id),
    }));
  };

  const clearBoard = () => {
    setState((prev) => ({ ...prev, notes: [], edges: [] }));
  };

  const addFlashcards = (paperId: string, cards: { front: string; back: string }[]): number => {
    const currentFronts = new Set(
      state.flashcards
        .filter((c) => c.paperId === paperId)
        .map((c) => c.front.trim().toLowerCase()),
    );
    const now = Date.now();
    const fresh: Flashcard[] = [];
    for (const card of cards) {
      const front = card.front.trim();
      const back = card.back.trim();
      if (!front || !back) continue;
      const key = front.toLowerCase();
      if (currentFronts.has(key)) continue;
      currentFronts.add(key);
      fresh.push({
        id: newId("card"),
        paperId,
        front,
        back,
        createdAt: now,
        dueAt: now,
        rating: 0,
        reviews: 0,
      });
    }
    if (!fresh.length) return 0;
    setState((prev) => ({ ...prev, flashcards: [...fresh, ...prev.flashcards] }));
    return fresh.length;
  };

  const rateFlashcard = (id: string, rating: 1 | 2 | 3) => {
    const now = Date.now();
    const delay =
      rating === 1 ? 10 * 60_000 : rating === 2 ? 24 * 60 * 60_000 : 4 * 24 * 60 * 60_000;
    setState((prev) => ({
      ...prev,
      flashcards: prev.flashcards.map((c) =>
        c.id === id ? { ...c, rating, reviews: c.reviews + 1, dueAt: now + delay } : c,
      ),
    }));
  };

  const deleteFlashcard = (id: string) => {
    setState((prev) => ({ ...prev, flashcards: prev.flashcards.filter((c) => c.id !== id) }));
  };

  const saveFeynman = (paperId: string, explanation: string, feedback: FeynmanFeedback): string => {
    const entry: FeynmanEntry = {
      id: newId("feyn"),
      paperId,
      explanation,
      feedback,
      createdAt: Date.now(),
    };
    setState((prev) => ({ ...prev, feynman: [entry, ...prev.feynman].slice(0, 80) }));
    return entry.id;
  };

  const saveMatrix = (paperId: string, analysis: MatrixAnalysis) => {
    setState((prev) => ({ ...prev, matrix: { ...prev.matrix, [paperId]: analysis } }));
  };

  const toggleMatrix = (paperId: string): boolean => {
    const selected = state.matrixIds;
    if (selected.includes(paperId)) {
      setState((prev) => ({ ...prev, matrixIds: prev.matrixIds.filter((id) => id !== paperId) }));
      return true;
    }
    if (selected.length >= 5) return false;
    setState((prev) =>
      prev.matrixIds.includes(paperId) || prev.matrixIds.length >= 5
        ? prev
        : { ...prev, matrixIds: [...prev.matrixIds, paperId] },
    );
    return true;
  };

  const updateAiConfig = (patch: Partial<AiConfig>) => {
    setState((prev) => ({ ...prev, aiConfig: { ...prev.aiConfig, ...patch } }));
  };

  const value: WorkspaceContextValue = {
    ...state,
    hydrated,
    addPaperToCollection,
    removePaperFromCollection,
    quickSavePaper,
    createCollection,
    deleteCollection,
    renameCollection,
    addNote,
    addBoardItems,
    updateNote,
    deleteNote,
    clearBoard,
    addFlashcards,
    rateFlashcard,
    deleteFlashcard,
    saveFeynman,
    saveMatrix,
    toggleMatrix,
    updateAiConfig,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
