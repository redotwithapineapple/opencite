export interface Author {
  id: string | null;
  name: string;
}

export interface Biblio {
  volume: string | null;
  issue: string | null;
  firstPage: string | null;
  lastPage: string | null;
}

export interface Paper {
  id: string;
  doi: string | null;
  title: string;
  year: number | null;
  date: string | null;
  citations: number;
  type: string | null;
  authors: Author[];
  authorCount: number;
  venue: string | null;
  abstract: string | null;
  pdfUrl: string | null;
  landingUrl: string | null;
  oaUrl: string | null;
  isOa: boolean;
  referencedWorks: string[];
  relatedWorks: string[];
  citedByApiUrl: string | null;
  fields: string[];
  biblio: Biblio;
  isRetracted: boolean;
}

export type GraphGroup = "focus" | "prior" | "derivative" | "related";

export type GraphNode = Paper & { group: GraphGroup };

export type GraphLinkType = "cites" | "cited_by" | "related";

export interface GraphLink {
  source: string;
  target: string;
  type: GraphLinkType;
}

export interface GraphData {
  focus: Paper;
  nodes: GraphNode[];
  links: GraphLink[];
  counts: {
    prior: number;
    derivative: number;
    related: number;
  };
  sourceCounts: {
    referenced: number;
    citing: number;
  };
  generatedAt: number;
}

export type SortKey = "relevance" | "cited" | "newest";
export type SearchScope = "all" | "title_abstract" | "author" | "doi";

export interface SearchFilters {
  from: number | null;
  to: number | null;
  oaOnly: boolean;
  minCitations: number | null;
  sort: SortKey;
  scope: SearchScope;
}

export interface SearchResponse {
  results: Paper[];
  total: number;
  page: number;
  perPage: number;
  hasMore: boolean;
  elapsedMs: number;
  notice?: string;
}

export type ViewKey = "discover" | "graph" | "study" | "library";
export type StudyTab = "feynman" | "flashcards" | "board";
export type LibraryTab = "collections" | "matrix";

export interface AiConfig {
  mode: "publik" | "own";
  provider: "openai" | "openrouter" | "deepseek";
  apiKey: string;
  model: string;
}

export interface Flashcard {
  id: string;
  paperId: string;
  front: string;
  back: string;
  createdAt: number;
  dueAt: number;
  rating: 0 | 1 | 2 | 3;
  reviews: number;
}

export interface FeynmanFeedback {
  score: number;
  verdict: string;
  strengths: string[];
  gaps: string[];
  missingAssumptions: string[];
  modelExplanation: string;
  flashcards: { front: string; back: string }[];
}

export interface FeynmanEntry {
  id: string;
  paperId: string;
  explanation: string;
  feedback: FeynmanFeedback;
  createdAt: number;
}

export interface MatrixAnalysis {
  methodology: string;
  keyFinding: string;
  mathFramework: string;
  limitations: string;
  analyzedAt: number;
}

export type NoteColor = "amber" | "mint" | "violet" | "rose" | "sky";

export interface BoardNote {
  id: string;
  title: string;
  text: string;
  color: NoteColor;
  x: number;
  y: number;
  paperId: string | null;
  isPaper: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BoardEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface Collection {
  id: string;
  name: string;
  paperIds: string[];
  createdAt: number;
}

export type AuthInfo =
  | { configured: false; state: "unconfigured" }
  | {
      configured: true;
      state: "claimed";
      hasPlan: boolean;
      handle: string | null;
      usedPercent: number | null;
      remainingPercent: number | null;
      prepaidRemainingPercent: number | null;
      resetsAt: string | null;
      planLabel: string | null;
      topUpUrl: string | null;
      usageEnabled: boolean;
    }
  | { configured: true; state: "sign_in"; claimUrl: string; embedUrl: string | null }
  | { configured: true; state: "unreachable"; message: string };
