// Every cap for the Agents page in one place (D35, D36, D46). This file is
// under netlify/** (deny-listed, P7), so an Approve from the Agents page can
// never raise a limit: that needs a Claude Code PR and a deploy.

// Blobs counters (compare-and-swap, written only after the guard passes).
export const CHAT_TURNS_PER_DAY = 50; // D35, UTC day
export const JOBS_PER_DAY = 15; // D35, UTC day
export const JOB_MINUTES_PER_MONTH = 120; // D36, UTC month
export const APPROVALS_TOTAL = 12; // D46: in total, never resets

// Netlify rate-limit rules (Free plan: 2 rules, chat and job start, D35)
// live in those functions' exported config (Netlify reads it statically):
// 20 requests / 60 s per IP. test/functions-policy.test.mjs checks them.

// Deadlines (CLAUDE.md: streamed functions were cut off at ~30 s).
export const CHAT_DEADLINE_MS = 25_000; // from handler start, guard included
export const CHAT_MIN_REMAINING_MS = 5_000; // less left: fixed timeout, no Claude call
export const APPROVE_BUDGET_MS = 20_000; // every GitHub call of one Approve together
export const APPROVE_STALE_MS = 2 * 60_000; // an "approving" proposal older than this is recovered
export const JOB_DEADLINE_MS = 10 * 60_000; // D36: own 10-minute deadline
export const JOB_RESERVE_MINUTES = 10; // reserved per job, unused minutes refunded at the end
export const JOB_MAX_AGE_QUEUED_MS = 5 * 60_000; // D32: a trigger for an older job is refused
export const JOB_STALE_MS = 16 * 60_000; // running longer than Netlify's 15 min: it died
export const TRIGGER_TIMEOUT_MS = 8_000;
export const GITHUB_TIMEOUT_MS = 10_000;

// Request sizes.
export const MAX_BODY_BYTES = 64 * 1024; // chat and job start
export const MAX_TRIGGER_BYTES = 1024; // D32: background trigger body
export const MAX_MESSAGE_CHARS = 8_000; // one chat message
export const MAX_HISTORY_MESSAGES = 20;
export const MAX_HISTORY_CHARS = 40_000;

// Claude.
export const CHAT_MAX_TOKENS = 8_000;
export const JOB_MAX_TOKENS = 32_000;
export const CHAT_EFFORT = "low"; // docs/03 § 3: low for chat
export const JOB_EFFORT = "high"; // docs/03 § 3: high for code proposals
export const JOB_MAX_TOOL_ROUNDS = 25;

// Tools and proposals.
export const READ_FILE_MAX_BYTES = 100 * 1024;
export const LIST_FILES_MAX = 300;
export const PROPOSAL_MAX_FILES = 20;
export const PROPOSAL_FILE_MAX_BYTES = 100 * 1024;
export const PROPOSAL_TOTAL_MAX_BYTES = 300 * 1024;
export const PROPOSAL_SUMMARY_MAX = 1_000;

// Team jobs (docs/team-jobs-design.md § 5, D68-D73; Snake's review 2026-12-14).
// A team job is one background job (inside JOBS_PER_DAY and the job-minutes
// budget) in which the orchestrator may consult experts with ask_expert.
export const TEAM_LEAD = "orchestrator"; // the only agent allowed mode "team"; never a consult target
export const TEAM_JOBS_PER_DAY = 5; // own Blobs counter, inside JOBS_PER_DAY (owner, 2026-12-14)
export const TEAM_MAX_CONSULTS = 6; // per job, counted at dispatch (S1)
export const TEAM_CONSULT_CONCURRENCY = 3;
export const CONSULT_DEADLINE_MS = 90_000; // per consult, combined with the job signal
export const TEAM_FINAL_RESERVE_MS = 180_000; // kept for the orchestrator to write the proposal
export const CONSULT_MAX_TOKENS = 8_000;
export const CONSULT_MAX_TOOL_ROUNDS = 4;
export const CONSULT_EFFORT = "medium";
export const CONSULT_MAX_RETRIES = 2; // SDK retries inside the consult deadline (S3)
export const CONSULT_QUESTION_MAX_CHARS = 12_000;
export const CONSULT_REPLY_MAX_CHARS = 12_000;
export const TEAM_PROGRESS_MAX_STEPS = 30; // stored
export const TEAM_PROGRESS_RETURNED = 10; // returned while running
export const TEAM_FINAL_ROUNDS = 2; // after the budget is reached: propose, then summarise
// Per-job spend cap (S2): running total of every call's usage, priced as if
// every token were Opus 5.5 (the dearest model), so it over- rather than
// under-counts. USD per million tokens.
export const TEAM_SPEND_CAP_USD = 4;
export const PRICE_PER_MTOK = Object.freeze({ input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 });
