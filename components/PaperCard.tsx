"use client";

import { Bookmark, BookmarkCheck, FileText, Quote } from "lucide-react";
import { authorLine, cn, formatNumber, truncate } from "@/lib/format";
import type { Paper } from "@/lib/types";

interface PaperCardProps {
  paper: Paper;
  index: number;
  active: boolean;
  saved: boolean;
  onOpen: (paper: Paper) => void;
  onToggleSave: (paper: Paper) => void;
}

export default function PaperCard({
  paper,
  index,
  active,
  saved,
  onOpen,
  onToggleSave,
}: PaperCardProps) {
  const snippet = paper.abstract
    ? truncate(paper.abstract, 290)
    : "OpenAlex has no abstract for this record. The title, authors and citation links are still real.";

  return (
    <article
      className={cn("paper-card", active && "is-active")}
      role="button"
      tabIndex={0}
      aria-label={`Open details for ${paper.title}`}
      onClick={() => onOpen(paper)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(paper);
        }
      }}
      style={{ "--i": index } as React.CSSProperties}
    >
      <div className="paper-card-top">
        <span className="paper-rank">{String(index + 1).padStart(2, "0")}</span>
        <div className="paper-badges">
          {paper.isRetracted && <span className="pill pill-danger">Retracted</span>}
          {paper.pdfUrl ? (
            <span className="pill pill-oa">
              <FileText size={11} /> Open access PDF
            </span>
          ) : paper.isOa ? (
            <span className="pill pill-soft">Open access</span>
          ) : null}
          {active && <span className="pill pill-focus">On the map</span>}
        </div>
        <button
          type="button"
          className={cn("card-save", saved && "is-saved")}
          aria-label={saved ? `Remove ${paper.title} from reading list` : `Save ${paper.title} to reading list`}
          title={saved ? "Saved in Reading list" : "Save to Reading list"}
          onClick={(event) => {
            event.stopPropagation();
            onToggleSave(paper);
          }}
        >
          {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
        </button>
      </div>

      <h3 className="paper-title">{paper.title}</h3>
      <p className="paper-authors">
        {authorLine(paper.authors, paper.authorCount, 3)}
        {paper.year ? <span> · {paper.year}</span> : null}
      </p>
      {paper.venue && <p className="paper-venue">{paper.venue}</p>}
      <p className="paper-snippet">{snippet}</p>

      <footer className="paper-card-foot">
        <span className="paper-cites" title={`${formatNumber(paper.citations)} citations in OpenAlex`}>
          <Quote size={13} /> {formatNumber(paper.citations)} citation{paper.citations === 1 ? "" : "s"}
        </span>
        <span className="paper-fields">
          {paper.fields.slice(0, 2).map((field) => (
            <span key={field} className="paper-field">
              {field}
            </span>
          ))}
        </span>
      </footer>
    </article>
  );
}
