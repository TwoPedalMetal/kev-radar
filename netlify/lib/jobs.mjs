// Background jobs (D32, D36, docs/06 § 3): long agent turns with tools.
// jobs-start stores the request and triggers agent-job-background with only
// {jobId, sig}; the background function verifies the signature, claims the
// job once (compare-and-swap) and runs the tool loop with a 10-minute
// deadline. A Netlify retry of a running job marks it failed, never re-runs.
import { createHmac } from "node:crypto";
import { buildSystemPrompt, findRoot, loadAgents } from "./manifest.mjs";
import { apiErrorInfo, buildTurn, cachedSystem, makeClaude, usableText } from "./claude.mjs";
import { makeGitHub, readGitHubConfig } from "./github.mjs";
import { checkReadPath } from "./paths.mjs";
import { wrapUntrusted } from "./untrusted.mjs";
import { buildProposal, ProposalError, storeProposal } from "./proposals.mjs";
import { bumpCounter, keys } from "./store.mjs";
import {
  JOB_DEADLINE_MS,
  JOB_EFFORT,
  JOB_MAX_AGE_QUEUED_MS,
  JOB_MAX_TOKENS,
  JOB_MAX_TOOL_ROUNDS,
  JOB_MINUTES_PER_MONTH,
  JOB_RESERVE_MINUTES,
  LIST_FILES_MAX,
  READ_FILE_MAX_BYTES,
} from "./limits.mjs";

export const SIG_RE = /^[0-9a-f]{64}$/;

export function signJob(secret, jobId, createdAt) {
  return createHmac("sha256", secret).update(`${jobId}.${createdAt}`).digest("hex");
}

export const TOOLS = [
  {
    name: "read_file",
    description: "Read one text file from the KEV Radar repository at the task's fixed commit of main. Returns the content wrapped as untrusted data.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { path: { type: "string", description: "Repository-relative path, e.g. public/index.html" } },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "list_files",
    description: "List the files and folders directly inside one folder of the repository. Use an empty string for the repository root.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { dir: { type: "string", description: "Repository-relative folder, or empty for the root" } },
      required: ["dir"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_change",
    description:
      "Store one proposed change for the owner to review as a diff. It does not commit. Each file is its complete new content (action write) or a deletion (action delete, content empty). Allowed paths: public/** except the protected Agents-page files, docs/**, test/**, README.md.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "Two or three sentences: what changes and why" },
        files: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              action: { type: "string", enum: ["write", "delete"] },
              content: { type: "string" },
            },
            required: ["path", "action", "content"],
            additionalProperties: false,
          },
        },
      },
      required: ["summary", "files"],
      additionalProperties: false,
    },
  },
];

// Strict tool schemas are enforced by the API; checked again here because
// code consumes them: exactly one string field, nothing else.
class ToolInputError extends Error {}
function oneString(input, key) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ToolInputError();
  const ks = Object.keys(input);
  if (ks.length !== 1 || ks[0] !== key || typeof input[key] !== "string") throw new ToolInputError();
  return input[key];
}

// Runs the tools for one job. Every result that carries repository text is
// wrapped as untrusted data.
export function makeToolbox({ gh, baseSha, store, agent, jobId }) {
  let tree = null;
  let proposalId = null;
  const files = new Map();
  const read = async (path) => {
    if (!files.has(path)) files.set(path, await gh.readFile(path, baseSha, READ_FILE_MAX_BYTES));
    return files.get(path);
  };
  const tools = {
    async read_file(input) {
      const path = oneString(input, "path");
      const reason = checkReadPath(path);
      if (reason || path === "") return { error: `Refused: ${reason ?? "a file path is needed"}.` };
      const r = await read(path);
      if (r === null) return { error: "No such file." };
      if (r.notFile) return { error: "That is a folder; use list_files." };
      if (r.tooLarge) return { error: `File too large to read here (over ${READ_FILE_MAX_BYTES} bytes).` };
      if (r.binary) return { error: "Binary file; not readable here." };
      const w = wrapUntrusted(`file ${path}`, r.text);
      return { text: `${w.instruction}\n${w.block}` };
    },
    async list_files(input) {
      const dir = oneString(input, "dir");
      const reason = checkReadPath(dir);
      if (reason) return { error: `Refused: ${reason}.` };
      tree ??= await gh.listAll(baseSha);
      const prefix = dir === "" ? "" : `${dir}/`;
      const entries = new Set();
      for (const p of tree) {
        if (!p.startsWith(prefix) || /(^|\/)\.git(\/|$)/i.test(p)) continue;
        const rest = p.slice(prefix.length);
        const i = rest.indexOf("/");
        entries.add(i === -1 ? rest : `${rest.slice(0, i)}/`);
      }
      if (entries.size === 0) return { error: "No such folder, or it is empty." };
      const list = [...entries].sort().slice(0, LIST_FILES_MAX);
      const w = wrapUntrusted(`folder ${dir || "/"}`, list.join("\n"));
      return { text: `${w.instruction}\n${w.block}` };
    },
    async propose_change(input) {
      if (proposalId) return { error: "A proposal was already stored for this task. Only one per task." };
      try {
        const p = await buildProposal(input, { readFile: read, baseSha, agent, jobId });
        proposalId = await storeProposal(store, p);
        return { text: `Proposal stored (${p.files.length} file(s)). The owner will review the diff and decide. Now give a short summary.` };
      } catch (e) {
        if (e instanceof ProposalError) return { error: e.message };
        throw e;
      }
    },
  };
  return { tools, proposalId: () => proposalId };
}

// The tool loop. Returns { ok, reply, proposalId } or { ok: false, code, message }.
export async function runAgentTurn({ client, agent, system, request, toolbox, signal }) {
  const messages = buildTurn(request.messages);
  for (let round = 0; round < JOB_MAX_TOOL_ROUNDS; round++) {
    const stream = client.messages.stream(
      {
        model: agent.model,
        max_tokens: JOB_MAX_TOKENS,
        system: cachedSystem(system),
        tools: TOOLS,
        tool_choice: { type: "auto" },
        messages,
        output_config: { effort: JOB_EFFORT },
      },
      { signal },
    );
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "tool_use") {
      const results = [];
      for (const block of msg.content.filter((b) => b.type === "tool_use")) {
        const fn = toolbox.tools[block.name];
        let r;
        try {
          r = fn ? await fn(block.input) : { error: "Unknown tool." };
        } catch (e) {
          r = { error: e instanceof ToolInputError ? "Input doesn't match the tool schema." : "The tool failed." };
        }
        results.push({ type: "tool_result", tool_use_id: block.id, content: r.error ?? r.text, ...(r.error ? { is_error: true } : {}) });
      }
      messages.push({ role: "assistant", content: msg.content }, { role: "user", content: results });
      continue;
    }
    // refusal / max_tokens: never use the answer (a proposal may already be
    // stored from an earlier round; it still needs the owner's review).
    const u = usableText(msg);
    if (!u.ok) return { ok: false, code: u.code, message: u.message, proposalId: toolbox.proposalId() };
    return { ok: true, reply: u.text, proposalId: toolbox.proposalId() };
  }
  return { ok: false, code: "too_many_rounds", message: "The agent used too many tool calls.", proposalId: toolbox.proposalId() };
}

// After the trigger's signature was verified: check state, claim, run, record.
// `rec` is the strong read { data, etag } the signature was checked against.
export async function processJob({ store, jobId, rec, env, deps = {}, now = () => Date.now() }) {
  const job = rec.data;
  const key = keys.job(jobId);
  if (job.status === "running") {
    // A Netlify retry (or replay) of a job that already started: fail it.
    await store.swap(key, { ...job, status: "failed", error: { code: "interrupted", message: "The job was interrupted" }, finishedAt: new Date(now()).toISOString() }, rec.etag);
    return { status: 409, outcome: "retry_failed" };
  }
  if (job.status !== "queued") return { status: 409, outcome: "not_queued" };
  const created = Date.parse(job.createdAt);
  if (!Number.isFinite(created) || now() - created > JOB_MAX_AGE_QUEUED_MS || now() < created - 60_000) {
    return { status: 410, outcome: "too_old" };
  }
  const started = now();
  const running = { ...job, status: "running", startedAt: new Date(started).toISOString() };
  if (!(await store.swap(key, running, rec.etag))) return { status: 409, outcome: "lost_claim" };

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), deps.jobDeadlineMs ?? JOB_DEADLINE_MS);
  let result;
  try {
    const root = deps.root ?? findRoot();
    const agents = await loadAgents(root);
    const agent = agents.find((a) => a.name === job.request.agent);
    if (!agent) throw Object.assign(new Error("agent"), { safe: "That agent no longer exists." });
    const gh = makeGitHub(readGitHubConfig(env), { fetchImpl: deps.fetch });
    const baseSha = await gh.headSha();
    const toolbox = makeToolbox({ gh, baseSha, store, agent: agent.name, jobId });
    const system = await buildSystemPrompt(root, agent, { mode: "job" });
    const client = deps.claude ?? await makeClaude(env, { fetchImpl: deps.claudeFetch, maxRetries: 3, timeoutMs: 9 * 60_000 });
    result = await runAgentTurn({ client, agent, system, request: job.request, toolbox, signal: ac.signal });
  } catch (e) {
    const info = e?.safe ? { code: "job", message: e.safe } : e?.name === "GitHubError" || /GitHub/.test(e?.message ?? "") ? { code: "github", message: "Unable to read the repository." } : apiErrorInfo(e);
    result = { ok: false, code: info.code, message: info.message, proposalId: null };
  } finally {
    clearTimeout(timer);
  }

  const finished = now();
  const done = {
    ...running,
    status: result.ok ? "done" : "failed",
    finishedAt: new Date(finished).toISOString(),
    reply: result.ok ? result.reply : null,
    proposalId: result.proposalId ?? null,
    error: result.ok ? null : { code: result.code, message: result.message },
  };
  const cur = await store.read(key);
  if (cur) await store.swap(key, done, cur.etag);
  // D36: refund the unused part of the 10 minutes reserved at job start.
  const used = Math.max(1, Math.ceil((finished - started) / 60_000));
  const refund = JOB_RESERVE_MINUTES - used;
  if (refund > 0) {
    try {
      await bumpCounter(store, keys.jobMinutes(new Date(created)), JOB_MINUTES_PER_MONTH, -refund);
    } catch {
      // a lost refund only makes the cap stricter
    }
  }
  return { status: 200, outcome: done.status };
}
