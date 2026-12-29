"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, KeyRound, RefreshCw, TriangleAlert } from "lucide-react";
import { AiRequestError, openPublikPlan } from "@/lib/ai-client";
import { pushClientError } from "@/lib/client-log";
import { cn } from "@/lib/format";

interface AiErrorNoticeProps {
  error: Error | AiRequestError | null;
  onRetry?: () => void;
  onOpenSettings?: () => void;
  onUseOwnKey?: () => void;
  className?: string;
}

export default function AiErrorNotice({
  error,
  onRetry,
  onOpenSettings,
  onUseOwnKey,
  className,
}: AiErrorNoticeProps) {
  const [planBusy, setPlanBusy] = useState(false);
  const [planNote, setPlanNote] = useState<string | null>(null);

  useEffect(() => {
    if (error) pushClientError(error.message);
  }, [error]);

  if (!error) return null;

  const aiError = error instanceof AiRequestError ? error : null;
  const needPlan = Boolean(aiError?.needPlan);
  const noAccess = aiError?.code === "ai_not_configured";
  const badKey = aiError?.code === "own_key_rejected";
  const useOwnLabel = "Use my own key";

  const handlePlan = async () => {
    setPlanBusy(true);
    setPlanNote(null);
    try {
      await openPublikPlan();
      setPlanNote("Plan window closed. If you chose a plan, try the action again.");
    } catch (e) {
      setPlanNote(e instanceof Error ? e.message : "No plan window is available right now.");
    } finally {
      setPlanBusy(false);
    }
  };

  return (
    <div className={cn("ai-notice", className)} role="alert">
      <span className="ai-notice-icon" aria-hidden="true">
        <TriangleAlert size={17} />
      </span>
      <div className="ai-notice-body">
        <p className="ai-notice-message">{error.message}</p>
        {needPlan && aiError?.why && <p className="ai-notice-sub">{aiError.why}</p>}
        {needPlan && aiError?.features && aiError.features.length > 0 && (
          <ul className="ai-notice-features">
            {aiError.features.map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        )}
        <div className="ai-notice-actions">
          {needPlan && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handlePlan} disabled={planBusy}>
              {planBusy ? "Opening…" : "Get a plan"} {!planBusy && <ArrowUpRight size={14} />}
            </button>
          )}
          {needPlan && (onUseOwnKey || onOpenSettings) && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onUseOwnKey ?? onOpenSettings}
            >
              <KeyRound size={14} /> {useOwnLabel}
            </button>
          )}
          {!needPlan && (onOpenSettings && (noAccess || badKey)) && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
              <KeyRound size={14} /> AI settings
            </button>
          )}
          {!needPlan && onRetry && !noAccess && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
              <RefreshCw size={14} /> Try again
            </button>
          )}
          {!needPlan && onOpenSettings && !noAccess && !badKey && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenSettings}>
              AI settings
            </button>
          )}
        </div>
        {planNote && <p className="ai-notice-note">{planNote}</p>}
      </div>
    </div>
  );
}
