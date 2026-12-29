"use client";

import { useEffect, useState } from "react";
import { Check, Eye, EyeOff, KeyRound, ShieldCheck, Sparkles, X } from "lucide-react";
import {
  AI_MODEL_DEFAULTS,
  AI_PROVIDER_LABELS,
  type OwnAiProvider,
} from "@/lib/ai-client";
import { cn } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { AiConfig } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

interface AiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  publikConnected: boolean;
  publikHandle?: string | null;
}

export default function AiSettingsModal({
  open,
  onClose,
  publikConnected,
  publikHandle,
}: AiSettingsModalProps) {
  const { aiConfig, updateAiConfig } = useWorkspace();
  const [mode, setMode] = useState<AiConfig["mode"]>("publik");
  const [provider, setProvider] = useState<OwnAiProvider>("openai");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(AI_MODEL_DEFAULTS.openai);
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(aiConfig.mode === "own" || !publikConnected ? "own" : "publik");
    setProvider(aiConfig.provider);
    setApiKey(aiConfig.apiKey);
    setModel(aiConfig.model || AI_MODEL_DEFAULTS[aiConfig.provider]);
    setError(null);
    setShowKey(false);
    // Sync the form when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const changeProvider = (next: OwnAiProvider) => {
    const defaults = Object.values(AI_MODEL_DEFAULTS);
    setProvider(next);
    if (!model.trim() || defaults.includes(model.trim())) {
      setModel(AI_MODEL_DEFAULTS[next]);
    }
  };

  const save = () => {
    setError(null);
    if (mode === "publik") {
      if (!publikConnected) {
        setError("Publik sign-in is not connected on this deployment. Use your own API key instead.");
        return;
      }
      updateAiConfig({ mode: "publik", provider, apiKey: apiKey.trim(), model: model.trim() || AI_MODEL_DEFAULTS[provider] });
      toast("Research copilot set to publik API.", "success");
      onClose();
      return;
    }
    const cleanKey = apiKey.trim();
    if (cleanKey.length < 8) {
      setError("Paste your API key to save the own-key setup.");
      return;
    }
    if (/[\r\n]/.test(cleanKey)) {
      setError("The API key should be one line with no spaces or line breaks.");
      return;
    }
    updateAiConfig({
      mode: "own",
      provider,
      apiKey: cleanKey,
      model: model.trim() || AI_MODEL_DEFAULTS[provider],
    });
    toast(`Research copilot set to your ${AI_PROVIDER_LABELS[provider]} key.`, "success");
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card glass" role="dialog" aria-modal="true" aria-labelledby="ai-settings-title">
        <header className="modal-head">
          <div>
            <span className="eyebrow">Research copilot</span>
            <h2 id="ai-settings-title">AI settings</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close AI settings">
            <X size={18} />
          </button>
        </header>

        <div className="modal-body">
          <p className="modal-copy">
            The copilot can explain, critique and quiz you on any paper. Choose where its answers come from.
          </p>

          <div className="provider-grid" role="radiogroup" aria-label="AI provider">
            <button
              type="button"
              role="radio"
              aria-checked={mode === "publik"}
              disabled={!publikConnected}
              className={cn("provider-card", mode === "publik" && "is-active", !publikConnected && "is-disabled")}
              onClick={() => setMode("publik")}
            >
              <span className="provider-icon">
                <Sparkles size={17} />
              </span>
              <span className="provider-info">
                <strong>publik API</strong>
                <small>
                  {publikConnected
                    ? publikHandle
                      ? `Connected as @${publikHandle}. Uses your publik balance.`
                      : "Connected. Uses your publik balance."
                    : "Not connected on this deployment."}
                </small>
              </span>
              {mode === "publik" && publikConnected && <Check size={16} className="provider-check" />}
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={mode === "own"}
              className={cn("provider-card", mode === "own" && "is-active")}
              onClick={() => setMode("own")}
            >
              <span className="provider-icon">
                <KeyRound size={17} />
              </span>
              <span className="provider-info">
                <strong>Your own key</strong>
                <small>OpenAI, OpenRouter or DeepSeek. Good for local use.</small>
              </span>
              {mode === "own" && <Check size={16} className="provider-check" />}
            </button>
          </div>

          {mode === "own" && (
            <div className="own-key-form">
              <div className="field-row">
                <label className="field">
                  <span>Provider</span>
                  <select
                    value={provider}
                    onChange={(event) => changeProvider(event.target.value as OwnAiProvider)}
                  >
                    {(Object.keys(AI_PROVIDER_LABELS) as OwnAiProvider[]).map((id) => (
                      <option key={id} value={id}>
                        {AI_PROVIDER_LABELS[id]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Model</span>
                  <input
                    type="text"
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                    placeholder={AI_MODEL_DEFAULTS[provider]}
                    spellCheck={false}
                    autoComplete="off"
                  />
                </label>
              </div>
              <label className="field">
                <span>API key</span>
                <div className="secret-input">
                  <input
                    type={showKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder={provider === "openai" ? "sk-…" : provider === "openrouter" ? "sk-or-…" : "sk-…"}
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="off"
                  />
                  <button
                    type="button"
                    className="secret-toggle"
                    onClick={() => setShowKey((value) => !value)}
                    aria-label={showKey ? "Hide API key" : "Show API key"}
                    title={showKey ? "Hide key" : "Show key"}
                  >
                    {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>
              <p className="security-note">
                <ShieldCheck size={15} />
                <span>
                  The key stays in this browser and is sent only through OpenCite&apos;s server to{" "}
                  {AI_PROVIDER_LABELS[provider]}. It is never included in exports.
                </span>
              </p>
            </div>
          )}

          {mode === "publik" && publikConnected && (
            <p className="security-note">
              <ShieldCheck size={15} />
              <span>
                publik API is charged to the balance linked to your publik account. If the balance runs out, the
                copilot offers a plan inside the app, and your own key still works.
              </span>
            </p>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <footer className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Save settings
          </button>
        </footer>
      </div>
    </div>
  );
}
