"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  Layers,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { cn, formatNumber, truncate } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { Paper } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import MathText from "./MathText";

interface FlashcardsProps {
  currentPaper: Paper | null;
  deckFilter: string;
  onDeckFilterChange: (paperId: string) => void;
  onGoFeynman: () => void;
}

type Rating = 1 | 2 | 3;

export default function Flashcards({
  currentPaper,
  deckFilter,
  onDeckFilterChange,
  onGoFeynman,
}: FlashcardsProps) {
  const workspace = useWorkspace();
  const { flashcards, papers, rateFlashcard, deleteFlashcard } = workspace;

  const titleFor = (paperId: string) =>
    papers[paperId]?.title ?? (currentPaper?.id === paperId ? currentPaper.title : "Paper");

  const cardPaperIds = Array.from(new Set(flashcards.map((card) => card.paperId)));
  const effectiveFilter =
    deckFilter !== "all" && !cardPaperIds.includes(deckFilter) ? "all" : deckFilter;
  const cards = effectiveFilter === "all" ? flashcards : flashcards.filter((c) => c.paperId === effectiveFilter);

  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [session, setSession] = useState({ again: 0, good: 0, easy: 0 });

  useEffect(() => {
    setIndex(0);
    setFlipped(false);
  }, [effectiveFilter]);

  useEffect(() => {
    if (!cards.length) {
      if (index !== 0) setIndex(0);
      if (flipped) setFlipped(false);
    } else if (index >= cards.length) {
      setIndex(0);
      setFlipped(false);
    }
  }, [cards.length, index, flipped]);

  const card = cards.length ? cards[Math.min(index, cards.length - 1)] : null;
  const now = Date.now();
  const dueNow = cards.filter((c) => c.dueAt <= now).length;

  const move = (delta: number) => {
    if (!cards.length) return;
    setIndex((current) => (current + delta + cards.length) % cards.length);
    setFlipped(false);
  };

  const applyRating = (rating: Rating) => {
    if (!card || !flipped) return;
    rateFlashcard(card.id, rating);
    setSession((prev) => ({
      again: prev.again + (rating === 1 ? 1 : 0),
      good: prev.good + (rating === 2 ? 1 : 0),
      easy: prev.easy + (rating === 3 ? 1 : 0),
    }));
    setFlipped(false);
    if (cards.length > 1) {
      setIndex((current) => (current + 1) % cards.length);
    }
  };

  /* Keyboard navigation: Space flips, arrows move, 1/2/3 rate a revealed card. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector(".modal-backdrop") || document.querySelector(".drawer-root.is-open")) return;
      const target = event.target as HTMLElement | null;
      const interactive = Boolean(
        target?.closest("input, textarea, select, button, a, [contenteditable='true']"),
      );
      const typing = Boolean(target?.closest("input, textarea, select, [contenteditable='true']"));
      const key = event.key;
      if (typing) return;
      if (key === " " || key === "Enter") {
        if (interactive) return;
        event.preventDefault();
        setFlipped((value) => !value);
        return;
      }
      if (key === "ArrowRight") {
        event.preventDefault();
        move(1);
        return;
      }
      if (key === "ArrowLeft") {
        event.preventDefault();
        move(-1);
        return;
      }
      if ((key === "1" || key === "2" || key === "3") && flipped) {
        event.preventDefault();
        applyRating(Number(key) as Rating);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // Handlers read the current deck, index and flip state for this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, index, flipped]);

  if (!flashcards.length) {
    return (
      <div className="flash-empty glass">
        <span className="empty-icon empty-icon-glow">
          <Layers size={24} />
        </span>
        <h2>Your deck is waiting for its first cards.</h2>
        <p>
          Go to Feynman Recall, explain a paper in your own words, and the tutor will turn the gaps into
          interactive flip cards for you.
        </p>
        <button type="button" className="btn btn-primary btn-lg" onClick={onGoFeynman}>
          <BookOpen size={16} /> Go to Feynman Recall <ArrowRight size={16} />
        </button>
      </div>
    );
  }

  return (
    <div className="flash-wrap">
      <div className="flash-top glass">
        <div className="flash-top-left">
          <span className="eyebrow">Your deck</span>
          <label className="flash-filter">
            <span className="sr-only">Filter cards by paper</span>
            <select
              value={effectiveFilter}
              onChange={(event) => onDeckFilterChange(event.target.value)}
              aria-label="Filter cards by paper"
            >
              <option value="all">All papers ({flashcards.length})</option>
              {cardPaperIds.map((paperId) => (
                <option key={paperId} value={paperId}>
                  {truncate(titleFor(paperId), 64)} ({flashcards.filter((c) => c.paperId === paperId).length})
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flash-stats">
          <div>
            <strong>{formatNumber(cards.length)}</strong>
            <span>In deck</span>
          </div>
          <div>
            <strong>{formatNumber(dueNow)}</strong>
            <span>Due now</span>
          </div>
          <div>
            <strong>{formatNumber(cards.filter((c) => c.rating >= 2).length)}</strong>
            <span>Familiar</span>
          </div>
        </div>
      </div>

      {session.again + session.good + session.easy > 0 && (
        <div className="session-row" aria-live="polite">
          <span className="eyebrow">This round</span>
          <span className="session-chip session-again">Again {session.again}</span>
          <span className="session-chip session-good">Good {session.good}</span>
          <span className="session-chip session-easy">Easy {session.easy}</span>
        </div>
      )}

      {!card ? (
        <div className="flash-empty glass">
          <span className="empty-icon">
            <Layers size={22} />
          </span>
          <h2>No cards for this paper yet.</h2>
          <p>Choose another paper above, or explain this one in Feynman Recall to make its first cards.</p>
          <button type="button" className="btn btn-secondary" onClick={() => onDeckFilterChange("all")}>
            Show all papers
          </button>
        </div>
      ) : (
        <div className="flash-stage">
          <div className="flash-meta-row">
            <span className="eyebrow">
              Card {index + 1} of {cards.length}
            </span>
            <span className="flash-paper" title={titleFor(card.paperId)}>
              {truncate(titleFor(card.paperId), 70)}
            </span>
          </div>

          <div
            className={cn("flashcard", flipped && "is-flipped")}
            onClick={() => setFlipped((value) => !value)}
          >
            <div className="flashcard-inner">
              <div className="flash-face flash-front">
                <div className="flash-face-top">
                  <span className="flash-label">Question</span>
                  <span className="flash-state">Tap or press Space to reveal</span>
                </div>
                <div className="flash-content">
                  <MathText text={card.front} markdown className="flash-text" />
                </div>
                <div className="flash-face-foot">
                  <span>Recall the answer before you flip.</span>
                  {card.reviews > 0 ? (
                    <span>
                      Seen {card.reviews} time{card.reviews === 1 ? "" : "s"}
                    </span>
                  ) : (
                    <span>New card</span>
                  )}
                </div>
              </div>

              <div className="flash-face flash-back">
                <div className="flash-face-top">
                  <span className="flash-label">Answer</span>
                  <span className="flash-state">How close was your recall?</span>
                </div>
                <div className="flash-content">
                  <MathText text={card.back} markdown className="flash-text" />
                </div>
                <div className="flash-face-foot">
                  <span>Rate your recall below to schedule the next review.</span>
                  <button
                    type="button"
                    className="flash-delete"
                    aria-label="Delete this flashcard"
                    title="Delete this card"
                    onClick={(event) => {
                      event.stopPropagation();
                      deleteFlashcard(card.id);
                      toast("Flashcard deleted.", "info");
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flash-controls">
            <button type="button" className="btn btn-ghost" onClick={() => move(-1)} aria-label="Previous card">
              <ArrowLeft size={15} /> Previous
            </button>
            <button
              type="button"
              className="btn btn-secondary flash-flip-btn"
              onClick={() => setFlipped((value) => !value)}
            >
              {flipped ? <RotateCcw size={15} /> : <Eye size={15} />}
              {flipped ? "Show question" : "Show answer"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => move(1)} aria-label="Next card">
              Next <ArrowRight size={15} />
            </button>
          </div>

          <div className="rating-row" aria-label="Rate your recall">
            <button
              type="button"
              className="rate-btn rate-again"
              disabled={!flipped}
              onClick={(event) => {
                applyRating(1);
                event.currentTarget.blur();
              }}
            >
              <span className="rate-key">1</span>
              <strong>Again</strong>
              <small>Review in 10 min</small>
            </button>
            <button
              type="button"
              className="rate-btn rate-good"
              disabled={!flipped}
              onClick={(event) => {
                applyRating(2);
                event.currentTarget.blur();
              }}
            >
              <span className="rate-key">2</span>
              <strong>
                Good <Check size={14} />
              </strong>
              <small>Review in 1 day</small>
            </button>
            <button
              type="button"
              className="rate-btn rate-easy"
              disabled={!flipped}
              onClick={(event) => {
                applyRating(3);
                event.currentTarget.blur();
              }}
            >
              <span className="rate-key">3</span>
              <strong>Easy</strong>
              <small>Review in 4 days</small>
            </button>
          </div>

          <p className="flash-keys">
            <kbd>Space</kbd> flip <span>·</span> <kbd>←</kbd> <kbd>→</kbd> move <span>·</span>{" "}
            <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> rate after revealing
          </p>
        </div>
      )}
    </div>
  );
}
