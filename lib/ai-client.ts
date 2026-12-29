import type { AiConfig } from "./types";

export type EffectiveProvider = "publik" | "own" | "none";
export type OwnAiProvider = AiConfig["provider"];

export const AI_MODEL_DEFAULTS: Record<OwnAiProvider, string> = {
  openai: "gpt-4o-mini",
  openrouter: "openai/gpt-4o-mini",
  deepseek: "deepseek-chat",
};

export const AI_PROVIDER_LABELS: Record<OwnAiProvider, string> = {
  openai: "OpenAI",
  openrouter: "OpenRouter",
  deepseek: "DeepSeek",
};

export interface AiAccess {
  config: AiConfig;
  publikConnected: boolean;
}

export class AiRequestError extends Error {
  status: number;
  code: string;
  needPlan: boolean;
  insideUrl: string | null;
  url: string | null;
  why: string | null;
  features: string[];
  retryAfter: number | null;

  constructor(
    message: string,
    status = 0,
    code = "ai_error",
    extra?: {
      needPlan?: boolean;
      insideUrl?: string | null;
      url?: string | null;
      why?: string | null;
      features?: string[];
      retryAfter?: number | null;
    },
  ) {
    super(message);
    this.name = "AiRequestError";
    this.status = status;
    this.code = code;
    this.needPlan = Boolean(extra?.needPlan);
    this.insideUrl = extra?.insideUrl ?? null;
    this.url = extra?.url ?? null;
    this.why = extra?.why ?? null;
    this.features = extra?.features ?? [];
    this.retryAfter = extra?.retryAfter ?? null;
  }
}

export function effectiveAiProvider(config: AiConfig, publikConnected: boolean): EffectiveProvider {
  if (config.mode === "publik") {
    if (publikConnected) return "publik";
    return config.apiKey.trim() ? "own" : "none";
  }
  return config.apiKey.trim() ? "own" : "none";
}

export function providerLabel(provider: EffectiveProvider, config: AiConfig): string {
  if (provider === "publik") return "publik API";
  if (provider === "own") return `${AI_PROVIDER_LABELS[config.provider]} key`;
  return "Not connected";
}

export function hasAiAccess(config: AiConfig, publikConnected: boolean): boolean {
  return effectiveAiProvider(config, publikConnected) !== "none";
}

export function missingAccessMessage(config: AiConfig, publikConnected: boolean): string {
  if (publikConnected || config.mode === "own") {
    if (publikConnected && config.mode === "own") {
      return "Add your own API key in AI settings, or switch back to publik API.";
    }
    return "Add your own API key in AI settings to use the research copilot.";
  }
  return "Add your own API key in AI settings to use the research copilot.";
}

function ownHeaders(config: AiConfig): Record<string, string> {
  return {
    "x-own-provider": config.provider,
    "x-own-key": config.apiKey.trim(),
    "x-own-model": config.model.trim(),
  };
}

function accessError(access: AiAccess): AiRequestError {
  return new AiRequestError(
    missingAccessMessage(access.config, access.publikConnected),
    428,
    "ai_not_configured",
  );
}

async function errorFromResponse(res: Response): Promise<AiRequestError> {
  const body = (await res.json().catch(() => null)) as
    | {
        error?: {
          message?: string;
          code?: string;
          type?: string;
          why?: string;
          features?: string[];
          insideUrl?: string | null;
          url?: string | null;
          retryAfter?: number | null;
        };
      }
    | null;
  const e = body?.error;
  const status = res.status || 502;
  return new AiRequestError(
    typeof e?.message === "string" && e.message
      ? e.message
      : "The research copilot could not answer. Try again in a moment.",
    status,
    e?.code ?? e?.type ?? "ai_error",
    {
      needPlan: status === 402 && Boolean(e?.insideUrl || e?.url),
      insideUrl: e?.insideUrl ?? null,
      url: e?.url ?? null,
      why: e?.why ?? null,
      features: Array.isArray(e?.features) ? e.features : [],
      retryAfter: typeof e?.retryAfter === "number" ? e.retryAfter : null,
    },
  );
}

export interface AiBody {
  task: "explain" | "equations" | "critique" | "chat" | "feynman" | "matrix" | "concepts";
  paper: unknown;
  explanation?: string;
  messages?: { role: "user" | "assistant"; content: string }[];
}

export async function streamAiText(
  body: AiBody,
  access: AiAccess,
  onText: (delta: string, full: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const provider = effectiveAiProvider(access.config, access.publikConnected);
  if (provider === "none") throw accessError(access);

  let res: Response;
  try {
    res = await fetch("/api/ai", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(provider === "own" ? ownHeaders(access.config) : {}),
      },
      body: JSON.stringify({ ...body, stream: true }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new AiRequestError(
      "Could not reach OpenCite's AI route. Check your connection and try again.",
      0,
      "network_error",
    );
  }
  if (!res.ok) throw await errorFromResponse(res);
  if (!res.body) {
    const text = await res.text();
    if (text) onText(text, text);
    return text;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) {
        full += chunk;
        onText(chunk, full);
      }
    }
    const tail = decoder.decode();
    if (tail) {
      full += tail;
      onText(tail, full);
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new AiRequestError(
      "The connection to the research copilot dropped. Try again.",
      0,
      "stream_interrupted",
    );
  }
  return full;
}

export async function requestAiText(
  body: AiBody,
  access: AiAccess,
  signal?: AbortSignal,
): Promise<{ text: string; model: string | null; provider: string | null }> {
  const provider = effectiveAiProvider(access.config, access.publikConnected);
  if (provider === "none") throw accessError(access);

  let res: Response;
  try {
    res = await fetch("/api/ai", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(provider === "own" ? ownHeaders(access.config) : {}),
      },
      body: JSON.stringify({ ...body, stream: false }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new AiRequestError(
      "Could not reach OpenCite's AI route. Check your connection and try again.",
      0,
      "network_error",
    );
  }
  if (!res.ok) throw await errorFromResponse(res);
  const data = (await res.json().catch(() => null)) as
    | { text?: string; model?: string; provider?: string }
    | null;
  if (typeof data?.text !== "string" || !data.text.trim()) {
    throw new AiRequestError("The research copilot returned an empty answer. Try again.", 502, "empty_response");
  }
  return { text: data.text, model: data.model ?? null, provider: data.provider ?? null };
}

/** Fetch a fresh in-app plan link, then show publik's embedded plan frame. */
export async function openPublikPlan(): Promise<void> {
  const plan = (await fetch("/api/publik/plan", { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => null)) as { insideUrl?: string | null; url?: string | null } | null;
  if (plan?.insideUrl && window.Publik) {
    await window.Publik.signIn({ embedUrl: plan.insideUrl }).catch(() => null);
    return;
  }
  if (plan?.url) {
    window.location.assign(plan.url);
    return;
  }
  throw new AiRequestError(
    "No plan link is available right now. Add your own API key in AI settings instead.",
    400,
    "no_plan_link",
  );
}
