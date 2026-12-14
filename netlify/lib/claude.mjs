// Claude API calls for the Agents page, through the official SDK
// (@anthropic-ai/sdk). Rules: kev-claude-api skill, docs/03.
// - Model ids from the agent's own `model:` (manifest.mjs).
// - output_config.effort always set; thinking omitted (adaptive is the only
//   mode on the 5.5 models; "disabled" or budget_tokens is a 400).
// - tool_choice auto only (forced tool use is a 400 on Opus/Sonnet 5.5).
// - stop_reason checked before any answer is used.
// - 429/529 retried by the SDK with backoff, honouring retry-after.
import { wrapUntrusted } from "./untrusted.mjs";

const KEY_RE = /^sk-ant-[A-Za-z0-9_-]{16,300}$/;
export const hasClaudeKey = (env) => KEY_RE.test(env?.ANTHROPIC_API_KEY ?? "");

// baseURL is fixed (not read from ANTHROPIC_BASE_URL), so a stray variable
// can't send the key elsewhere. The SDK is imported lazily (static specifier,
// so esbuild still bundles it): tests inject a fake client and run without
// node_modules, as CI does.
export async function makeClaude(env, { fetchImpl, maxRetries = 2, timeoutMs = 120_000 } = {}) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  return new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    baseURL: "https://api.anthropic.com",
    maxRetries,
    timeout: timeoutMs,
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  });
}

// The system prompt is one stable, cached block (tools -> system is the
// cached prefix; nothing per-request goes in it).
export const cachedSystem = (text) => [{ type: "text", text, cache_control: { type: "ephemeral" } }];

// Chat history comes from the browser. Earlier turns (which can echo repo
// text) are wrapped as untrusted data; the newest owner message is the request.
export function buildTurn(messages) {
  const last = messages[messages.length - 1];
  const earlier = messages.slice(0, -1);
  if (earlier.length === 0) return [{ role: "user", content: last.text }];
  const transcript = earlier.map((m) => `${m.role === "user" ? "Owner" : "You"}: ${m.text}`).join("\n\n");
  const w = wrapUntrusted("earlier-conversation", transcript);
  return [
    {
      role: "user",
      content: [
        { type: "text", text: `${w.instruction} It holds the conversation so far, for context.\n\n${w.block}` },
        { type: "text", text: `The owner's new message:\n\n${last.text}` },
      ],
    },
  ];
}

// Safe text for the browser. The API's own message names the limit that
// was hit (CLAUDE.md), so it is shown for 429/529/400/413; auth problems
// with our key get a fixed text.
export function apiErrorInfo(e) {
  if (e?.name === "AbortError" || e?.constructor?.name === "APIUserAbortError") return { code: "deadline", status: 504, message: "The reply took too long." };
  const status = typeof e?.status === "number" ? e.status : 0;
  const apiText = typeof e?.error?.error?.message === "string" ? e.error.error.message.slice(0, 300) : null;
  if (status === 401 || status === 403) return { code: "upstream_auth", status: 503, message: "The Claude API key was refused. Check the site's configuration." };
  if (status === 429) return { code: "upstream_rate_limit", status: 429, message: apiText ?? "Claude API rate limit reached. Wait a minute, then try again." };
  if (status === 529) return { code: "upstream_overloaded", status: 503, message: apiText ?? "Claude is overloaded. Try again in a moment." };
  if (status === 400 || status === 413) return { code: "upstream_request", status: 502, message: apiText ?? "Claude refused the request." };
  return { code: "upstream", status: 502, message: "Unable to reach Claude. Try again." };
}

// Text of a finished message, or a reason it can't be used.
export function usableText(msg) {
  if (!msg) return { ok: false, code: "upstream", message: "No reply." };
  if (msg.stop_reason === "refusal") return { ok: false, code: "refusal", message: "The agent declined this request." };
  if (msg.stop_reason === "max_tokens") return { ok: false, code: "max_tokens", message: "The reply was cut off before it finished." };
  // Only a finished answer is used; pause_turn, tool_use here, null or any
  // new value is treated as unfinished.
  if (msg.stop_reason !== "end_turn" && msg.stop_reason !== "stop_sequence") return { ok: false, code: "incomplete", message: "The reply didn't finish." };
  const text = (msg.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return { ok: true, text };
}

// Streams one chat reply. onText(delta) for each text delta; resolves with
// the final message. `signal` aborts it (our 25 s deadline).
export async function streamChat({ client, model, system, messages, maxTokens, effort, signal, onText }) {
  const stream = client.messages.stream(
    { model, max_tokens: maxTokens, system: cachedSystem(system), messages, output_config: { effort } },
    { signal },
  );
  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta?.type === "text_delta") onText(event.delta.text);
  }
  return stream.finalMessage();
}
