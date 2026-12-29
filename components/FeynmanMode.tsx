"use client";

import { useEffect, useState, type CSSProperties } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  Layers,
  Lightbulb,
  LoaderCircle,
  Sparkles,
} from "lucide-react";
import {
  AiRequestError,
  effectiveAiProvider,
  requestAiText,
} from "@/lib/ai-client";
import {
  normalizeFeynmanFeedback,
  parseJsonLoose,
} from "@/lib/ai-prompts";
import { pushClientError } from "@/lib/client-log";
import { authorLine, cn, formatNumber, relativeDate, truncate } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { FeynmanFeedback, Paper } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import AiErrorNotice from "./AiErrorNotice";
import MathText from "./MathText";

interface FeynmanModeProps {
  currentPaper: Paper | null;
  publikConnected: boolean;
  onOpenSettings: () => void;
  onReviewCards: (paperId: string) => void;
}

function scoreLabel(score: number): string {
  if (score >= 85) return "That is a strong grasp.";
  if (score >= 70) return "Good understanding — a few gaps.";
  if (score >= 50) return "The shape is there. Let's tighten it.";
  return "Worth another pass. Start with the core idea.";
}

export default function FeynmanMode({
  currentPaper,
  publikConnected,
  onOpenSettings,
  onReviewCards,
}: FeynmanModeProps) {
  const workspace = useWorkspace();
  const { papers, feynman, aiConfig, addFlashcards, saveFeynman, updateAiConfig } = workspace;

  const candidates: Paper[] = [];
  if (currentPaper) candidates.push(currentPaper);
  for (const paper of Object.values(papers)) {
    if (!candidates.some((p) => p.id === paper.id)) candidates.push(paper);
  }

  const [selectedId, setSelectedId] = useState(currentPaper?.id ?? candidates[0]?.id ?? "");
  const selected = candidates.find((p) => p.id === selectedId) ?? candidates[0] ?? null;

  const [explanation, setExplanation] = useState("");
  const [feedback, setFeedback] = useState<FeynmanFeedback | null>(null);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AiRequestError | null>(null);

  const effective = effectiveAiProvider(aiConfig, publikConnected);
  const canUseAi = effective !== "none";
  const attempts = selected ? feynman.filter((entry) => entry.paperId === selected.id) : [];

  useEffect(() => {
    const latest = selected ? feynman.find((entry) => entry.paperId === selected.id) : null;
    setActiveEntryId(latest?.id ?? null);
    setFeedback(latest?.feedback ?? null);
    setExplanation("");
    setError(null);
    // Reset when the learner picks a different paper.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const words = explanation.trim() ? explanation.trim().split(/\s+/).filter(Boolean).length : 0;
  const canSubmit = Boolean(selected) && explanation.trim().length >= 40 && !loading;

  const submit = async () => {
    if (!selected || !canSubmit) return;
    setError(null);

    if (effective === "none") {
      setError(
        new AiRequestError(
          "Add your own API key in AI settings to get feedback on your explanation.",
          428,
          "ai_not_configured",
        ),
      );
      return;
    }

    const text = explanation.trim();
    setLoading(true);
    try {
      const result = await requestAiText(
        { task: "feynman", paper: selected, explanation: text },
        { config: aiConfig, publikConnected },
      );
      const parsed = parseJsonLoose<unknown>(result.text);
      const fb = normalizeFeynmanFeedback(parsed);
      if (!fb) {
        throw new AiRequestError(
          "The tutor sent feedback in an unexpected format. Try again.",
          502,
          "bad_format",
        );
      }
      const entryId = saveFeynman(selected.id, text, fb);
      setActiveEntryId(entryId);
      setFeedback(fb);
      const added = fb.flashcards.length ? addFlashcards(selected.id, fb.flashcards) : 0;
      if (added > 0) {
        toast(`${added} flashcard${added === 1 ? "" : "s"} added to your deck.`, "success");
      } else if (fb.flashcards.length) {
        toast("Those flashcards are already in your deck.", "info");
      }
    } catch (e) {
      const err =
        e instanceof AiRequestError
          ? e
          : new AiRequestError(
              e instanceof Error ? e.message : "The tutor could not answer. Try again.",
              0,
              "unknown",
            );
      pushClientError(err.message);
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  const useOwnKey = () => {
    updateAiConfig({ mode: "own" });
    onOpenSettings();
  };

  return (
    <div className="feynman-grid">
      <section className="feynman-write glass">
        <div className="feynman-intro">
          <span className="eyebrow">
            <Brain size={12} /> Feynman recall
          </span>
          <h2>Explain it like you are teaching it.</h2>
          <p>
            Write the paper&apos;s idea in your own plain words. The copilot checks what landed, points to what is
            missing, and turns the gaps into flashcards.
          </p>
        </div>

        {candidates.length === 0 ? (
          <div className="empty-inline">
            <span className="empty-icon">
              <BookOpen size={20} />
            </span>
            <h3>No paper to explain yet</h3>
            <p>Open a paper in Discover, or save one to your library. It will show up here.</p>
          </div>
        ) : (
          <>
            <label className="field">
              <span>Paper</span>
              <select
                value={selected?.id ?? ""}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {candidates.map((paper) => (
                  <option key={paper.id} value={paper.id}>
                    {paper.year ? `${paper.year} · ` : ""}
                    {truncate(paper.title, 86)}
                  </option>
                ))}
              </select>
            </label>

            {selected && (
              <div className="feynman-paper">
                <span className="feynman-paper-meta">
                  {authorLine(selected.authors, selected.authorCount, 2)} · {selected.year ?? "n.d."} ·{" "}
                  {formatNumber(selected.citations)} citations
                </span>
                <strong>{selected.title}</strong>
              </div>
            )}

            <label className="field">
              <span>
                Your explanation <em>{words} words</em>
              </span>
              <textarea
                className="feynman-textarea"
                rows={11}
                value={explanation}
                onChange={(event) => setExplanation(event.target.value)}
                placeholder="Start with the problem the paper is trying to solve. Then explain the main idea in your own words. Where does the math come in? What did the authors have to assume?"
                spellCheck
              />
            </label>

            <div className="feynman-actions">
              <small>
                {explanation.trim().length < 40
                  ? "Write at least 40 characters. Plain words beat jargon."
                  : "Aim for the core idea, not a summary of every sentence."}
              </small>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void submit()}
                disabled={!canSubmit}
              >
                {loading ? (
                  <>
                    <LoaderCircle size={16} className="spin" /> Reading closely…
                  </>
                ) : (
                  <>
                    Grade my explanation <ArrowRight size={16} />
                  </>
                )}
              </button>
            </div>

            {!canUseAi && (
              <div className="ai-connect">
                <p>
                  The tutor needs an AI connection. Add your own OpenAI, OpenRouter or DeepSeek key to get feedback
                  and auto-made flashcards.
                </p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSettings}>
                  <Sparkles size={14} /> Set up AI
                </button>
              </div>
            )}

            {error && (
              <AiErrorNotice
                error={error}
                onRetry={canSubmit ? () => void submit() : undefined}
                onOpenSettings={onOpenSettings}
                onUseOwnKey={useOwnKey}
              />
            )}

            {attempts.length > 0 && (
              <div className="attempt-list">
                <span className="eyebrow">Recent attempts</span>
                <div className="attempt-rows">
                  {attempts.slice(0, 4).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={cn("attempt-row", activeEntryId === entry.id && "is-active")}
                      onClick={() => {
                        setActiveEntryId(entry.id);
                        setFeedback(entry.feedback);
                        setExplanation(entry.explanation);
                        setError(null);
                      }}
                    >
                      <span className="attempt-score">{entry.feedback.score}</span>
                      <span className="attempt-copy">
                        <strong>{truncate(entry.explanation, 70)}</strong>
                        <small>{relativeDate(entry.createdAt)}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="feynman-feedback glass" aria-live="polite">
        {loading ? (
          <div className="feedback-loading" role="status">
            <span className="typing-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <h2>Reading your explanation like a patient tutor…</h2>
            <p>Checking the core idea, the assumptions and the places where plain words hide a gap.</p>
            <div className="feedback-skeleton">
              <div className="sk sk-circle" />
              <div className="feedback-skeleton-lines">
                <div className="sk sk-line sk-title" />
                <div className="sk sk-line sk-meta" />
                <div className="sk sk-line" />
              </div>
            </div>
            <div className="sk sk-line" />
            <div className="sk sk-line sk-meta" />
          </div>
        ) : feedback ? (
          <div className="feedback-result">
            <div className="feedback-top">
              <div
                className="score-ring"
                style={{ "--score": `${Math.max(0, Math.min(100, feedback.score)) * 3.6}deg` } as CSSProperties}
                role="img"
                aria-label={`Understanding score ${feedback.score} out of 100`}
              >
                <div>
                  <strong>{feedback.score}</strong>
                  <span>/ 100</span>
                </div>
              </div>
              <div className="feedback-top-copy">
                <span className="eyebrow">Tutor&apos;s note</span>
                <h2>{scoreLabel(feedback.score)}</h2>
                <p>{feedback.verdict}</p>
              </div>
            </div>

            <div className="feedback-columns">
              <div className="feedback-block feedback-good">
                <h3>
                  <CheckCircle2 size={16} /> What landed
                </h3>
                {feedback.strengths.length ? (
                  <ul>
                    {feedback.strengths.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted-copy">Nothing specific yet. Name the key idea and one reason it works.</p>
                )}
              </div>
              <div className="feedback-block feedback-gap">
                <h3>
                  <AlertCircle size={16} /> Where it slips
                </h3>
                {feedback.gaps.length ? (
                  <ul>
                    {feedback.gaps.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted-copy">No clear gaps in this pass. Try explaining it again with a concrete example.</p>
                )}
              </div>
            </div>

            {feedback.missingAssumptions.length > 0 && (
              <div className="feedback-block feedback-assume">
                <h3>
                  <Lightbulb size={16} /> Hidden assumptions
                </h3>
                <ul>
                  {feedback.missingAssumptions.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {feedback.modelExplanation && (
              <div className="feedback-block feedback-model">
                <h3>
                  <BookOpen size={16} /> A cleaner explanation
                </h3>
                <MathText text={feedback.modelExplanation} markdown className="ai-markdown" />
              </div>
            )}

            {feedback.flashcards.length > 0 && selected && (
              <div className="feedback-cards">
                <div>
                  <h3>
                    <Layers size={16} /> {feedback.flashcards.length} flashcard
                    {feedback.flashcards.length === 1 ? "" : "s"} made from this attempt
                  </h3>
                  <p>They are in your deck, aimed at the gaps above.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onReviewCards(selected.id)}
                >
                  Review cards <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="feedback-empty">
            <span className="empty-icon empty-icon-glow">
              <Sparkles size={22} />
            </span>
            <h2>Your feedback will land here.</h2>
            <p>
              Pick a paper, write what you think it says, and press <strong>Grade my explanation</strong>. You
              will get a score, the gaps to revisit, and cards for your next review.
            </p>
            <ol className="feedback-steps">
              <li><span>1</span> Explain the idea without looking at the abstract.</li>
              <li><span>2</span> Compare your version with the tutor&apos;s note.</li>
              <li><span>3</span> Review the cards it made until they feel easy.</li>
            </ol>
          </div>
        )}
      </section>
    </div>
  );
}
