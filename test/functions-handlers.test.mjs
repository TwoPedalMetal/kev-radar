// Agents-page functions end to end against local fakes (functions-fakes):
// guard first in every function, caps, chat streaming and deadline, the
// signed background trigger, the tool loop and proposals, job status, and
// the Approve flow (one atomic commit, moved base, cap, stored content).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ENV, PROD, SHA1, SHA2, authed, fakeAnthropic, fakeBlobs, fakeClaudeClient, fakeGitHub, fakeSupabase, readNdjson, sdkAvailable } from "./functions-fakes.test.mjs";
import { makeHandler as agentsFn } from "../netlify/functions/agents.mjs";
import { makeHandler as chatFn } from "../netlify/functions/chat.mjs";
import { makeHandler as startFn } from "../netlify/functions/jobs-start.mjs";
import { makeHandler as statusFn } from "../netlify/functions/jobs-status.mjs";
import { makeHandler as proposalsFn } from "../netlify/functions/proposals.mjs";
import { makeHandler as approveFn } from "../netlify/functions/approve.mjs";
import { makeHandler as bgFn } from "../netlify/functions/agent-job-background.mjs";
import { makeClaude } from "../netlify/lib/claude.mjs";
import { signJob } from "../netlify/lib/jobs.mjs";
import { keys } from "../netlify/lib/store.mjs";
import * as L from "../netlify/lib/limits.mjs";

const ID = "0123456789abcdef0123456789abcdef";

function setup({ supa = {}, gh = {}, script = [{ text: "hi", stop: "end_turn" }], env = ENV, extra = {} } = {}) {
  const blobs = fakeBlobs();
  const s = fakeSupabase(supa);
  const github = fakeGitHub(gh);
  const fake = fakeClaudeClient(script);
  const claudeApi = { requests: fake.requests };
  const deps = {
    env,
    createClient: s.createClient,
    getStore: blobs.getStore,
    fetch: github.fetchImpl,
    claude: fake.client,
    ...extra,
  };
  return { blobs, supa: s, github, claudeApi, deps };
}

const turn = (text = "Hello", agent = "qa-engineer") => ({ agent, messages: [{ role: "user", text }] });

// ---- guard first, everywhere ---------------------------------------------------
const FUNCS = [
  { name: "agents", fn: agentsFn, req: () => authed("/api/agents") },
  { name: "chat", fn: chatFn, req: () => authed("/api/chat", { method: "POST", body: turn() }) },
  { name: "jobs-start", fn: startFn, req: () => authed("/api/jobs", { method: "POST", body: turn() }) },
  { name: "jobs-status", fn: statusFn, req: () => authed(`/api/jobs/${ID}`), params: { id: ID } },
  { name: "proposals", fn: proposalsFn, req: () => authed(`/api/proposals/${ID}`), params: { id: ID } },
  { name: "approve", fn: approveFn, req: () => authed("/api/approve", { method: "POST", body: { proposalId: ID } }) },
];

for (const f of FUNCS) {
  test(`${f.name}: fails closed before any work (non-production, no token, wrong role, extra identity)`, async () => {
    const cases = [
      { ctx: { deploy: { context: "deploy-preview" }, params: f.params }, status: 503 },
      { ctx: PROD(f.params), status: 503, env: { ...ENV, SUPER_ADMIN_USER_ID: "" } },
      { ctx: PROD(f.params), status: 401, strip: true },
      { ctx: PROD(f.params), status: 401, supa: { refuse: true } },
      { ctx: PROD(f.params), status: 403, supa: { role: "user" } },
      { ctx: PROD(f.params), status: 403, supa: { role: null } },
      { ctx: PROD(f.params), status: 403, supa: { identities: [{ provider: "google" }, { provider: "email" }] } },
    ];
    for (const c of cases) {
      const t = setup({ supa: c.supa, env: c.env ?? ENV });
      let req = f.req();
      if (c.strip) {
        const h = new Headers(req.headers);
        h.delete("authorization");
        req = new Request(req, { headers: h });
      }
      const res = await f.fn(t.deps)(req, c.ctx);
      assert.equal(res.status, c.status, JSON.stringify(c));
      assert.equal(t.blobs.writes(), 0, "no Blobs write before the guard passes");
      assert.equal(t.github.calls.length, 0, "no GitHub or trigger call");
      assert.equal(t.claudeApi.requests.length, 0, "no Claude call");
      const body = await res.json();
      assert.doesNotMatch(JSON.stringify(body), /eyJ|role|identit|google/i, "generic body");
    }
  });

  test(`${f.name}: wrong method is refused before the guard`, async () => {
    const t = setup();
    const res = await f.fn(t.deps)(new Request("https://site.example/x", { method: "PUT" }), PROD(f.params));
    assert.equal(res.status, 405);
    assert.equal(t.supa.calls.getUser, 0);
  });
}

// ---- agent list ------------------------------------------------------------------
test("agents: lists every agent with model, role and knowledge, never prompts", async () => {
  const t = setup();
  const res = await agentsFn(t.deps)(authed("/api/agents"), PROD());
  assert.equal(res.status, 200);
  const { agents } = await res.json();
  assert.ok(agents.length >= 14);
  const qa = agents.find((a) => a.name === "qa-engineer");
  assert.equal(qa.model, "sonnet");
  assert.equal(qa.modelId, "claude-sonnet-5-5");
  assert.ok(qa.knowledge.length > 0 && qa.knowledge.every((k) => k.startsWith("knowledge/qa-engineer/")));
  assert.ok(!JSON.stringify(agents).includes("## Personality"), "no system prompt text");
  assert.equal(t.supa.calls.getUser, 1);
});

test("agents: missing bundled files is a 503, not a crash", async () => {
  const t = setup({ extra: { root: null } });
  const res = await agentsFn(t.deps)(authed("/api/agents"), PROD());
  assert.equal(res.status, 503);
});

// ---- chat --------------------------------------------------------------------------
test("chat: streams the agent's reply with its own model, effort set, no tools, cached system", async () => {
  const t = setup({ script: [{ text: ["Hel", "lo"], stop: "end_turn" }] });
  const res = await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn("Hi there") }), PROD());
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /ndjson/);
  const lines = await readNdjson(res);
  assert.deepEqual(lines, [{ type: "text", text: "Hel" }, { type: "text", text: "lo" }, { type: "done" }]);
  const body = t.claudeApi.requests[0].body;
  assert.equal(body.model, "claude-sonnet-5-5");
  assert.deepEqual(body.output_config, { effort: "low" });
  assert.equal(body.thinking, undefined, "thinking omitted (adaptive is the only mode)");
  assert.equal(body.tools, undefined);
  assert.equal(body.stream, true);
  assert.deepEqual(body.system[0].cache_control, { type: "ephemeral" });
  assert.match(body.system[0].text, /# Your agent definition \(qa-engineer\)/);
  assert.match(body.system[0].text, /# Knowledge file: knowledge\/qa-engineer\//);
  assert.equal(t.blobs.get(keys.chatDay()).value, 1);
});

test("chat: refusal and max_tokens end with an error line, never 'done'", async () => {
  for (const stop of ["refusal", "max_tokens"]) {
    const t = setup({ script: [{ text: "partial", stop }] });
    const lines = await readNdjson(await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD()));
    assert.equal(lines.at(-1).type, "error");
    assert.equal(lines.at(-1).code, stop);
  }
});

test("chat: our own deadline ends a slow reply with a clear error", async () => {
  const t = setup({ script: [{ hang: true }], extra: { chatDeadlineMs: 300, chatMinRemainingMs: 0 } });
  const lines = await readNdjson(await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD()));
  assert.deepEqual(lines.at(-1).code, "deadline");
  assert.equal(lines.at(-1).message, "That took too long. Use Run in background for longer questions.");
});

test("chat: the 25 s budget starts before the guard; under 5 s left -> fixed timeout, no Claude call (G1)", async () => {
  const t = setup();
  const start = Date.now();
  // A slow guard: Supabase took 21 s.
  t.deps.now = () => start + 21_000;
  const res = await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD());
  assert.equal(res.status, 504);
  assert.equal((await res.json()).code, "deadline");
  assert.equal(t.claudeApi.requests.length, 0);
  assert.equal(t.blobs.writes(), 0, "no turn counted");
});

test("chat: Claude gets only what is left of the 25 s", async () => {
  const t = setup({ script: [{ hang: true }], extra: { chatMinRemainingMs: 0 } });
  t.deps.now = () => Date.now() + 24_700; // the guard "took" 24.7 s: 0.3 s left
  const began = Date.now();
  const lines = await readNdjson(await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD()));
  assert.equal(lines.at(-1).code, "deadline");
  assert.ok(Date.now() - began < 5_000, "aborted after the remaining time, not a fresh 25 s");
});


test("chat: a persistent 429 shows the API's own text", async () => {
  const t = setup({ script: [{ status: 429, message: "Number of requests has exceeded your per-minute rate limit", retry: false }] });
  const lines = await readNdjson(await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD()));
  assert.equal(lines.at(-1).code, "upstream_rate_limit");
  assert.match(lines.at(-1).message, /per-minute rate limit/);
});

test("chat: 50 turns a day, the 51st is a 429 with no Claude call", async () => {
  const t = setup();
  t.blobs.put(keys.chatDay(), { value: L.CHAT_TURNS_PER_DAY });
  const res = await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD());
  assert.equal(res.status, 429);
  assert.match((await res.json()).error, /today's 50 chat turns/);
  assert.equal(t.claudeApi.requests.length, 0);
});

test("chat: bad input is a 400 before any counter or Claude call", async () => {
  const bad = [
    "not json",
    { agent: "../etc", messages: [{ role: "user", text: "x" }] },
    { agent: "nobody-here", messages: [{ role: "user", text: "x" }] },
    { agent: "qa-engineer", messages: [] },
    { agent: "qa-engineer", messages: [{ role: "system", text: "x" }] },
    { agent: "qa-engineer", messages: [{ role: "assistant", text: "x" }] },
    { agent: "qa-engineer", messages: [{ role: "user", text: "x".repeat(L.MAX_MESSAGE_CHARS + 1) }] },
  ];
  for (const b of bad) {
    const t = setup();
    const res = await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: b }), PROD());
    assert.equal(res.status, 400, JSON.stringify(b).slice(0, 80));
    assert.equal(t.blobs.writes(), 0);
    assert.equal(t.claudeApi.requests.length, 0);
  }
});

test("chat: missing Claude key fails closed with 503", async () => {
  const env = { ...ENV, ANTHROPIC_API_KEY: "" };
  const t = setup({ env });
  const res = await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD());
  assert.equal(res.status, 503);
  assert.equal(t.blobs.writes(), 0);
});

// ---- jobs-start ------------------------------------------------------------------
test("jobs-start: stores the job, signs the trigger and posts it to URL, never the Host header", async () => {
  const t = setup();
  const req = authed("/api/jobs", { method: "POST", body: turn("Fix the footer"), headers: { host: "evil.example", "x-forwarded-host": "evil.example" } });
  const res = await startFn(t.deps)(req, PROD());
  assert.equal(res.status, 202);
  const { jobId } = await res.json();
  assert.match(jobId, /^[0-9a-f]{32}$/);
  const job = t.blobs.get(keys.job(jobId));
  assert.equal(job.status, "queued");
  assert.equal(job.request.messages[0].text, "Fix the footer");
  const [call] = t.github.calls;
  assert.equal(call.url, "https://site.example/.netlify/functions/agent-job-background");
  assert.deepEqual(Object.keys(call.body).sort(), ["jobId", "sig"], "only the id and signature");
  assert.equal(call.body.sig, signJob(ENV.JOB_TRIGGER_SECRET, jobId, job.createdAt));
  assert.equal(t.blobs.get(keys.jobsDay()).value, 1);
  assert.equal(t.blobs.get(keys.jobMinutes()).value, L.JOB_RESERVE_MINUTES, "10 minutes reserved");
});

test("jobs-start: 15 jobs a day and 120 minutes a month", async () => {
  let t = setup();
  t.blobs.put(keys.jobsDay(), { value: L.JOBS_PER_DAY });
  let res = await startFn(t.deps)(authed("/api/jobs", { method: "POST", body: turn() }), PROD());
  assert.equal(res.status, 429);
  assert.match((await res.json()).error, /15 background jobs/);
  assert.equal(t.github.calls.length, 0);

  t = setup();
  t.blobs.put(keys.jobMinutes(), { value: L.JOB_MINUTES_PER_MONTH - 5 });
  res = await startFn(t.deps)(authed("/api/jobs", { method: "POST", body: turn() }), PROD());
  assert.equal(res.status, 429);
  assert.equal(t.blobs.get(keys.jobsDay()).value, 0, "the daily count is given back");
});

test("jobs-start: missing URL, secret or GitHub config fails closed", async () => {
  for (const [k, v] of [["URL", ""], ["JOB_TRIGGER_SECRET", ""], ["GITHUB_TOKEN", ""], ["GITHUB_TOKEN", "ghp_" + "a".repeat(36)], ["GITHUB_REPO", ""]]) {
    const t = setup({ env: { ...ENV, [k]: v } });
    const res = await startFn(t.deps)(authed("/api/jobs", { method: "POST", body: turn() }), PROD());
    assert.equal(res.status, 503, k);
    assert.equal(t.blobs.writes(), 0, k);
  }
});

test("jobs-start: a trigger error for a job that already started is not failed or refunded (S1)", async () => {
  let t;
  t = setup({ gh: { trigger: 500, onTrigger: async ({ jobId }) => {
    const k = keys.job(jobId);
    t.blobs.put(k, { ...t.blobs.get(k), status: "running", startedAt: new Date().toISOString() });
  } } });
  const res = await startFn(t.deps)(authed("/api/jobs", { method: "POST", body: turn() }), PROD());
  assert.equal(res.status, 202);
  const { jobId } = await res.json();
  assert.equal(t.blobs.get(keys.job(jobId)).status, "running");
  assert.equal(t.blobs.get(keys.jobsDay()).value, 1);
  assert.equal(t.blobs.get(keys.jobMinutes()).value, L.JOB_RESERVE_MINUTES);
});

test("jobs-start: a failed trigger marks the job failed and refunds the counters", async () => {
  const t = setup({ gh: { trigger: 500 } });
  const res = await startFn(t.deps)(authed("/api/jobs", { method: "POST", body: turn() }), PROD());
  assert.equal(res.status, 503);
  assert.equal(t.blobs.get(keys.jobsDay()).value, 0);
  assert.equal(t.blobs.get(keys.jobMinutes()).value, 0);
});

// ---- background function ------------------------------------------------------------
async function queued(t, { agent = "qa-engineer", text = "Update the docs", createdAt = new Date().toISOString() } = {}) {
  const jobId = "fedcba9876543210fedcba9876543210";
  t.blobs.put(keys.job(jobId), { status: "queued", userId: "x", createdAt, request: turn(text, agent) });
  t.blobs.put(keys.jobMinutes(new Date(createdAt)), { value: L.JOB_RESERVE_MINUTES });
  return { jobId, sig: signJob(ENV.JOB_TRIGGER_SECRET, jobId, createdAt) };
}
const trigger = (body) =>
  new Request("https://site.example/.netlify/functions/agent-job-background", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("background: refuses forged, oversized, malformed and non-production triggers with no side effects", async () => {
  const t = setup();
  const { jobId, sig } = await queued(t);
  const before = t.blobs.writes();
  const run = (body, ctx = PROD()) => bgFn(t.deps)(trigger(body), ctx);
  assert.equal((await run({ jobId, sig: "0".repeat(64) })).status, 403);
  assert.equal((await run({ jobId, sig: signJob("b".repeat(64), jobId, t.blobs.get(keys.job(jobId)).createdAt) })).status, 403);
  assert.equal((await run({ jobId, sig }, { deploy: { context: "branch-deploy" } })).status, 503);
  assert.equal((await run(JSON.stringify({ jobId, sig, pad: "x".repeat(1100) }))).status, 413);
  assert.equal((await run({ jobId: "../x", sig })).status, 400);
  assert.equal((await run({ jobId, sig: "zz" })).status, 400);
  assert.equal((await run("nope")).status, 400);
  assert.equal((await run({ jobId: "a".repeat(32), sig })).status, 404);
  const noSecret = await bgFn({ ...t.deps, env: { ...ENV, JOB_TRIGGER_SECRET: "" } })(trigger({ jobId, sig }), PROD());
  assert.equal(noSecret.status, 503);
  assert.equal(t.blobs.writes(), before, "no writes");
  assert.equal(t.claudeApi.requests.length, 0, "no Claude call");
  assert.equal(t.github.calls.length, 0, "no GitHub call");
});

test("background: a job older than 5 minutes is not run", async () => {
  const t = setup();
  const { jobId, sig } = await queued(t, { createdAt: new Date(Date.now() - 6 * 60_000).toISOString() });
  const before = t.blobs.writes();
  const res = await bgFn(t.deps)(trigger({ jobId, sig }), PROD());
  assert.equal(res.status, 410);
  assert.equal(t.blobs.writes(), before);
  assert.equal(t.claudeApi.requests.length, 0);
});

test("background: tool loop reads files, stores one proposal with a server diff, finishes once", async () => {
  const files = { "docs/notes.md": "one\ntwo\n", "public/index.html": "<p>x</p>\n" };
  const script = [
    { tools: [{ name: "list_files", input: { dir: "docs" } }, { name: "read_file", input: { path: "docs/notes.md" } }] },
    { text: "Proposing.", tools: [{ name: "propose_change", input: { summary: "Add a line to the notes.", files: [{ path: "docs/notes.md", action: "write", content: "one\ntwo\nthree\n" }] } }] },
    { text: "Done: added a line.", stop: "end_turn" },
  ];
  const t = setup({ gh: { files }, script });
  const { jobId, sig } = await queued(t);
  const res = await bgFn(t.deps)(trigger({ jobId, sig }), PROD());
  assert.equal(res.status, 200);

  const reqs = t.claudeApi.requests.map((r) => r.body);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[0].model, "claude-sonnet-5-5");
  assert.deepEqual(reqs[0].tool_choice, { type: "auto" });
  assert.deepEqual(reqs[0].output_config, { effort: "high" });
  assert.deepEqual(reqs[0].tools.map((x) => [x.name, x.strict]), [["read_file", true], ["list_files", true], ["propose_change", true]]);
  const results = reqs[1].messages.at(-1).content;
  assert.equal(results.length, 2, "all tool results in one user message");
  assert.match(results[0].content, /<untrusted-[0-9a-f]{16} source="folder docs">\nnotes\.md\n/);
  assert.match(results[1].content, /source="file docs\/notes\.md">\none\ntwo\n/);

  const job = t.blobs.get(keys.job(jobId));
  assert.equal(job.status, "done");
  assert.equal(job.reply, "Done: added a line.");
  const p = t.blobs.get(keys.proposal(job.proposalId));
  assert.equal(p.status, "pending");
  assert.equal(p.baseSha, SHA1);
  assert.equal(p.files[0].content, "one\ntwo\nthree\n");
  assert.deepEqual(p.files[0].hunks[0].lines.at(-1), { op: "+", text: "three" });
  assert.equal(t.blobs.get(keys.jobMinutes()).value, 1, "unused minutes refunded");
  assert.equal(t.github.writes().length, 0, "the job never writes to GitHub");

  // A Netlify retry of the same trigger never calls Claude again.
  const again = await bgFn(t.deps)(trigger({ jobId, sig }), PROD());
  assert.equal(again.status, 409);
  assert.equal(t.claudeApi.requests.length, 3);
});

test("background: a retry of a running job is marked failed, not re-run", async () => {
  const t = setup();
  const { jobId, sig } = await queued(t);
  const k = keys.job(jobId);
  t.blobs.put(k, { ...t.blobs.get(k), status: "running", startedAt: new Date().toISOString() });
  const res = await bgFn(t.deps)(trigger({ jobId, sig }), PROD());
  assert.equal(res.status, 409);
  assert.equal(t.blobs.get(k).status, "failed");
  assert.equal(t.claudeApi.requests.length, 0);
});

test("background: protected paths are refused at the tool, no proposal is stored", async () => {
  const script = [
    { tools: [{ name: "propose_change", input: { summary: "x", files: [{ path: "public/agents/agents.mjs", action: "write", content: "x" }] } }] },
    { text: "I can't change that file.", stop: "end_turn" },
  ];
  const t = setup({ script });
  const { jobId, sig } = await queued(t);
  await bgFn(t.deps)(trigger({ jobId, sig }), PROD());
  const result = t.claudeApi.requests[1].body.messages.at(-1).content[0];
  assert.equal(result.is_error, true);
  assert.match(result.content, /denied path/);
  assert.equal(t.blobs.get(keys.job(jobId)).proposalId, null);
  assert.ok(![...t.blobs.data.keys()].some((k) => k.startsWith("proposals/")));
});

test("background: refusal and max_tokens fail the job; the answer is not used", async () => {
  for (const stop of ["refusal", "max_tokens"]) {
    const t = setup({ script: [{ text: "partial", stop }] });
    const { jobId, sig } = await queued(t);
    await bgFn(t.deps)(trigger({ jobId, sig }), PROD());
    const job = t.blobs.get(keys.job(jobId));
    assert.equal(job.status, "failed");
    assert.equal(job.reply, null);
    assert.equal(job.error.code, stop);
  }
});

// ---- job status ---------------------------------------------------------------------
test("jobs-status: running shows time; a finished result is returned once, then deleted", async () => {
  const t = setup();
  const k = keys.job(ID);
  t.blobs.put(k, { status: "running", createdAt: new Date().toISOString(), startedAt: new Date(Date.now() - 12_000).toISOString(), request: turn() });
  let res = await statusFn(t.deps)(authed(`/api/jobs/${ID}`), PROD({ id: ID }));
  let body = await res.json();
  assert.equal(body.status, "running");
  assert.ok(body.elapsedSeconds >= 11);
  t.blobs.put(k, { status: "done", createdAt: new Date().toISOString(), reply: "ok", proposalId: null, request: turn() });
  body = await (await statusFn(t.deps)(authed(`/api/jobs/${ID}`), PROD({ id: ID }))).json();
  assert.deepEqual(body, { status: "done", reply: "ok", proposalId: null, error: null });
  assert.equal(t.blobs.get(k), undefined, "deleted once read");
  res = await statusFn(t.deps)(authed(`/api/jobs/${ID}`), PROD({ id: ID }));
  assert.equal(res.status, 404);
  assert.equal((await res.json()).status, "expired");
});

test("jobs-status: bad id is a 400 before any store lookup", async () => {
  const t = setup();
  const res = await statusFn(t.deps)(authed("/api/jobs/x"), PROD({ id: "../counters" }));
  assert.equal(res.status, 400);
});

// ---- proposals + approve ---------------------------------------------------------------
function storedProposal(t, over = {}) {
  const p = {
    id: ID,
    jobId: "f".repeat(32),
    agent: "qa-engineer",
    summary: "Fix the footer text.\nMore detail.",
    baseSha: SHA1,
    createdAt: new Date().toISOString(),
    status: "pending",
    files: [
      { path: "public/index.html", action: "write", change: "changed", content: "<p>new</p>\n", hunks: [{ oldStart: 1, newStart: 1, lines: [{ op: "-", text: "<p>old</p>" }, { op: "+", text: "<p>new</p>" }] }] },
      { path: "docs/old.md", action: "delete", change: "deleted", content: null, hunks: [] },
    ],
    ...over,
  };
  t.blobs.put(keys.proposal(ID), p);
  return p;
}
const approveReq = (body = { proposalId: ID }) => authed("/api/approve", { method: "POST", body });

test("proposals: GET returns the server diff and approval count; DELETE rejects", async () => {
  const t = setup();
  storedProposal(t);
  t.blobs.put(keys.approvals(), { value: 3 });
  const view = await (await proposalsFn(t.deps)(authed(`/api/proposals/${ID}`), PROD({ id: ID }))).json();
  assert.deepEqual(view.approvals, { used: 3, cap: 12 });
  assert.equal(view.files[0].hunks[0].lines[1].text, "<p>new</p>");
  assert.deepEqual(view.refused, []);
  assert.equal(view.files[0].content, undefined, "content is shown only as the diff");
  const del = await proposalsFn(t.deps)(authed(`/api/proposals/${ID}`, { method: "DELETE" }), PROD({ id: ID }));
  assert.equal(del.status, 200);
  assert.equal(t.blobs.get(keys.proposal(ID)).status, "rejected");
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 409);
});

test("approve: one atomic commit of the stored content, force false, base checked", async () => {
  const t = setup();
  storedProposal(t);
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.commit.shortSha, "ccccccc");
  assert.deepEqual(body.approvals, { used: 1, cap: 12 });
  const seq = t.github.calls.map((c) => `${c.method} ${c.url.replace("https://api.github.com/repos/test-owner/test-repo", "")}`);
  assert.deepEqual(seq, ["GET /git/ref/heads/main", `GET /git/commits/${SHA1}`, "POST /git/trees", "POST /git/commits", "PATCH /git/refs/heads/main"]);
  const tree = t.github.calls[2].body;
  assert.equal(tree.base_tree, "t".repeat(40));
  assert.deepEqual(tree.tree, [
    { path: "public/index.html", mode: "100644", type: "blob", content: "<p>new</p>\n" },
    { path: "docs/old.md", mode: "100644", type: "blob", sha: null },
  ]);
  assert.deepEqual(t.github.calls[3].body.parents, [SHA1]);
  assert.match(t.github.calls[3].body.message, /^Agents page: Fix the footer text\.\n\nApproved proposal 0123456789abcdef0123456789abcdef/);
  assert.equal(t.github.calls[4].body.force, false);
  assert.equal(t.github.calls[0].headers["X-GitHub-Api-Version"], "2026-03-10");
  assert.equal(t.blobs.get(keys.proposal(ID)).status, "approved");
  // A second Approve of the same proposal is refused.
  const again = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(again.status, 409);
  assert.equal(t.github.writes().length, 3);
});

test("approve: the browser can't send content, only the id", async () => {
  const t = setup();
  storedProposal(t);
  for (const body of [{ proposalId: ID, files: [{ path: "public/x.html", content: "evil" }] }, { proposalId: "nope" }, {}]) {
    const res = await approveFn(t.deps)(approveReq(body), PROD());
    assert.equal(res.status, 400);
  }
  assert.equal(t.github.calls.length, 0);
});

test("approve: main moved since the diff was shown -> 409, nothing written, cap refunded", async () => {
  const t = setup({ gh: { head: SHA2 } });
  storedProposal(t);
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /site changed since this proposal/);
  assert.equal(t.github.writes().length, 0);
  assert.equal(t.blobs.get(keys.approvals()).value, 0);
  assert.equal(t.blobs.get(keys.proposal(ID)).status, "stale");
});

test("approve: main moves during the commit -> ref update refused (force false) -> 409", async () => {
  const t = setup({ gh: { patchStatus: 422 } });
  storedProposal(t);
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 409);
  assert.equal(t.blobs.get(keys.approvals()).value, 0);
});

test("approve: the ref update answered 500 but happened -> success, count kept (S2)", async () => {
  const t = setup({ gh: { patchStatus: 500, patchApplies: true } });
  storedProposal(t);
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 200);
  assert.equal(t.blobs.get(keys.proposal(ID)).status, "approved");
  assert.equal(t.blobs.get(keys.approvals()).value, 1);
});

test("approve: unknown outcome -> 504 'couldn't confirm', then recovered from main after 2 min (G2)", async () => {
  for (const [headAfter, expect, count] of [["c".repeat(40), "approved", 1], [SHA1, "pending", 0]]) {
    const t = setup({ gh: { patchStatus: 500, headAfterPatch: SHA2 } });
    storedProposal(t);
    const res = await approveFn(t.deps)(approveReq(), PROD());
    assert.equal(res.status, 504);
    assert.match((await res.json()).error, /Couldn't confirm the result/);
    const p = t.blobs.get(keys.proposal(ID));
    assert.equal(p.status, "approving");
    assert.equal(p.pendingCommit, "c".repeat(40));
    assert.equal(t.blobs.get(keys.approvals()).value, 1, "count kept while unknown");
    // Too early: nothing changes.
    await proposalsFn(t.deps)(authed(`/api/proposals/${ID}`), PROD({ id: ID }));
    assert.equal(t.blobs.get(keys.proposal(ID)).status, "approving");
    // After 2 minutes the next GET looks at main.
    t.github.state.head = headAfter;
    const k = keys.proposal(ID);
    t.blobs.put(k, { ...t.blobs.get(k), approvingAt: new Date(Date.now() - L.APPROVE_STALE_MS - 1000).toISOString() });
    const view = await (await proposalsFn(t.deps)(authed(`/api/proposals/${ID}`), PROD({ id: ID }))).json();
    assert.equal(view.status, expect);
    assert.equal(t.blobs.get(keys.approvals()).value, count);
  }
});

test("approve: one ~20 s budget from request start covers every GitHub call (G2)", async () => {
  const t = setup();
  storedProposal(t);
  t.deps.now = () => Date.now() + L.APPROVE_BUDGET_MS + 1;
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 503);
  assert.equal(t.github.calls.length, 0, "no call starts after the budget");
  assert.equal(t.blobs.get(keys.proposal(ID)).status, "pending");
  assert.equal(t.blobs.get(keys.approvals()).value, 0);
});

test("approve: commit message drops skip-CI/deploy tokens and control characters (S4)", async () => {
  const t = setup();
  storedProposal(t, { summary: "Fix [skip ci] footer [ci skip] [skip netlify] [SKIP  CI] skip-checks: true\u0007 now", agent: "qa-engineer\r\n[skip ci]" });
  await approveFn(t.deps)(approveReq(), PROD());
  const msg = t.github.calls.find((c) => c.url.endsWith("/git/commits") && c.method === "POST").body.message;
  assert.doesNotMatch(msg, /skip|\[ci|[\u0000-\u0009\u000b-\u001f]/i);
  assert.match(msg, /^Agents page: Fix footer now\n\nApproved proposal [0-9a-f]{32} by agent qa-engineer\.$/);
});

test("approve: a GitHub outage leaves the proposal pending and refunds the cap", async () => {
  const t = setup({ gh: { patchStatus: 500 } });
  storedProposal(t);
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 503);
  assert.equal(t.blobs.get(keys.proposal(ID)).status, "pending");
  assert.equal(t.blobs.get(keys.approvals()).value, 0);
});

test("approve: 12 in total; the 13th is a 429 with no GitHub call (D46)", async () => {
  const t = setup();
  storedProposal(t);
  t.blobs.put(keys.approvals(), { value: 12 });
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 429);
  assert.match((await res.json()).error, /All 12 approvals are used/);
  assert.equal(t.github.calls.length, 0);
  assert.equal(t.blobs.get(keys.proposal(ID)).status, "pending");
});

test("approve: a stored proposal with a protected or denied path is refused (re-checked at Approve)", async () => {
  for (const path of ["public/agents/agents.mjs", "Public/Vendor/x.js", "netlify/lib/limits.mjs", ".github/workflows/x.yml", "public", "public/js/CONFIG.mjs"]) {
    const t = setup();
    storedProposal(t, { files: [{ path, action: "write", change: "new", content: "x", hunks: [] }] });
    const res = await approveFn(t.deps)(approveReq(), PROD());
    assert.equal(res.status, 422, path);
    assert.equal(t.github.calls.length, 0, path);
    assert.equal(t.blobs.get(keys.approvals()), undefined, path);
  }
});

test("approve: a proposal with no files is refused with its own message", async () => {
  const t = setup();
  storedProposal(t, { files: [] });
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 422);
  assert.match((await res.json()).error, /no files/);
  assert.equal(t.blobs.get(keys.approvals()), undefined);
});

test("approve: missing GitHub config fails closed", async () => {
  const t = setup({ env: { ...ENV, GITHUB_TOKEN: "" } });
  storedProposal(t);
  const res = await approveFn(t.deps)(approveReq(), PROD());
  assert.equal(res.status, 503);
  assert.equal(t.github.calls.length, 0);
});

// ---- the real SDK against a fake Anthropic server (local only) -------------
// CI has no node_modules, so these run only where @anthropic-ai/sdk is installed.
const HAVE_SDK = await sdkAvailable();

async function withSdk(script, extra = {}) {
  const t = setup({ extra });
  const api = fakeAnthropic(script);
  t.deps.claude = await makeClaude(ENV, { fetchImpl: api.fetchImpl, maxRetries: 2 });
  return { t, api };
}

test("SDK: streamed SSE reply parsed by the real SDK, request shape as sent on the wire", { skip: !HAVE_SDK && "no node_modules" }, async () => {
  const { t, api } = await withSdk([{ text: ["Hel", "lo"], stop: "end_turn" }]);
  const lines = await readNdjson(await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD()));
  assert.deepEqual(lines, [{ type: "text", text: "Hel" }, { type: "text", text: "lo" }, { type: "done" }]);
  const { body, url } = api.requests[0];
  assert.equal(url, "https://api.anthropic.com/v1/messages");
  assert.equal(body.stream, true);
  assert.deepEqual(body.output_config, { effort: "low" });
  assert.equal(body.thinking, undefined);
});

test("SDK: 429 is retried with backoff, then succeeds", { skip: !HAVE_SDK && "no node_modules" }, async () => {
  const { t, api } = await withSdk([{ status: 429, message: "rate limited" }, { text: "ok", stop: "end_turn" }]);
  const lines = await readNdjson(await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD()));
  assert.equal(api.requests.length, 2);
  assert.deepEqual(lines.at(-1), { type: "done" });
});

test("SDK: a persistent 429 shows the API's own text; deadline abort maps to 'deadline'", { skip: !HAVE_SDK && "no node_modules" }, async () => {
  let { t } = await withSdk([{ status: 429, message: "per-minute rate limit", retry: false }]);
  let lines = await readNdjson(await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD()));
  assert.equal(lines.at(-1).code, "upstream_rate_limit");
  assert.match(lines.at(-1).message, /per-minute rate limit/);
  ({ t } = await withSdk([{ hang: true }], { chatDeadlineMs: 300, chatMinRemainingMs: 0 }));
  lines = await readNdjson(await chatFn(t.deps)(authed("/api/chat", { method: "POST", body: turn() }), PROD()));
  assert.equal(lines.at(-1).code, "deadline");
});

test("SDK: tool loop round-trips tool_use and tool_result through the real SDK", { skip: !HAVE_SDK && "no node_modules" }, async () => {
  const script = [
    { tools: [{ name: "read_file", input: { path: "docs/notes.md" } }] },
    { text: "Read it.", stop: "end_turn" },
  ];
  const t = setup({ gh: { files: { "docs/notes.md": "one\n" } } });
  const api = fakeAnthropic(script);
  t.deps.claude = await makeClaude(ENV, { fetchImpl: api.fetchImpl, maxRetries: 0 });
  const { jobId, sig } = await queued(t);
  await bgFn(t.deps)(trigger({ jobId, sig }), PROD());
  assert.equal(t.blobs.get(keys.job(jobId)).reply, "Read it.");
  const result = api.requests[1].body.messages.at(-1).content[0];
  assert.equal(result.tool_use_id, "toolu_0");
  assert.match(result.content, /one/);
});
