// DeepSeek chat-completion client (OpenAI-compatible API). Shared by the AI coach,
// career roadmap generator, caption writer and assignment reviewer.
//
// Mocks are a DEVELOPMENT convenience so the platform runs offline. They must never
// stand in for real AI in production: fabricated output presented as generated output
// is worse than an honest error. `aiMockFallback` enforces that split in one place.

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

/** Thrown when real AI generation is unavailable. Surfaced to callers as a 503. */
export class AiUnavailableError extends Error {
  readonly code = "ai_unavailable";
  constructor(message = "AI generation is temporarily unavailable. Please try again shortly.") {
    super(message);
    this.name = "AiUnavailableError";
  }
}

/** True when a DeepSeek key is configured. */
export function hasDeepseek(): boolean {
  return !!process.env.DEEPSEEK_API_KEY;
}

/**
 * Called by every AI helper when DeepSeek is missing or a request failed.
 *
 * Always logs the real reason server-side. In production it then THROWS, so the
 * route returns a clear error instead of a canned template dressed up as AI. In
 * development it returns so the caller can use its offline mock.
 *
 * @param tool short identifier for the log line, e.g. "caption"
 * @param err  the underlying failure; omit when the key is simply not configured
 */
export function aiMockFallback(tool: string, err?: unknown): void {
  const reason =
    err === undefined
      ? "DEEPSEEK_API_KEY is not configured"
      : err instanceof Error
        ? err.message
        : String(err);
  if (process.env.NODE_ENV === "production") {
    console.error(`[ai:${tool}] generation unavailable — ${reason}`);
    throw new AiUnavailableError();
  }
  console.warn(`[ai:${tool}] using offline mock — ${reason}`);
}

/**
 * Single round-trip chat completion against DeepSeek. `system` is prepended as a
 * system message. Set `json` to request a strict JSON object back (the prompt must
 * mention JSON, which our callers' system prompts do).
 *
 * Throws on any non-2xx, with the status and a short body excerpt so the server log
 * says why (bad key, out of credit, rate limited) instead of just "AI 401".
 */
export async function deepseekChat(opts: {
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  json?: boolean;
}): Promise<string> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error("DEEPSEEK_API_KEY not set");
  const model = process.env.AI_MODEL || "deepseek-chat";
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: opts.maxTokens,
      messages: [{ role: "system", content: opts.system }, ...opts.messages],
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  if (!res.ok) {
    // Never log the key; the body may name the cause (invalid key, insufficient balance).
    const body = await res.text().catch(() => "");
    throw new Error(`DeepSeek HTTP ${res.status}${body ? `: ${body.slice(0, 200)}` : ""}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new Error("DeepSeek returned an empty completion");
  return text;
}
