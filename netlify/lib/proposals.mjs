// Proposals: built from an agent's propose_change call, stored in Blobs with
// the base commit and a diff computed by our code; shown to the owner as
// text; committed only by the owner's Approve, from the stored content.
import { randomBytes } from "node:crypto";
import { checkPath } from "./paths.mjs";
import { hunks } from "./diff.mjs";
import { keys } from "./store.mjs";
import { isAgentName } from "./manifest.mjs";
import {
  PROPOSAL_FILE_MAX_BYTES,
  PROPOSAL_MAX_FILES,
  PROPOSAL_SUMMARY_MAX,
  PROPOSAL_TOTAL_MAX_BYTES,
  TEAM_MAX_CONSULTS,
} from "./limits.mjs";

export const newId = () => randomBytes(16).toString("hex");

// Same shape as the strict propose_change tool schema. The API enforces it
// (strict: true); checked again here because code consumes it. Plain code,
// no schema library, so it also runs where node_modules is absent (CI).
const isPlain = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const exactKeys = (o, keys) => isPlain(o) && Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

export function parseProposalInput(input) {
  if (!exactKeys(input, ["summary", "files"])) return null;
  const { summary, files } = input;
  if (typeof summary !== "string" || summary.length < 1 || summary.length > PROPOSAL_SUMMARY_MAX) return null;
  if (!Array.isArray(files) || files.length < 1 || files.length > PROPOSAL_MAX_FILES) return null;
  for (const f of files) {
    if (!exactKeys(f, ["path", "action", "content"])) return null;
    if (typeof f.path !== "string" || f.path.length < 1 || f.path.length > 200) return null;
    if (f.action !== "write" && f.action !== "delete") return null;
    if (typeof f.content !== "string") return null;
  }
  return { summary, files: files.map((f) => ({ path: f.path, action: f.action, content: f.content })) };
}

export class ProposalError extends Error {}

// Team jobs: the server's own consult log (manifest names, first names and
// enums, never tool-input text, S6). Anything else is dropped.
const PURPOSES = new Set(["advice", "review"]);
const OUTCOMES = new Set(["answered", "timeout", "cut_off", "failed", "refused"]);
const DISPLAY_RE = /^[A-Za-z][A-Za-z -]{0,40}$/;
export function cleanConsulted(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((c) => c && isAgentName(c.agent) && PURPOSES.has(c.purpose) && OUTCOMES.has(c.outcome))
    .slice(0, TEAM_MAX_CONSULTS)
    .map((c) => ({ agent: c.agent, displayName: DISPLAY_RE.test(c.displayName ?? "") ? c.displayName : c.agent, purpose: c.purpose, outcome: c.outcome }));
}

// S7: anything the owner's browser or `npm test` may run or render counts as
// code (F3, D40). Allow-list of non-code: docs/**, *.md, *.txt; everything
// else (js, mjs, cjs, html, css, svg, xml, json, test/**...) gets a note.
const isNonCode = (path) => /^docs\//i.test(path) || /\.(md|txt)$/i.test(path);
export const REVIEW_WARNING = "The security expert didn't review this change to the site's code, so read the changes below with extra care.";
// An answered review is not an approval: its verdict is model text the server
// doesn't read (Snake #2), so the note says so.
export const REVIEW_ANSWERED_NOTE = "The security expert was asked to review this change. Its verdict isn't checked automatically, so read the summary and the changes below.";
export function reviewWarning(p) {
  if (!Array.isArray(p.files) || p.files.every((f) => isNonCode(String(f.path)))) return null;
  const reviewed = cleanConsulted(p.consulted).some((c) => c.agent === "security-engineer" && c.purpose === "review" && c.outcome === "answered");
  return reviewed ? REVIEW_ANSWERED_NOTE : REVIEW_WARNING;
}

// Checks a proposal and computes its diff against the base commit.
// `readFile(path)` returns { text } | null | { tooLarge | binary | notFile }.
export async function buildProposal(input, { readFile, baseSha, agent, jobId, consulted, now = new Date() }) {
  const parsed = parseProposalInput(input);
  if (!parsed) throw new ProposalError("The proposal doesn't match the propose_change schema.");
  const { summary, files } = parsed;
  const seen = new Set();
  let total = 0;
  const out = [];
  for (const f of files) {
    const reason = checkPath(f.path);
    if (reason) throw new ProposalError(`${f.path}: ${reason}. That path can't be changed from the Agents page.`);
    const lower = f.path.toLowerCase();
    if (seen.has(lower)) throw new ProposalError(`${f.path}: listed twice.`);
    seen.add(lower);
    const bytes = Buffer.byteLength(f.content, "utf8");
    if (f.action === "write") {
      if (bytes > PROPOSAL_FILE_MAX_BYTES) throw new ProposalError(`${f.path}: larger than ${PROPOSAL_FILE_MAX_BYTES} bytes.`);
      if (f.content.includes("\u0000")) throw new ProposalError(`${f.path}: binary content is not allowed.`);
      total += bytes;
    } else if (f.content !== "") {
      throw new ProposalError(`${f.path}: content must be empty for a delete.`);
    }
    const prev = await readFile(f.path);
    if (prev && !("text" in prev)) throw new ProposalError(`${f.path}: the current file is not a small text file, so it can't be changed here.`);
    const before = prev ? prev.text : null;
    if (f.action === "delete" && before === null) throw new ProposalError(`${f.path}: can't delete a file that doesn't exist.`);
    if (f.action === "write" && before === f.content) throw new ProposalError(`${f.path}: no change.`);
    out.push({
      path: f.path,
      action: f.action,
      change: f.action === "delete" ? "deleted" : before === null ? "new" : "changed",
      content: f.action === "write" ? f.content : null,
      hunks: hunks(before, f.action === "write" ? f.content : null),
    });
  }
  if (total > PROPOSAL_TOTAL_MAX_BYTES) throw new ProposalError(`The proposal is larger than ${PROPOSAL_TOTAL_MAX_BYTES} bytes.`);
  const team = Array.isArray(consulted) ? { mode: "team", consulted: cleanConsulted(consulted) } : {};
  return { id: newId(), jobId, agent, summary, baseSha, createdAt: now.toISOString(), status: "pending", files: out, ...team };
}

export async function storeProposal(store, proposal) {
  if (!(await store.create(keys.proposal(proposal.id), proposal))) throw new ProposalError("Proposal id collision.");
  return proposal.id;
}

// What the browser sees: the diff and metadata, never the raw content
// separately (the diff shows every line). Paths are re-checked so a policy
// change after the proposal was made still shows as refused.
export function proposalView(p, { approvalsUsed, approvalsCap }) {
  const files = p.files.map((f) => ({ path: f.path, change: f.change, refused: checkPath(f.path) !== null, hunks: f.hunks }));
  return {
    id: p.id,
    agent: p.agent,
    summary: p.summary,
    status: p.status,
    branch: "main",
    baseSha: p.baseSha,
    createdAt: p.createdAt,
    files,
    refused: files.filter((f) => f.refused).map((f) => f.path),
    approvals: { used: approvalsUsed, cap: approvalsCap },
    commit: p.commit ?? null,
    // The summary is model-written (S7); the UI labels it so.
    summaryBy: "model",
    consulted: cleanConsulted(p.consulted),
    reviewWarning: reviewWarning(p),
  };
}
