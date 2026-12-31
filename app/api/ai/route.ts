import { NextResponse, type NextRequest } from "next/server";
import {
  buildPrompt,
  sanitizePaper,
  type AiTask,
  type ChatTurn,
} from "@/lib/ai-prompts";
import {
  DEFAULT_BASE_URL,
  MODELS,
  ensureUser,
  keyFor,
  planFor,
  publikConfigured,
  topUpUrlFrom402,
} from "@/lib/publik";
import { readUserId } from "@/lib/request-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const OWN_PROVIDERS = {
  openai: { baseURL: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini" },
  openrouter: { baseURL: "https://openrouter.ai/api/v1", defaultModel: "openai/gpt-4o-mini" },
  deepseek: { baseURL: "https://api.deepseek.com", defaultModel: "deepseek-chat" },
} as const;

type OwnProviderId = keyof typeof OWN_PROVIDERS;

const TASKS: AiTask[] = [
  "explain",
  "equations",
  "critique",
  "chat",
  "feynman",
  "matrix",
  "concepts",
];

function fail(message: string, status = 400, code = "bad_request", extra?: Record<string, unknown>) {
  return NextResponse.json({ error: { code, message, ...extra } }, { status });
}

function contentFromChat(data: unknown): string | null {
  const choice = (data as { choices?: Array<{ message?: { content?: unknown }; text?: unknown }> } | null)
    ?.choices?.[0];
  const raw = choice?.message?.content ?? choice?.text;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    const joined = raw
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
          return (part as { text: string }).text;
        }
        return "";
      })
      .join("");
    return joined || null;
  }
  return null;
}

/** Convert OpenAI-style SSE chunks into a plain UTF-8 text stream. */
function sseToTextStream(): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  const emit = (line: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const json = JSON.parse(payload) as {
        choices?: Array<{ delta?: { content?: unknown }; text?: unknown }>;
      };
      const delta = json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.text;
      if (typeof delta === "string" && delta.length) controller.enqueue(encoder.encode(delta));
    } catch {
      // Ignore keep-alive comments and partial non-JSON lines.
    }
  };

  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        emit(line, controller);
        newline = buffer.indexOf("\n");
      }
    },
    flush(controller) {
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const line of buffer.split("\n")) emit(line, controller);
      }
    },
  });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail("The request could not be read.", 400);
  }

  const task = body.task as AiTask;
  if (!TASKS.includes(task)) return fail("That copilot action is not supported.", 400);

  if (!body.paper || typeof body.paper !== "object" || Array.isArray(body.paper)) {
    return fail("Choose a paper first, then try again.", 400);
  }
  const paper = sanitizePaper(body.paper);

  const explanation = typeof body.explanation === "string" ? body.explanation : "";
  if (task === "feynman" && explanation.trim().length < 20) {
    return fail("Write a little more of your explanation first.", 400, "explanation_too_short");
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const chatHistory: ChatTurn[] = rawMessages
    .slice(-14)
    .map((m) => {
      const item = (m ?? {}) as { role?: unknown; content?: unknown };
      return {
        role: item.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: typeof item.content === "string" ? item.content.slice(0, 4000) : "",
      };
    })
    .filter((m) => m.content.trim().length > 0);

  const built = buildPrompt({
    task,
    paper,
    explanation: explanation.slice(0, 8000),
    messages: chatHistory,
  });

  /* ---------------- pick a provider ---------------- */
  type Provider =
    | { kind: "own"; baseURL: string; apiKey: string; model: string; providerId: OwnProviderId }
    | { kind: "publik"; baseURL: string; apiKey: string; model: string };

  let provider: Provider | null = null;
  const ownKey = (request.headers.get("x-own-key") ?? "").trim();
  const ownProviderRaw = (request.headers.get("x-own-provider") ?? "").trim().toLowerCase();
  const ownModelRaw = (request.headers.get("x-own-model") ?? "").trim();

  if (ownKey) {
    if (!(ownProviderRaw in OWN_PROVIDERS)) {
      return fail("Choose a supported AI provider in AI settings.", 400, "bad_provider");
    }
    if (ownKey.length < 8 || ownKey.length > 400 || /[\r\n]/.test(ownKey)) {
      return fail("That API key does not look valid. Check it in AI settings.", 400, "bad_key");
    }
    const providerId = ownProviderRaw as OwnProviderId;
    const config = OWN_PROVIDERS[providerId];
    const model = /^[A-Za-z0-9._:\/-]{1,90}$/.test(ownModelRaw)
      ? ownModelRaw
      : config.defaultModel;
    provider = { kind: "own", baseURL: config.baseURL, apiKey: ownKey, model, providerId };
  } else {
    if (!publikConfigured()) {
      return fail(
        "AI is not connected yet. Add your own API key in AI settings.",
        428,
        "ai_not_configured",
      );
    }
    const userId = await readUserId();
    if (!userId) {
      return fail(
        "Sign in with publik or add your own API key in AI settings.",
        428,
        "ai_not_configured",
      );
    }
    const state = await ensureUser(userId);
    if (state.state !== "claimed") {
      return fail(
        state.state === "unreachable"
          ? "publik is not reachable. Check your connection."
          : "Finish signing in with publik to use its AI features.",
        428,
        state.state === "unreachable" ? "publik_unreachable" : "publik_sign_in_required",
      );
    }
    const key = await keyFor(userId);
    if (!key) {
      return fail(
        "Finish signing in with publik to use its AI features.",
        428,
        "publik_sign_in_required",
      );
    }
    provider = { kind: "publik", baseURL: DEFAULT_BASE_URL, apiKey: key, model: MODELS.balanced };
  }

  /* ---------------- call the model ---------------- */
  const wantStream = body.stream !== false && !built.json;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${provider.apiKey}`,
    "Content-Type": "application/json",
    Accept: wantStream ? "text/event-stream" : "application/json",
  };
  if (provider.kind === "own" && provider.providerId === "openrouter") {
    headers["HTTP-Referer"] = request.nextUrl.origin;
    headers["X-Title"] = "OpenCite";
  }

  const timeout = AbortSignal.timeout(58_000);
  const signal =
    typeof AbortSignal.any === "function" ? AbortSignal.any([timeout, request.signal]) : timeout;

  let upstream: Response;
  try {
    upstream = await fetch(`${provider.baseURL}/chat/completions`, {
      method: "POST",
      headers,
      signal,
      body: JSON.stringify({
        model: provider.model,
        messages: built.messages,
        stream: wantStream,
        temperature: built.temperature,
        max_tokens: built.maxTokens,
      }),
    });
  } catch (error) {
    const aborted = error instanceof Error && /abort/i.test(error.name);
    if (aborted && request.signal.aborted) {
      return fail("The request was cancelled.", 499, "cancelled");
    }
    return fail(
      "The AI service did not answer in time. Try again in a moment.",
      504,
      "upstream_unavailable",
    );
  }

  if (!upstream.ok) {
    const errorBody = (await upstream.json().catch(() => null)) as Record<string, any> | null;

    if (provider.kind === "publik" && upstream.status === 402) {
      const info = topUpUrlFrom402(errorBody);
      let insideUrl = info.insideUrl;
      let url = info.url;
      const userId = await readUserId();
      if (!insideUrl && userId) {
        const plan = await planFor(userId).catch(() => ({ insideUrl: null, url: null }));
        insideUrl = plan.insideUrl;
        url = url ?? plan.url;
      }
      return NextResponse.json(
        {
          error: {
            code: "publik_402",
            message: info.message,
            why: info.why,
            features: info.features,
            insideUrl: insideUrl ?? null,
            url: url ?? null,
          },
        },
        { status: 402 },
      );
    }

    if (provider.kind === "own") {
      const upstreamMessage =
        typeof errorBody?.error?.message === "string" ? errorBody.error.message.slice(0, 220) : "";
      if (upstream.status === 401 || upstream.status === 403) {
        return fail(
          "The AI provider rejected this API key. Check it in AI settings.",
          502,
          "own_key_rejected",
        );
      }
      if (upstream.status === 402) {
        return fail(
          "Your AI provider account needs credit. Top it up or use another key.",
          502,
          "own_credit",
        );
      }
      if (upstream.status === 429) {
        return fail(
          "The AI provider is rate-limiting requests. Wait a moment and try again.",
          429,
          "rate_limited",
        );
      }
      return fail(
        upstreamMessage || "The AI provider could not finish this request. Try again.",
        502,
        "own_provider_error",
      );
    }

    const type = typeof errorBody?.error?.type === "string" ? errorBody.error.type : "publik_error";
    const message =
      typeof errorBody?.error?.message === "string"
        ? errorBody.error.message
        : "publik API could not finish this request. Try again in a moment.";
    const status = upstream.status === 429 ? 429 : 502;
    return fail(message, status, type);
  }

  if (wantStream) {
    const contentType = upstream.headers.get("content-type") ?? "";
    if (contentType.includes("application/json") || !upstream.body) {
      const data = await upstream.json().catch(() => null);
      const text = contentFromChat(data);
      if (!text) return fail("The AI service returned an empty response.", 502, "empty_response");
      return new Response(text, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-AI-Provider": provider.kind,
        },
      });
    }
    return new Response(upstream.body.pipeThrough(sseToTextStream()), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        "X-AI-Provider": provider.kind,
      },
    });
  }

  const data = await upstream.json().catch(() => null);
  const text = contentFromChat(data);
  if (!text) return fail("The AI service returned an empty response.", 502, "empty_response");
  return NextResponse.json(
    { text, model: (data as { model?: string } | null)?.model ?? provider.model, provider: provider.kind },
    { headers: { "Cache-Control": "no-store" } },
  );
}
