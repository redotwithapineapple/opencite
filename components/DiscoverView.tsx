"use client";

import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  Sparkles,
  X,
} from "lucide-react";
import type { Paper, SearchFilters, SearchScope, SortKey } from "@/lib/types";
import type { GraphError } from "@/lib/hooks/use-paper-graph";
import type { usePaperSearch } from "@/lib/hooks/use-paper-search";
import { cn, formatNumber } from "@/lib/format";
import { toast } from "@/lib/toast";
import { useWorkspace } from "@/lib/workspace";
import GraphPanel from "./GraphPanel";
import PaperCard from "./PaperCard";

interface DiscoverViewProps {
  search: ReturnType<typeof usePaperSearch>;
  graph: {
    data: ReturnType<typeof import("@/lib/hooks/use-paper-graph").usePaperGraph>["data"];
    loading: boolean;
    error: GraphError | null;
    stale: boolean;
    retry: () => void;
  };
  focusPaper: Paper | null;
  onOpenPaper: (paper: Paper) => void;
  onNodeClick: (paper: Paper) => void;
  onExpandGraph: () => void;
}

const SUGGESTIONS = [
  "Time-dependent Schrödinger equation",
  "CRISPR base editing",
  "Attention is all you need",
  "Black hole information paradox",
  "Navier–Stokes existence",
  "AlphaFold protein structure",
];

const MIN_CITATIONS = [10, 50, 100, 500, 1000, 5000, 10000];

const SCOPE_OPTIONS: { value: SearchScope; label: string }[] = [
  { value: "all", label: "All fields" },
  { value: "title_abstract", label: "Title & abstract" },
  { value: "author", label: "Author" },
  { value: "doi", label: "DOI" },
];

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "relevance", label: "Relevance" },
  { value: "cited", label: "Most cited" },
  { value: "newest", label: "Newest" },
];

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: CURRENT_YEAR - 1899 }, (_, i) => CURRENT_YEAR - i);

const PLACEHOLDER_BY_SCOPE: Record<SearchScope, string> = {
  all: "Search a topic, concept, author, or paste a DOI…",
  title_abstract: "Describe the idea in words, e.g. time-dependent Schrödinger equation",
  author: "Type an author name, e.g. Albert Einstein",
  doi: "Paste a DOI, e.g. 10.1103/PhysRev.47.777",
};

function SkeletonCard() {
  return (
    <div className="paper-card paper-card-skeleton" aria-hidden="true">
      <div className="sk sk-line sk-short" />
      <div className="sk sk-line sk-title" />
      <div className="sk sk-line sk-title sk-title-two" />
      <div className="sk sk-line sk-meta" />
      <div className="sk sk-line" />
      <div className="sk sk-line sk-meta" />
    </div>
  );
}

export default function DiscoverView({
  search,
  graph,
  focusPaper,
  onOpenPaper,
  onNodeClick,
  onExpandGraph,
}: DiscoverViewProps) {
  const workspace = useWorkspace();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const readingList = workspace.collections[0];
  const savedSet = new Set(readingList?.paperIds ?? []);

  const {
    query,
    setQuery,
    filters,
    committedQuery,
    results,
    total,
    hasMore,
    elapsedMs,
    notice,
    loading,
    loadingMore,
    error,
    hasActiveFilters,
    submitSearch,
    updateFilters,
    resetAllFilters,
    loadMore,
    retry,
  } = search;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitSearch();
  };

  const onSuggestion = (text: string) => {
    submitSearch(text, { scope: "all" });
  };

  const toggleSave = (paper: Paper) => {
    if (!readingList) return;
    if (savedSet.has(paper.id)) {
      workspace.removePaperFromCollection(paper.id, readingList.id);
      toast(`Removed from ${readingList.name}.`, "info");
    } else {
      workspace.addPaperToCollection(paper, readingList.id);
      toast(`Saved to ${readingList.name}.`, "success");
    }
  };

  const showInitialSkeleton = loading && results.length === 0;
  const autoRetrying = Boolean(error?.auto);
  const showErrorPanel = Boolean(error && !loading && results.length === 0);
  const showLoadMoreError = Boolean(error && !loading && results.length > 0);
  const hasResults = results.length > 0;
  const sortLabel = SORT_OPTIONS.find((option) => option.value === filters.sort)?.label ?? "Relevance";

  return (
    <div className="view discover-view">
      <section className="hero">
        <span className="eyebrow eyebrow-accent">
          <span className="live-dot" /> Live from OpenAlex · 250M+ works
        </span>
        <h1>
          Find the paper. <em>See the whole field.</em>
        </h1>
        <p className="hero-copy">
          Search real scholarly literature, then follow the citations that matter — from the first idea to the
          latest result.
        </p>
      </section>

      <section className="search-panel glass" aria-label="Search OpenAlex">
        <form className="search-form" onSubmit={onSubmit}>
          <label className="search-scope">
            <span className="sr-only">Search field</span>
            <select
              value={filters.scope}
              onChange={(event) => updateFilters({ scope: event.target.value as SearchScope })}
              aria-label="Search field"
            >
              {SCOPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown size={14} aria-hidden="true" />
          </label>
          <div className="search-input-wrap">
            <Search size={19} aria-hidden="true" />
            <input
              type="text"
              className="search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={PLACEHOLDER_BY_SCOPE[filters.scope]}
              aria-label="Search papers"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setQuery("")}
                aria-label="Clear search text"
                title="Clear"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <button type="submit" className="btn btn-primary search-submit">
            {loading ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />}
            <span>{loading ? "Searching…" : "Search"}</span>
          </button>
        </form>

        <div id="search-filters-panel" className={cn("search-filters", filtersOpen && "is-open")}>
          <div className="filter-field">
            <span className="filter-label">Year</span>
            <div className="year-range">
              <select
                value={filters.from ?? ""}
                onChange={(event) =>
                  updateFilters({ from: event.target.value ? Number(event.target.value) : null })
                }
                aria-label="From year"
              >
                <option value="">Any</option>
                {YEARS.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
              <span>to</span>
              <select
                value={filters.to ?? ""}
                onChange={(event) =>
                  updateFilters({ to: event.target.value ? Number(event.target.value) : null })
                }
                aria-label="To year"
              >
                <option value="">Any</option>
                {YEARS.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="filter-field">
            <span className="filter-label">Citations</span>
            <select
              value={filters.minCitations ?? ""}
              onChange={(event) =>
                updateFilters({
                  minCitations: event.target.value ? Number(event.target.value) : null,
                })
              }
              aria-label="Minimum citations"
            >
              <option value="">Any count</option>
              {MIN_CITATIONS.map((count) => (
                <option key={count} value={count}>
                  {formatNumber(count)}+
                </option>
              ))}
            </select>
          </div>

          <div className="filter-field">
            <span className="filter-label">Sort by</span>
            <select
              value={filters.sort}
              onChange={(event) => updateFilters({ sort: event.target.value as SortKey })}
              aria-label="Sort results"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-field filter-field-toggle">
            <span className="filter-label">Access</span>
            <button
              type="button"
              role="switch"
              aria-checked={filters.oaOnly}
              className={cn("switch", filters.oaOnly && "is-on")}
              onClick={() => updateFilters({ oaOnly: !filters.oaOnly })}
            >
              <i />
            </button>
            <span className="toggle-text">OA PDF only</span>
          </div>

          {hasActiveFilters && (
            <button type="button" className="filter-reset" onClick={resetAllFilters}>
              <RotateCcw size={13} /> Reset
            </button>
          )}

        </div>

        <button
          type="button"
          className="filter-mobile-toggle"
          onClick={() => setFiltersOpen((value) => !value)}
          aria-expanded={filtersOpen}
          aria-controls="search-filters-panel"
        >
          Filters {hasActiveFilters ? <i className="filter-count" /> : null}
          <ChevronDown size={14} className={cn(filtersOpen && "is-open")} />
        </button>
      </section>

      <div className="suggestion-row" aria-label="Example searches">
        <span className="suggestion-label">
          <Sparkles size={13} /> Try
        </span>
        <div className="suggestion-chips">
          {SUGGESTIONS.map((text) => (
            <button
              key={text}
              type="button"
              className={cn("chip", committedQuery === text && "is-active")}
              onClick={() => onSuggestion(text)}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      <div className="discover-grid">
        <section className="results-col" aria-label="Search results">
          <div className="results-head">
            <div>
              <span className="eyebrow">Papers</span>
              <h2>
                {showInitialSkeleton
                  ? "Searching OpenAlex…"
                  : total > 0
                    ? `${formatNumber(total)} ${total === 1 ? "paper" : "papers"}`
                    : "No papers yet"}
              </h2>
            </div>
            <p className="results-meta" aria-live="polite">
              {loading && !autoRetrying ? (
                "Reading the shelves…"
              ) : autoRetrying ? (
                error?.message
              ) : hasResults ? (
                <>
                  {committedQuery ? (
                    <>
                      for <span>&ldquo;{committedQuery}&rdquo;</span>
                    </>
                  ) : (
                    "matching your filters"
                  )}{" "}
                  · {sortLabel.toLowerCase()} · {elapsedMs > 0 ? `${(elapsedMs / 1000).toFixed(2)}s` : "live"}
                </>
              ) : (
                "Live results appear here."
              )}
            </p>
          </div>

          {notice && !showErrorPanel && (
            <div className="search-banner search-banner-info" role="status">
              <AlertTriangle size={15} />
              <span>{notice}</span>
            </div>
          )}

          {autoRetrying && (
            <div className="search-banner search-banner-busy" role="status">
              <LoaderCircle size={15} className="spin" />
              <span>{error?.message}</span>
            </div>
          )}

          {showInitialSkeleton && (
            <div className="paper-list" aria-hidden="true">
              {[0, 1, 2, 3].map((item) => (
                <SkeletonCard key={item} />
              ))}
            </div>
          )}

          {showErrorPanel && error && (
            <div className="empty-state glass" role="alert">
              <span className="empty-icon empty-icon-warn">
                <AlertTriangle size={22} />
              </span>
              <h3>OpenAlex did not answer</h3>
              <p>{error.message}</p>
              <div className="empty-actions">
                <button type="button" className="btn btn-primary" onClick={retry}>
                  <RefreshCw size={15} /> Try again
                </button>
              </div>
              <p className="empty-hint">
                A free OpenAlex API key makes search more dependable. Add OPENALEX_API_KEY on the server if you
                run your own copy.
              </p>
            </div>
          )}

          {!loading && !error && results.length === 0 && (
            <div className="empty-state glass">
              <span className="empty-icon">
                <SearchX size={22} />
              </span>
              <h3>No papers match this search.</h3>
              <p>
                {notice
                  ? notice
                  : filters.scope === "doi"
                    ? "Check the DOI, or switch the field to All fields."
                    : "Try fewer words, a wider year range, or a lower citation threshold."}
              </p>
              <div className="empty-actions">
                {hasActiveFilters && (
                  <button type="button" className="btn btn-primary" onClick={resetAllFilters}>
                    <RotateCcw size={15} /> Reset filters
                  </button>
                )}
                {filters.scope !== "all" && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => submitSearch(query, { scope: "all" })}
                  >
                    <Search size={15} /> Search all fields
                  </button>
                )}
              </div>
            </div>
          )}

          {hasResults && (
            <>
              <div className="paper-list">
                {results.map((paper, index) => (
                  <PaperCard
                    key={paper.id}
                    paper={paper}
                    index={index}
                    active={focusPaper?.id === paper.id}
                    saved={savedSet.has(paper.id)}
                    onOpen={onOpenPaper}
                    onToggleSave={toggleSave}
                  />
                ))}
              </div>

              {showLoadMoreError && error && (
                <div className="search-banner search-banner-error" role="alert">
                  <AlertTriangle size={15} />
                  <span>{error.message}</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
                    <RefreshCw size={13} /> Try again
                  </button>
                </div>
              )}

              {hasMore ? (
                <div className="load-more-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg load-more"
                    onClick={loadMore}
                    disabled={loadingMore || loading}
                  >
                    {loadingMore ? (
                      <>
                        <LoaderCircle size={16} className="spin" /> Finding more papers…
                      </>
                    ) : (
                      <>
                        Load more papers <ArrowRight size={16} />
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <p className="list-end">
                  End of results · {formatNumber(results.length)} of {formatNumber(total)} shown
                </p>
              )}
            </>
          )}
        </section>

        <aside className="discover-side" aria-label="Citation map for the selected paper">
          <GraphPanel
            data={graph.data}
            loading={graph.loading}
            error={graph.error}
            stale={graph.stale}
            focusTitle={focusPaper?.title}
            onRetry={graph.retry}
            onNodeClick={onNodeClick}
            onExpand={onExpandGraph}
            className="discover-graph"
          />
          <div className="graph-tip glass">
            <span className="graph-tip-mark" aria-hidden="true">
              <Sparkles size={15} />
            </span>
            <p>
              <strong>Click any paper</strong> to open its reading view. The map rebuilds around it, showing the
              works it built on and the works that followed.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
