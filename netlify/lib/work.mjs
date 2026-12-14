// The work each Agents-page function does AFTER its guard passed (the
// function files in netlify/functions/ call requireSuperAdmin first and only
// then one of these). Order inside: config 503 -> input 400 -> caps 429 -> work.
// `deps` lets tests inject fakes: env, getStore, fetch (GitHub and the
// background trigger), claude (an SDK client), root (bundled agent files).
import { buildSystemPrompt, findRoot, isAgentName, loadAgents, publicAgent } from "./manifest.mjs";
import { apiErrorInfo, buildTurn, makeClaude, streamChat, usableText } from "./claude.mjs";
import { cleanCommitText, makeGitHub, readGitHubConfig } from "./github.mjs";
import { checkPath } from "./paths.mjs";
import { cleanConsulted, newId, proposalView } from "./proposals.mjs";
import { bumpCounter, Contention, keys, openStore, readCounter } from "./store.mjs";
import { approveReady, chatReady, jobStartReady, siteOrigin, triggerSecret } from "./env.mjs";
import { signJob } from "./jobs.mjs";
import { badRequest, err, InputError, isId, json, notFound, readJsonBody, unavailable } from "./http.mjs";
import * as L from "./limits.mjs";

const envOf = (deps) => deps.env ?? process.env;
const rootOf = (deps) => (deps.root !== undefined ? deps.root : findRoot());

async function agentsOrNull(deps) {
  try {
    return await loadAgents(rootOf(deps));
  } catch {
    return null;
  }
}

const capMessage = {
  chat: `You've used today's ${L.CHAT_TURNS_PER_DAY} chat turns. Try again tomorrow.`,
  jobs: `You've used today's ${L.JOBS_PER_DAY} background jobs. Try again tomorrow.`,
  minutes: `This month's ${L.JOB_MINUTES_PER_MONTH} background-job minutes are used.`,
  approvals: `All ${L.APPROVALS_TOTAL} approvals are used. No more changes can be published from this page.`,
  team: `You've used today's ${L.TEAM_JOBS_PER_DAY} team runs. Try again tomorrow, or run a single agent.`,
};
const CHAT_TIMEOUT_TEXT = "That took too long. Use Run in background for longer questions.";
// If a refund fails, the counter stays above the real use: the cap is then
// reached sooner than it should be, never later.
const capHit = (which) => err(429, `cap_${which}`, capMessage[which]);

// ---- GET /api/agents --------------------------------------------------------
export async function listAgents(_req, _context, deps = {}) {
  const agents = await agentsOrNull(deps);
  if (!agents) return unavailable("agents_missing", "Agent files are not available.");
  // Numbers for the page's hint and messages, so none is typed in HTML.
  const limits = { jobsPerDay: L.JOBS_PER_DAY, teamJobsPerDay: L.TEAM_JOBS_PER_DAY, consultsMax: L.TEAM_MAX_CONSULTS, teamLead: L.TEAM_LEAD };
  return json(200, { agents: agents.map(publicAgent), limits });
}

// ---- chat / job input -------------------------------------------------------
// { agent, messages: [{ role: "user"|"assistant", text }], mode? }, last from
// the owner. Exact keys; mode is "solo" (default) or "team" (lead only).
const TURN_KEYS = new Set(["agent", "messages", "mode"]);
export function parseTurn(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("body");
  for (const k of Object.keys(body)) if (!TURN_KEYS.has(k)) throw new InputError("key");
  const { agent, messages } = body;
  const mode = body.mode === undefined ? "solo" : body.mode;
  if (mode !== "solo" && mode !== "team") throw new InputError("mode");
  if (!isAgentName(agent)) throw new InputError("agent");
  if (mode === "team" && agent !== L.TEAM_LEAD) throw new InputError("team lead");
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > L.MAX_HISTORY_MESSAGES) throw new InputError("messages");
  let total = 0;
  const clean = messages.map((m) => {
    if (!m || typeof m !== "object" || (m.role !== "user" && m.role !== "assistant")) throw new InputError("role");
    if (typeof m.text !== "string" || m.text.trim() === "" || m.text.length > L.MAX_MESSAGE_CHARS) throw new InputError("text");
    total += m.text.length;
    return { role: m.role, text: m.text };
  });
  if (total > L.MAX_HISTORY_CHARS) throw new InputError("too long");
  if (clean[clean.length - 1].role !== "user") throw new InputError("last");
  return { agent, messages: clean, mode };
}

async function readTurn(req, agents) {
  const body = await readJsonBody(req, L.MAX_BODY_BYTES);
  const turn = parseTurn(body);
  const agent = agents.find((a) => a.name === turn.agent);
  if (!agent) throw new InputError("unknown agent");
  return { turn, agent };
}

// ---- POST /api/chat (streamed NDJSON) ----------------------------------------
// Lines: {"type":"text","text":...}, then {"type":"done"} or
// {"type":"error","code":...,"message":...}.
// t0 is taken by the function file before the guard, so the guard's
// Supabase round trips count against the same 25 s budget (D5).
export async function chat(req, _context, deps = {}, t0 = Date.now()) {
  const now = deps.now ?? Date.now;
  const deadlineMs = deps.chatDeadlineMs ?? L.CHAT_DEADLINE_MS;
  const minLeft = deps.chatMinRemainingMs ?? L.CHAT_MIN_REMAINING_MS;
  const tooLate = () => deadlineMs - (now() - t0) < minLeft;
  const env = envOf(deps);
  if (!chatReady(env)) return unavailable("not_configured", "Agents aren't set up yet.");
  const agents = await agentsOrNull(deps);
  if (!agents) return unavailable("agents_missing", "Agent files are not available.");
  let turn, agent;
  try {
    ({ turn, agent } = await readTurn(req, agents));
    if (turn.mode !== "solo") throw new InputError("chat is solo");
  } catch (e) {
    if (e instanceof InputError) return badRequest("That message can't be sent. Check its length and try again.");
    throw e;
  }
  if (tooLate()) return err(504, "deadline", CHAT_TIMEOUT_TEXT);
  const store = await openStore(deps);
  try {
    const c = await bumpCounter(store, keys.chatDay(), L.CHAT_TURNS_PER_DAY);
    if (!c.ok) return capHit("chat");
  } catch (e) {
    if (e instanceof Contention) return unavailable("busy", "Busy. Try again.");
    throw e;
  }
  const system = await buildSystemPrompt(rootOf(deps), agent, { mode: "chat" });
  const client = deps.claude ?? await makeClaude(env, { fetchImpl: deps.claudeFetch, maxRetries: 2, timeoutMs: L.CHAT_DEADLINE_MS });
  if (tooLate()) return err(504, "deadline", CHAT_TIMEOUT_TEXT);
  const leftMs = deadlineMs - (now() - t0);
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (o) => controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), leftMs);
      try {
        const msg = await streamChat({
          client,
          model: agent.model,
          system,
          messages: buildTurn(turn.messages),
          maxTokens: L.CHAT_MAX_TOKENS,
          effort: L.CHAT_EFFORT,
          signal: ac.signal,
          onText: (t) => send({ type: "text", text: t }),
        });
        const u = usableText(msg);
        send(u.ok ? { type: "done" } : { type: "error", code: u.code, message: u.message });
      } catch (e) {
        const info = ac.signal.aborted ? { code: "deadline", message: CHAT_TIMEOUT_TEXT } : apiErrorInfo(e);
        send({ type: "error", code: info.code, message: info.message });
      } finally {
        clearTimeout(timer);
        controller.close();
      }
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

// ---- POST /api/jobs ------------------------------------------------------------
export async function startJob(req, _context, user, deps = {}) {
  const env = envOf(deps);
  if (!jobStartReady(env)) return unavailable("not_configured", "Agents aren't set up yet.");
  const agents = await agentsOrNull(deps);
  if (!agents) return unavailable("agents_missing", "Agent files are not available.");
  let turn;
  try {
    ({ turn } = await readTurn(req, agents));
  } catch (e) {
    if (e instanceof InputError) return badRequest("That message can't be sent. Check its length and try again.");
    throw e;
  }
  const store = await openStore(deps);
  const now = new Date();
  const team = turn.mode === "team";
  // Order: jobs/day -> team-jobs/day (team only) -> job-minutes; a failure
  // refunds the earlier bumps. After the trigger succeeds nothing is
  // refunded here; the background function refunds unused minutes (S5).
  const bumped = [];
  const undo = async () => {
    for (const [k, cap, by] of bumped.splice(0).reverse()) {
      try {
        await bumpCounter(store, k, cap, -by);
      } catch {
        // see the note above capHit: a lost refund only reaches the cap sooner
      }
    }
  };
  const steps = [
    ["jobs", keys.jobsDay(now), L.JOBS_PER_DAY, 1],
    ...(team ? [["team", keys.teamJobsDay(now), L.TEAM_JOBS_PER_DAY, 1]] : []),
    // D36: reserve the job's full 10 minutes up front; unused minutes are
    // refunded when it ends, so parallel jobs can't overrun the month.
    ["minutes", keys.jobMinutes(now), L.JOB_MINUTES_PER_MONTH, L.JOB_RESERVE_MINUTES],
  ];
  try {
    for (const [which, k, cap, by] of steps) {
      const c = await bumpCounter(store, k, cap, by);
      if (!c.ok) {
        await undo();
        return capHit(which);
      }
      bumped.push([k, cap, by]);
    }
  } catch (e) {
    await undo();
    if (e instanceof Contention) return unavailable("busy", "Busy. Try again.");
    throw e;
  }
  const refund = undo;
  const jobId = newId();
  const createdAt = now.toISOString();
  // Solo jobs store the request exactly as before; team jobs add the mode,
  // which the background function reads from here only (S4).
  const request = team ? turn : { agent: turn.agent, messages: turn.messages };
  const job = { status: "queued", userId: user.id, createdAt, request };
  if (!(await store.create(keys.job(jobId), job))) {
    await refund();
    return unavailable("busy", "Busy. Try again.");
  }
  const sig = signJob(triggerSecret(env), jobId, createdAt);
  const target = `${siteOrigin(env)}/.netlify/functions/agent-job-background`;
  let triggered = false;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), L.TRIGGER_TIMEOUT_MS);
  try {
    const res = await (deps.fetch ?? fetch)(target, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId, sig }),
      signal: ac.signal,
    });
    triggered = res.status === 202 || res.ok;
  } catch {
    triggered = false;
  } finally {
    clearTimeout(t);
  }
  if (!triggered) {
    // The trigger may have reached the function even though we saw an error
    // (e.g. a timeout). Only a job that is still queued is failed and
    // refunded; one that started is left to finish and be polled.
    const cur = await store.read(keys.job(jobId));
    if (cur?.data?.status === "queued") {
      const failed = { ...cur.data, status: "failed", error: { code: "trigger", message: "The job couldn't start." } };
      if (await store.swap(keys.job(jobId), failed, cur.etag)) {
        await refund();
        return unavailable("trigger", "The job couldn't start. Try again.");
      }
    }
  }
  return json(202, { jobId, status: "queued" });
}

// ---- GET /api/jobs/:id ---------------------------------------------------------
export async function jobStatus(_req, context, deps = {}) {
  const id = context?.params?.id;
  if (!isId(id)) return badRequest("Bad job id.");
  const store = await openStore(deps);
  const key = keys.job(id);
  const rec = await store.read(key);
  if (!rec) return json(404, { status: "expired" });
  const job = rec.data;
  const nowMs = (deps.now ?? Date.now)();
  const created = Date.parse(job.createdAt);
  const started = Date.parse(job.startedAt ?? "");
  const elapsed = Math.max(0, Math.round((nowMs - (Number.isFinite(started) ? started : created)) / 1000));
  const expired =
    (job.status === "queued" && nowMs - created > L.JOB_MAX_AGE_QUEUED_MS) ||
    (job.status === "running" && Number.isFinite(started) && nowMs - started > L.JOB_STALE_MS);
  if (expired) {
    await store.remove(key);
    return json(200, { status: "expired" });
  }
  const team = job.request?.mode === "team";
  if (job.status === "done" || job.status === "failed") {
    // The result is returned once, then deleted (docs/06 § 3).
    await store.remove(key);
    return json(200, {
      status: job.status,
      reply: job.reply ?? null,
      proposalId: job.proposalId ?? null,
      error: job.error ? { code: String(job.error.code ?? "failed"), message: String(job.error.message ?? "") } : null,
      ...(team ? { mode: "team", progress: progressView(job.progress), consulted: cleanConsulted(job.consulted), usage: usageView(job.usage) } : {}),
    });
  }
  if (team && job.status === "running") return json(200, { status: job.status, elapsedSeconds: elapsed, mode: "team", progress: progressView(job.progress) });
  return json(200, { status: job.status, elapsedSeconds: elapsed });
}

// Fixed server-built strings only; the newest TEAM_PROGRESS_RETURNED.
const nonNegInt = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
function progressView(p) {
  const steps = (Array.isArray(p?.steps) ? p.steps : [])
    .map((s) => s?.text)
    .filter((t) => typeof t === "string" && t.length > 0 && t.length <= 120)
    .slice(-L.TEAM_PROGRESS_RETURNED);
  return { steps, consultsUsed: nonNegInt(p?.consultsUsed), consultsMax: nonNegInt(p?.consultsMax) || L.TEAM_MAX_CONSULTS, capReached: p?.capReached === true };
}
const usageView = (u) => ({ input: nonNegInt(u?.input), output: nonNegInt(u?.output), cacheRead: nonNegInt(u?.cacheRead), cacheWrite: nonNegInt(u?.cacheWrite) });

// ---- Approve recovery (G2) ---------------------------------------------------
// An Approve that was cut off (timeout, lost response) leaves the proposal
// "approving". After APPROVE_STALE_MS it is resolved on the next GET or
// Approve by looking at main: our commit -> approved (the count stays);
// still the base -> pending (count refunded); anything else -> stale.
async function recoverApproving(store, rec, gh, nowMs) {
  const p = rec.data;
  const since = Date.parse(p.approvingAt ?? "");
  if (p.status !== "approving" || !(nowMs - since > L.APPROVE_STALE_MS)) return rec;
  let head;
  try {
    head = await gh.headSha();
  } catch {
    return rec; // can't tell yet; try again later
  }
  let next;
  if (p.pendingCommit && head === p.pendingCommit) next = { ...p, status: "approved", commit: { sha: head, url: null } };
  else if (head === p.baseSha) next = { ...p, status: "pending" };
  else next = { ...p, status: "stale" };
  const key = keys.proposal(p.id);
  if (!(await store.swap(key, next, rec.etag))) return (await store.read(key)) ?? rec;
  if (next.status === "pending") {
    try {
      await bumpCounter(store, keys.approvals(), L.APPROVALS_TOTAL, -1);
    } catch {
      // see the note above capHit
    }
  }
  return (await store.read(key)) ?? rec;
}

const ghFor = (env, deps, deadline) => {
  const cfg = readGitHubConfig(env);
  return cfg ? makeGitHub(cfg, { fetchImpl: deps.fetch, deadline, now: deps.now ?? Date.now }) : null;
};

const NOT_OPEN = "This proposal was already approved or rejected.";

// ---- GET / DELETE /api/proposals/:id ----------------------------------------
export async function proposal(req, context, deps = {}, t0 = Date.now()) {
  const id = context?.params?.id;
  if (!isId(id)) return badRequest("Bad proposal id.");
  const store = await openStore(deps);
  let rec = await store.read(keys.proposal(id));
  if (!rec) return notFound();
  const gh = ghFor(envOf(deps), deps, t0 + L.APPROVE_BUDGET_MS);
  if (gh) rec = await recoverApproving(store, rec, gh, (deps.now ?? Date.now)());
  if (req.method === "DELETE") {
    if (rec.data.status !== "pending") return err(409, "not_pending", NOT_OPEN);
    const ok = await store.swap(keys.proposal(id), { ...rec.data, status: "rejected", rejectedAt: new Date().toISOString() }, rec.etag);
    if (!ok) return err(409, "busy", "This proposal changed. Reload it.");
    return json(200, { status: "rejected" });
  }
  const used = await readCounter(store, keys.approvals());
  return json(200, proposalView(rec.data, { approvalsUsed: used, approvalsCap: L.APPROVALS_TOTAL }));
}

export function commitMessage(p) {
  const summary = cleanCommitText(String(p.summary ?? "").split("\n")[0], 72) || "Approved change";
  const agent = cleanCommitText(p.agent, 64);
  const consulted = [...new Set(cleanConsulted(p.consulted).map((c) => c.agent))];
  const line = consulted.length ? `\nConsulted: ${cleanCommitText(consulted.join(", "), 400)}.` : "";
  return `Agents page: ${summary}\n\nApproved proposal ${p.id} by agent ${agent}.${line}`;
}

// ---- POST /api/approve { proposalId } --------------------------------------
// docs/04 § 4: fresh auth (the guard, already run), proposal exists and is
// pending (compare-and-swap), every path passes the policy, sizes, Approve
// cap (D46), base unchanged, one atomic commit of the STORED content.
// One ~20 s budget from request start (t0) covers every GitHub call (G2).
export async function approve(req, _context, deps = {}, t0 = Date.now()) {
  const env = envOf(deps);
  if (!approveReady(env)) return unavailable("not_configured", "Agents aren't set up yet.");
  let proposalId;
  try {
    const body = await readJsonBody(req, 1024);
    proposalId = body.proposalId;
    if (!isId(proposalId) || Object.keys(body).length !== 1) throw new InputError("id");
  } catch (e) {
    if (e instanceof InputError) return badRequest("Bad proposal id.");
    throw e;
  }
  const store = await openStore(deps);
  const pkey = keys.proposal(proposalId);
  const gh = ghFor(env, deps, t0 + L.APPROVE_BUDGET_MS);
  let rec = await store.read(pkey);
  if (!rec) return notFound();
  rec = await recoverApproving(store, rec, gh, (deps.now ?? Date.now)());
  const p = rec.data;
  if (p.status !== "pending") return err(409, "not_pending", NOT_OPEN);
  if (!Array.isArray(p.files) || p.files.length === 0) return err(422, "bad_proposal", "This proposal has no files, so there is nothing to approve.");
  const refused = p.files.map((f) => f.path).filter((path) => checkPath(path) !== null);
  if (refused.length) return err(422, "refused_path", `This change touches a protected file (${refused[0]}), so it can't be approved.`);
  if (p.files.length > L.PROPOSAL_MAX_FILES) return err(422, "too_large", "This proposal is too large to approve.");
  let total = 0;
  for (const f of p.files) {
    if (f.action !== "write" && f.action !== "delete") return err(422, "bad_proposal", "This proposal can't be approved.");
    if (f.action === "write") {
      if (typeof f.content !== "string") return err(422, "bad_proposal", "This proposal can't be approved.");
      const n = Buffer.byteLength(f.content, "utf8");
      if (n > L.PROPOSAL_FILE_MAX_BYTES) return err(422, "too_large", "This proposal is too large to approve.");
      total += n;
    }
  }
  if (total > L.PROPOSAL_TOTAL_MAX_BYTES) return err(422, "too_large", "This proposal is too large to approve.");

  // Approve cap (D46): 12 in total, counted before the commit.
  try {
    const c = await bumpCounter(store, keys.approvals(), L.APPROVALS_TOTAL);
    if (!c.ok) return capHit("approvals");
  } catch (e) {
    if (e instanceof Contention) return unavailable("busy", "Busy. Try again.");
    throw e;
  }
  const refundApproval = async () => {
    try {
      await bumpCounter(store, keys.approvals(), L.APPROVALS_TOTAL, -1);
    } catch {
      // see the note above capHit
    }
  };
  // Claim the proposal so a double click or a second tab can't commit twice.
  let claimed = { ...p, status: "approving", approvingAt: new Date((deps.now ?? Date.now)()).toISOString() };
  if (!(await store.swap(pkey, claimed, rec.etag))) {
    await refundApproval();
    return err(409, "not_pending", NOT_OPEN);
  }
  const setStatus = async (data) => {
    const cur = await store.read(pkey);
    if (cur) await store.swap(pkey, data, cur.etag);
  };
  try {
    const c = await gh.commit({
      baseSha: p.baseSha,
      files: p.files.map((f) => ({ path: f.path, action: f.action, content: f.content })),
      message: commitMessage(p),
      onCreated: async (sha) => {
        claimed = { ...claimed, pendingCommit: sha };
        await setStatus(claimed);
      },
    });
    await setStatus({ ...claimed, status: "approved", commit: { sha: c.sha, url: c.url } });
    const used = await readCounter(store, keys.approvals());
    return json(200, { status: "approved", commit: { sha: c.sha, shortSha: c.sha.slice(0, 7), url: c.url }, approvals: { used, cap: L.APPROVALS_TOTAL } });
  } catch (e) {
    if (e?.status === 409) {
      await refundApproval();
      await setStatus({ ...claimed, status: "stale" });
      return err(409, "base_moved", "The site changed since this proposal was made. Nothing was published. Ask the agent to propose it again.");
    }
    if (claimed.pendingCommit && !e?.notApplied) {
      // The ref update may or may not have happened: leave it "approving"
      // so the recovery above settles it from main. Keep the count.
      return err(504, "unconfirmed", "Couldn't confirm the result. Check the repository's commits before trying again.");
    }
    await refundApproval();
    await setStatus({ ...claimed, status: "pending" });
    return unavailable("commit_failed", "Unable to publish. Nothing was changed. Try again, or check the repository.");
  }
}
