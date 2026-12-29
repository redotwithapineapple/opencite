"use client";

import { useState } from "react";
import {
  Check,
  FlaskConical,
  Lightbulb,
  LoaderCircle,
  Plus,
  Sigma,
  Sparkles,
  TableProperties,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  AiRequestError,
  effectiveAiProvider,
  missingAccessMessage,
  requestAiText,
} from "@/lib/ai-client";
import {
  normalizeMatrixAnalysis,
  parseJsonLoose,
  type PromptPaper,
} from "@/lib/ai-prompts";
import { pushClientError } from "@/lib/client-log";
import { authorLine, cn, formatNumber, truncate } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { MatrixAnalysis, Paper } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import AiErrorNotice from "./AiErrorNotice";
import MathText from "./MathText";

interface MatrixViewProps {
  publikConnected: boolean;
  onOpenSettings: () => void;
  onGoDiscover: () => void;
}

type MatrixKey = keyof Pick<MatrixAnalysis, "methodology" | "keyFinding" | "mathFramework" | "limitations">;

const COLUMNS: { key: MatrixKey; label: string; icon: typeof FlaskConical }[] = [
  { key: "methodology", label: "Methodology", icon: FlaskConical },
  { key: "keyFinding", label: "Key finding", icon: Lightbulb },
  { key: "mathFramework", label: "Math framework", icon: Sigma },
  { key: "limitations", label: "Limitations", icon: TriangleAlert },
];

export default function MatrixView({
  publikConnected,
  onOpenSettings,
  onGoDiscover,
}: MatrixViewProps) {
  const workspace = useWorkspace();
  const { papers, collections, matrix, matrixIds, toggleMatrix, saveMatrix, aiConfig, updateAiConfig } =
    workspace;

  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const [error, setError] = useState<AiRequestError | null>(null);
  const [failedPaperId, setFailedPaperId] = useState<string | null>(null);

  const effective = effectiveAiProvider(aiConfig, publikConnected);
  const canUseAi = effective !== "none";

  const candidateIds: string[] = [];
  for (const collection of collections) {
    for (const id of collection.paperIds) {
      if (papers[id] && !candidateIds.includes(id)) candidateIds.push(id);
    }
  }
  for (const id of matrixIds) {
    if (papers[id] && !candidateIds.includes(id)) candidateIds.push(id);
  }
  const candidates = candidateIds.map((id) => papers[id]).filter(Boolean);
  const selected = matrixIds.map((id) => papers[id]).filter((p): p is Paper => Boolean(p));
  const missing = selected.filter((paper) => !matrix[paper.id]);
  const analyzedCount = selected.length - missing.length;

  const analyzePaper = async (paper: Paper): Promise<boolean> => {
    setError(null);
    setFailedPaperId(null);

    if (effective === "none") {
      setError(
        new AiRequestError(
          missingAccessMessage(aiConfig, publikConnected),
          428,
          "ai_not_configured",
        ),
      );
      setFailedPaperId(paper.id);
      return false;
    }

    setAnalyzingId(paper.id);
    try {
      const result = await requestAiText(
        { task: "matrix", paper: paper as unknown as PromptPaper },
        { config: aiConfig, publikConnected },
      );
      const parsed = normalizeMatrixAnalysis(parseJsonLoose<unknown>(result.text));
      if (!parsed) {
        throw new AiRequestError(
          "The analysis came back in an unexpected shape. Try again.",
          502,
          "bad_format",
        );
      }
      saveMatrix(paper.id, parsed);
      return true;
    } catch (e) {
      const err =
        e instanceof AiRequestError
          ? e
          : new AiRequestError(
              e instanceof Error ? e.message : "This paper could not be analyzed. Try again.",
              0,
              "unknown",
            );
      pushClientError(err.message);
      setError(err);
      setFailedPaperId(paper.id);
      return false;
    } finally {
      setAnalyzingId(null);
    }
  };

  const analyzeMissing = async () => {
    if (bulk || analyzingId) return;
    setBulk(true);
    setError(null);
    const queue = matrixIds
      .map((id) => papers[id])
      .filter((paper): paper is Paper => Boolean(paper && !matrix[paper.id]));
    for (const paper of queue) {
      const ok = await analyzePaper(paper);
      if (!ok) break;
    }
    setBulk(false);
  };

  const toggle = (paperId: string) => {
    if (!toggleMatrix(paperId)) {
      toast("Compare up to 5 papers at once. Remove one first.", "info");
    }
  };

  const retry = () => {
    const paper = failedPaperId ? papers[failedPaperId] : null;
    if (paper) void analyzePaper(paper);
    else void analyzeMissing();
  };

  const useOwnKey = () => {
    updateAiConfig({ mode: "own" });
    onOpenSettings();
  };

  if (!candidates.length) {
    return (
      <div className="matrix-empty glass">
        <span className="empty-icon empty-icon-glow">
          <TableProperties size={24} />
        </span>
        <h2>Nothing to compare yet.</h2>
        <p>
          Save two or three papers to your library, then come back here. OpenCite lines them up side by side and
          pulls out the method, the main finding, the math and the limits.
        </p>
        <button type="button" className="btn btn-primary btn-lg" onClick={onGoDiscover}>
          <Sparkles size={16} /> Find papers to compare
        </button>
      </div>
    );
  }

  return (
    <div className="matrix-wrap">
      <section className="matrix-picker glass" aria-label="Choose papers to compare">
        <div className="matrix-picker-head">
          <div>
            <span className="eyebrow">Comparison matrix</span>
            <h2>Choose up to five papers.</h2>
          </div>
          <span className="matrix-count">{matrixIds.length} / 5 selected</span>
        </div>
        <div className="matrix-chips">
          {candidates.map((paper) => {
            const isSelected = matrixIds.includes(paper.id);
            const full = matrixIds.length >= 5 && !isSelected;
            return (
              <button
                key={paper.id}
                type="button"
                className={cn("matrix-chip", isSelected && "is-selected")}
                aria-pressed={isSelected}
                disabled={full}
                title={full ? "Remove a paper before adding another." : paper.title}
                onClick={() => toggle(paper.id)}
              >
                <span className="matrix-chip-check" aria-hidden="true">
                  {isSelected ? <Check size={12} /> : <Plus size={12} />}
                </span>
                <span>{truncate(paper.title, 58)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {selected.length === 0 ? (
        <div className="matrix-empty matrix-empty-sm glass">
          <span className="empty-icon">
            <TableProperties size={22} />
          </span>
          <h3>Pick a few papers above to build the table.</h3>
          <p>Each column is filled by the research copilot from the paper&apos;s real OpenAlex record.</p>
        </div>
      ) : (
        <>
          <div className="matrix-bar glass">
            <div className="matrix-bar-copy">
              <span>
                <strong>{formatNumber(selected.length)}</strong> paper{selected.length === 1 ? "" : "s"} ·{" "}
                <strong>{formatNumber(analyzedCount)}</strong> analyzed
              </span>
              <small>Built from OpenAlex titles and abstracts. Check the full text before you cite a cell.</small>
            </div>
            <div className="matrix-bar-actions">
              {missing.length > 0 && !canUseAi ? (
                <button type="button" className="btn btn-secondary" onClick={onOpenSettings}>
                  <Sparkles size={15} /> Set up AI
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void analyzeMissing()}
                  disabled={!canUseAi || bulk || Boolean(analyzingId) || missing.length === 0}
                >
                  {bulk || analyzingId ? (
                    <>
                      <LoaderCircle size={16} className="spin" /> Analyzing
                      {analyzingId && papers[analyzingId] ? ` “${truncate(papers[analyzingId].title, 26)}”` : "…"}
                    </>
                  ) : missing.length === 0 ? (
                    <>
                      <Check size={16} /> All analyzed
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} /> Analyze {missing.length} paper{missing.length === 1 ? "" : "s"}
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {!canUseAi && missing.length > 0 && (
            <div className="ai-connect">
              <p>
                AI analysis fills the Methodology, Key finding, Math framework and Limitations columns. Add your
                own key, or connect Publik, to build the matrix.
              </p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSettings}>
                <Sparkles size={14} /> Set up AI
              </button>
            </div>
          )}

          {error && (
            <AiErrorNotice
              error={error}
              onRetry={error.code === "ai_not_configured" ? undefined : retry}
              onOpenSettings={onOpenSettings}
              onUseOwnKey={useOwnKey}
            />
          )}

          <div className="matrix-scroll glass">
            <table className="matrix-table">
              <thead>
                <tr>
                  <th scope="col" className="matrix-th-paper">
                    Paper
                  </th>
                  {COLUMNS.map((column) => {
                    const Icon = column.icon;
                    return (
                      <th key={column.key} scope="col">
                        <span className="matrix-col-head">
                          <Icon size={14} /> {column.label}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {selected.map((paper, index) => {
                  const analysis = matrix[paper.id];
                  const isAnalyzing = analyzingId === paper.id;
                  return (
                    <tr key={paper.id}>
                      <th scope="row" className="matrix-paper-cell">
                        <div className="matrix-paper-top">
                          <span className="matrix-index">{String(index + 1).padStart(2, "0")}</span>
                          <button
                            type="button"
                            className="matrix-remove"
                            onClick={() => toggle(paper.id)}
                            aria-label={`Remove ${paper.title} from the comparison`}
                            title="Remove from comparison"
                          >
                            <X size={14} />
                          </button>
                        </div>
                        <strong className="matrix-paper-title">{paper.title}</strong>
                        <span className="matrix-paper-meta">
                          {authorLine(paper.authors, paper.authorCount, 2)} · {paper.year ?? "n.d."}
                        </span>
                        {paper.venue && <span className="matrix-paper-venue">{paper.venue}</span>}
                      </th>

                      {COLUMNS.map((column) => {
                        const value = analysis?.[column.key];
                        return (
                          <td key={column.key}>
                            {isAnalyzing ? (
                              <div className="matrix-cell-skeleton" aria-label="Analyzing">
                                <div className="sk sk-line" />
                                <div className="sk sk-line" />
                                <div className="sk sk-line sk-meta" />
                              </div>
                            ) : value ? (
                              <MathText text={value} markdown className="matrix-cell-text" />
                            ) : (
                              <span className="matrix-not-yet">Not analyzed yet.</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
