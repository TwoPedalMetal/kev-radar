// Proposals: built from an agent's propose_change call, stored in Blobs with
// the base commit and a diff computed by our code; shown to the owner as
// text; committed only by the owner's Approve, from the stored content.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { checkPath } from "./paths.mjs";
import { hunks } from "./diff.mjs";
import { keys } from "./store.mjs";
import {
  PROPOSAL_FILE_MAX_BYTES,
  PROPOSAL_MAX_FILES,
  PROPOSAL_SUMMARY_MAX,
  PROPOSAL_TOTAL_MAX_BYTES,
} from "./limits.mjs";

export const newId = () => randomBytes(16).toString("hex");

// Same shape as the strict propose_change tool schema; zod re-checks it
// because code consumes it.
export const ProposalInput = z
  .object({
    summary: z.string().min(1).max(PROPOSAL_SUMMARY_MAX),
    files: z
      .array(
        z
          .object({
            path: z.string().min(1).max(200),
            action: z.enum(["write", "delete"]),
            content: z.string(),
          })
          .strict(),
      )
      .min(1)
      .max(PROPOSAL_MAX_FILES),
  })
  .strict();

export class ProposalError extends Error {}

// Checks a proposal and computes its diff against the base commit.
// `readFile(path)` returns { text } | null | { tooLarge | binary | notFile }.
export async function buildProposal(input, { readFile, baseSha, agent, jobId, now = new Date() }) {
  const parsed = ProposalInput.safeParse(input);
  if (!parsed.success) throw new ProposalError("The proposal doesn't match the propose_change schema.");
  const { summary, files } = parsed.data;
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
  return { id: newId(), jobId, agent, summary, baseSha, createdAt: now.toISOString(), status: "pending", files: out };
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
  };
}
