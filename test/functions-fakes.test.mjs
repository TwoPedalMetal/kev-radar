// Local fakes for the Agents-page function tests (no network, ever):
// fake Supabase (via the guard's injectable createClient), in-memory Blobs
// with onlyIfNew/onlyIfMatch, a fake GitHub that records every call, and a
// fake Anthropic API that speaks SSE to the real @anthropic-ai/sdk.
// This file is imported by the other functions-*.test.mjs files; its own
// tests check the fakes themselves.
import { test } from "node:test";
import assert from "node:assert/strict";

export const ADMIN = "1a2b3c4d-1111-4abc-8def-0123456789ab";
export const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl";
export const SHA1 = "1".repeat(40);
export const SHA2 = "2".repeat(40);
export const ENV = Object.freeze({
  SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TESTONLY_notarealkey",
  SUPER_ADMIN_USER_ID: ADMIN,
  ANTHROPIC_API_KEY: "sk-ant-TESTONLY-000000000000000000",
  GITHUB_TOKEN: "github_pat_TESTONLY_000000000000000000000000",
  GITHUB_REPO: "test-owner/test-repo",
  JOB_TRIGGER_SECRET: "a".repeat(64),
  URL: "https://site.example",
});
export const PROD = (params = {}) => ({ deploy: { context: "production" }, params });

// ---- Supabase ---------------------------------------------------------------
export function fakeSupabase({ role = "super_admin", identities = [{ provider: "google" }], userId = ADMIN, refuse = false } = {}) {
  const calls = { getUser: 0 };
  const createClient = () => ({
    auth: {
      getUser: async () => {
        calls.getUser++;
        if (refuse) return { data: { user: null }, error: { status: 401, message: "bad" } };
        return { data: { user: { id: userId, identities } }, error: null };
      },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: role ? { role } : null, error: null }) }) }) }),
  });
  return { createClient, calls };
}

// ---- Blobs ------------------------------------------------------------------
export function fakeBlobs() {
  const data = new Map();
  const log = [];
  let n = 0;
  const raw = {
    async getWithMetadata(key, opts) {
      assert.equal(opts?.consistency, "strong", "every read is strong");
      const e = data.get(key);
      return e ? { data: structuredClone(e.value), etag: e.etag, metadata: {} } : null;
    },
    async setJSON(key, value, opts = {}) {
      const e = data.get(key);
      if (opts.onlyIfNew && e) return { modified: false };
      if (opts.onlyIfMatch && (!e || e.etag !== opts.onlyIfMatch)) return { modified: false };
      const etag = `"e${++n}"`;
      data.set(key, { value: structuredClone(value), etag });
      log.push({ op: "set", key });
      return { modified: true, etag };
    },
    async delete(key) {
      data.delete(key);
      log.push({ op: "delete", key });
    },
  };
  return {
    data,
    log,
    getStore: async () => raw,
    get: (key) => data.get(key)?.value,
    put: (key, value) => data.set(key, { value: structuredClone(value), etag: `"e${++n}"` }),
    writes: () => log.length,
  };
}

// ---- GitHub (and the background trigger) -----------------------------------
const reply = (status, body) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// patchApplies: the ref update happens even though PATCH answers an error
// (a lost response); headAfterPatch: where main points after a failed PATCH.
export function fakeGitHub({ files = {}, head = SHA1, moveAfterRead = false, patchStatus = 200, patchApplies = false, headAfterPatch, trigger = 202, onTrigger } = {}) {
  const calls = [];
  const state = { head };
  const fetchImpl = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body, headers: init.headers });
    if (url === "https://site.example/.netlify/functions/agent-job-background") {
      if (onTrigger) await onTrigger(body);
      return reply(trigger);
    }
    const prefix = "https://api.github.com/repos/test-owner/test-repo";
    if (!url.startsWith(prefix)) return reply(599, { message: "unexpected host" });
    const path = url.slice(prefix.length);
    if (method === "GET" && path === "/git/ref/heads/main") {
      const sha = state.head;
      if (moveAfterRead) state.head = SHA2;
      return reply(200, { object: { sha } });
    }
    let m;
    if (method === "GET" && (m = path.match(/^\/git\/commits\/([0-9a-f]{40})$/))) return reply(200, { sha: m[1], tree: { sha: "t".repeat(40) } });
    if (method === "GET" && path.startsWith("/git/trees/")) return reply(200, { tree: Object.keys(files).map((p) => ({ path: p, type: "blob" })) });
    if (method === "GET" && (m = path.match(/^\/contents\/([^?]+)\?ref=([0-9a-f]{40})$/))) {
      const p = decodeURIComponent(m[1]);
      if (!(p in files)) return reply(404, { message: "Not Found" });
      const buf = Buffer.from(files[p], "utf8");
      return reply(200, { type: "file", size: buf.length, encoding: "base64", content: buf.toString("base64") });
    }
    if (method === "POST" && path === "/git/trees") return reply(201, { sha: "f".repeat(40) });
    if (method === "POST" && path === "/git/commits") return reply(201, { sha: "c".repeat(40), html_url: `https://github.com/test-owner/test-repo/commit/${"c".repeat(40)}` });
    if (method === "PATCH" && path === "/git/refs/heads/main") {
      if (patchStatus === 200 || patchApplies) state.head = body.sha;
      else if (headAfterPatch) state.head = headAfterPatch;
      return patchStatus === 200 ? reply(200, { object: { sha: body.sha } }) : reply(patchStatus, { message: "error" });
    }
    return reply(404, { message: "Not Found" });
  };
  const writes = () => calls.filter((c) => c.method !== "GET" && c.url.includes("api.github.com"));
  return { calls, fetchImpl, writes, state };
}

// ---- Anthropic (SSE) ---------------------------------------------------------
// script: array of steps; each step is either
//   { text, stop: "end_turn" }                 a text reply
//   { tools: [{ name, input }], text? }        a tool_use turn
//   { status: 429, message }                   an API error
//   { hang: true }                             never answers (for deadlines)
export function fakeAnthropic(script) {
  const requests = [];
  let i = 0;
  const fetchImpl = async (url, init = {}) => {
    const body = JSON.parse(init.body);
    requests.push({ url: String(url), body, headers: init.headers });
    const step = script[Math.min(i++, script.length - 1)];
    if (step.hang) {
      return new Promise((_, reject) => {
        init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
      });
    }
    if (step.status) {
      return new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: step.message ?? "limit" } }), {
        status: step.status,
        headers: { "content-type": "application/json", "retry-after-ms": "1", "x-should-retry": step.retry === false ? "false" : "true" },
      });
    }
    return new Response(sse(step, body.model), { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  return { requests, fetchImpl };
}

function sse(step, model) {
  const ev = [];
  const push = (type, data) => ev.push(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  push("message_start", { message: { id: "msg_test", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } });
  let idx = 0;
  if (step.text !== undefined) {
    push("content_block_start", { index: idx, content_block: { type: "text", text: "" } });
    const parts = Array.isArray(step.text) ? step.text : [step.text];
    for (const t of parts) push("content_block_delta", { index: idx, delta: { type: "text_delta", text: t } });
    push("content_block_stop", { index: idx });
    idx++;
  }
  for (const [k, t] of (step.tools ?? []).entries()) {
    push("content_block_start", { index: idx, content_block: { type: "tool_use", id: `toolu_${k}`, name: t.name, input: {} } });
    push("content_block_delta", { index: idx, delta: { type: "input_json_delta", partial_json: JSON.stringify(t.input) } });
    push("content_block_stop", { index: idx });
    idx++;
  }
  push("message_delta", { delta: { stop_reason: step.stop ?? (step.tools ? "tool_use" : "end_turn"), stop_sequence: null }, usage: { output_tokens: 5 } });
  push("message_stop", {});
  return ev.join("");
}

// A fake Anthropic client with the SDK's messages.stream() surface, for
// tests that must run without node_modules (CI runs `npm test` with no
// `npm ci`). Same script format as fakeAnthropic; records each request body.
export function fakeClaudeClient(script) {
  const requests = [];
  let i = 0;
  const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });
  return {
    requests,
    client: {
      messages: {
        stream(params, opts = {}) {
          requests.push({ body: { ...structuredClone(params), stream: true } });
          const step = script[Math.min(i++, script.length - 1)];
          const signal = opts.signal;
          const fail = () => {
            if (step.hang) {
              return new Promise((_, reject) => {
                if (signal?.aborted) return reject(abortError());
                signal?.addEventListener("abort", () => reject(abortError()));
              });
            }
            if (step.status) return Promise.reject(Object.assign(new Error("api"), { status: step.status, error: { error: { message: step.message ?? "limit" } } }));
            return null;
          };
          const content = [];
          if (step.text !== undefined) content.push({ type: "text", text: (Array.isArray(step.text) ? step.text : [step.text]).join("") });
          for (const [k, t] of (step.tools ?? []).entries()) content.push({ type: "tool_use", id: `toolu_${k}`, name: t.name, input: t.input });
          const message = { id: "msg_test", type: "message", role: "assistant", model: params.model, content, stop_reason: step.stop ?? (step.tools ? "tool_use" : "end_turn") };
          return {
            async *[Symbol.asyncIterator]() {
              const f = fail();
              if (f) await f;
              for (const t of step.text === undefined ? [] : Array.isArray(step.text) ? step.text : [step.text]) {
                yield { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } };
              }
            },
            async finalMessage() {
              const f = fail();
              if (f) await f;
              return message;
            },
          };
        },
      },
    },
  };
}

// True when @anthropic-ai/sdk is installed (locally); CI has no node_modules.
export async function sdkAvailable() {
  try {
    await import("@anthropic-ai/sdk");
    return true;
  } catch {
    return false;
  }
}

// ---- requests ------------------------------------------------------------------
export const authed = (url, { method = "GET", body, headers = {} } = {}) =>
  new Request(`https://site.example${url}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

export async function readNdjson(res) {
  const text = await res.text();
  return text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

test("fake Blobs honours onlyIfNew and onlyIfMatch", async () => {
  const b = fakeBlobs();
  const s = await b.getStore();
  assert.equal((await s.setJSON("k", 1, { onlyIfNew: true })).modified, true);
  assert.equal((await s.setJSON("k", 2, { onlyIfNew: true })).modified, false);
  const { etag } = await s.getWithMetadata("k", { type: "json", consistency: "strong" });
  assert.equal((await s.setJSON("k", 3, { onlyIfMatch: '"nope"' })).modified, false);
  assert.equal((await s.setJSON("k", 3, { onlyIfMatch: etag })).modified, true);
});
