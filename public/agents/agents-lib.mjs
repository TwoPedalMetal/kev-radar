// Pure helpers for the Agents page (no DOM), so node --test can test them.
// Strings follow docs/design/ux-spec.md § 5. This folder is in the D29
// protected set: it imports nothing from public/js/** except config.mjs.

export const TEXT = Object.freeze({
  signIn: "Sign in to use the Agents page.",
  noAccess: "This page is only for the site owner.",
  notLive: "Agents are only available on the live site.",
  notSetUp: "Agents aren't set up yet.",
  notSetUpLive: "Agents aren't set up yet. Check the site's settings.",
  notOpen: "This proposal was already approved or rejected.",
  unconfirmed: "Couldn't confirm the result. Check the repository's commits before trying again.",
  sessionEnded: "Your session ended. Sign in again.",
  loadingAgents: "Loading agents…",
  agentsFailed: "Unable to load the agent list. Select Retry.",
  rateLimited: "Too many requests. Wait a minute, then try again.",
  replyReceived: "Reply received.",
  longTurn: "This one will take a while. It runs in the background; you can keep this page open.",
  queued: "Waiting to start…",
  finished: "Finished.",
  expired: "This job has expired. Start it again.",
  pollRetrying: "Unable to check the job. Retrying…",
  rejected: "Proposal rejected. Nothing was changed.",
  publishing: "Publishing…",
  conflict: "The site changed since this proposal was made. Nothing was published. Ask the agent to propose it again.",
  publishFailed: "Unable to publish. Nothing was changed. Try again, or check the repository.",
  sendFailed: "Unable to send. Check your connection, then try again.",
  // Team mode (ux-spec § 6.4).
  teamEmpty: "Describe what you want the team to do.",
  teamStarting: "Starting the team…",
  teamRunning: "A team job is running. You can start another when it finishes.",
  teamFinished: "The team has finished. Review the proposed change below.",
  stillWorking: "Still working. Large requests can take several minutes. Keep this page open.",
  summaryLabel: "Summary, written by AI (check it against the changes below):",
});

export const approvalsUsed = (cap) => `All ${cap} approvals are used. No more changes can be published from this page.`;
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const thinking = (name) => `${name} is thinking…`;
export const running = (s) => `Working on it… (about ${s} s)`;
export const jobFailed = (reason) => `That job didn't finish. ${reason || "Something went wrong"}. Select Try again.`;
export const published = (shortSha) => `Published. Commit ${shortSha}. A deploy is starting; the live site updates in a few minutes.`;
export const refusedPath = (path) => `This change touches a protected file (${path}), so it can't be approved.`;
export const approveSummary = (n, branch, used, cap) =>
  `Approving will: commit ${plural(n, "file", "files")} to ${branch}; start a live deploy of the site (uses 15 of 300 monthly Netlify credits). ${used} of ${cap} approvals used.`;
export const CHANGE_LABEL = Object.freeze({ new: "new", changed: "changed", deleted: "deleted" });

// Only the live site may run agents (D6). Used to pick the right 503 text:
// the guard's 503 body is deliberately generic.
export function isLiveHost(hostname) {
  const h = String(hostname).toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost")) return false;
  if (/--/.test(h.split(".")[0] ?? "")) return false; // deploy-preview--site.netlify.app, branch--site...
  return true;
}

// Maps a failed API response to what the page shows.
// kind: "signin" | "forbidden" | "message"; text is always a fixed string or
// the server's own short error text (shown with textContent).
export function describeFailure(status, body, hostname) {
  const code = typeof body?.code === "string" ? body.code : null;
  const serverText = typeof body?.error === "string" ? body.error.slice(0, 300) : null;
  if (status === 401) return { kind: "signin", text: TEXT.sessionEnded };
  if (status === 403) return { kind: "forbidden", text: TEXT.noAccess };
  if (status === 429) return { kind: "message", text: code && code.startsWith("cap_") && serverText ? serverText : TEXT.rateLimited };
  if (status === 503) {
    if (!code) return { kind: "message", text: isLiveHost(hostname) ? TEXT.notSetUpLive : TEXT.notLive };
    if (code === "not_configured") return { kind: "message", text: TEXT.notSetUpLive };
    return { kind: "message", text: serverText ?? TEXT.notSetUp };
  }
  if (status === 409 && code === "base_moved") return { kind: "message", text: TEXT.conflict };
  if (status === 409 && code === "not_pending") return { kind: "message", text: TEXT.notOpen };
  if (status === 504 && code === "unconfirmed") return { kind: "message", text: TEXT.unconfirmed };
  if (serverText && status >= 400 && status < 500) return { kind: "message", text: serverText };
  return { kind: "message", text: TEXT.sendFailed };
}

// Splits a growing NDJSON stream into parsed objects; keeps the tail.
export function makeNdjsonReader() {
  let buf = "";
  return function push(chunk, final = false) {
    buf += chunk;
    const lines = buf.split("\n");
    buf = final ? "" : lines.pop();
    const out = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const o = JSON.parse(line);
        if (o && typeof o === "object" && typeof o.type === "string") out.push(o);
      } catch {
        /* ignore a malformed line */
      }
    }
    return out;
  };
}

// Commit links come from the server; accept only https://github.com/.../commit/<sha>.
export function safeCommitUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.hostname !== "github.com" || u.username || u.password) return null;
    if (!/^\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/commit\/[0-9a-f]{40}$/.test(u.pathname)) return null;
    return u.href;
  } catch {
    return null;
  }
}

export const isId = (v) => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);

// History sent with each turn: the newest 20 messages, within the server caps.
export function trimHistory(messages, { max = 20, maxChars = 40_000 } = {}) {
  let out = messages.slice(-max);
  while (out.length > 1 && out.reduce((n, m) => n + m.text.length, 0) > maxChars) out = out.slice(1);
  while (out.length && out[0].role !== "user") out = out.slice(1);
  return out;
}

// ---- team mode (ux-spec § 6.4, docs/team-jobs-design.md § 10) ----------------
export const TEAM_LEAD = "orchestrator";
// Server limits arrive with the agent list; these are only fallbacks.
export const DEFAULT_LIMITS = Object.freeze({ jobsPerDay: 15, teamJobsPerDay: 5, consultsMax: 6 });

const smallInt = (v, max = 1000) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);

export function readLimits(body) {
  const l = body && typeof body === "object" ? body.limits : null;
  const pick = (k) => smallInt(l?.[k]) || DEFAULT_LIMITS[k];
  return { jobsPerDay: pick("jobsPerDay"), teamJobsPerDay: pick("teamJobsPerDay"), consultsMax: pick("consultsMax") };
}

// The page opens straight into the lead's chat when the list has it.
export function pickDefaultAgent(agents) {
  return Array.isArray(agents) ? (agents.find((a) => a && a.name === TEAM_LEAD) ?? null) : null;
}
export const isLead = (agent) => agent?.name === TEAM_LEAD;

export const soloHint = (jobs) =>
  `Enter adds a line. Select Send to send. Send is a quick chat and can't read files. Run in background lets the agent read the repository and propose a change. It uses one of your ${jobs} daily background jobs.`;
export const teamHint = (jobs, teamRuns) =>
  `Run with the team: the Orchestrator asks the experts it needs, then gives you one proposed change to review. It runs in the background and can take a few minutes. It uses one of your ${jobs} daily background jobs (at most ${teamRuns} team runs a day). Send is a quick chat and can't read files.`;

// Progress from GET /api/jobs/:id: server-built strings only, but checked
// again here: strings of 1-120 characters, the newest 10, integer counts.
export function progressLines(body) {
  const p = body && typeof body === "object" ? body.progress : null;
  if (!p || typeof p !== "object") return null;
  const steps = (Array.isArray(p.steps) ? p.steps : []).filter((t) => typeof t === "string" && t.length > 0 && t.length <= 120).slice(-10);
  return { steps, consultsUsed: smallInt(p.consultsUsed, 100) ?? 0, consultsMax: smallInt(p.consultsMax, 100) ?? 0, capReached: p.capReached === true };
}
export const consultsCount = (used, max) => `Experts asked: ${used} of ${max}`;
export const teamStepsSummary = (n) => `Team steps (${n})`;

const OUTCOME_WORDS = Object.freeze({
  answered: "answered",
  timeout: "didn't answer in time",
  cut_off: "answer cut off",
  failed: "couldn't answer",
  refused: "declined",
});
const NAME_RE = /^[A-Za-z][A-Za-z -]{0,40}$/;

// The consult log (from the job status or the proposal), validated.
export function cleanConsulted(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((c) => c && (c.purpose === "advice" || c.purpose === "review") && Object.hasOwn(OUTCOME_WORDS, c.outcome))
    .slice(0, 20)
    .map((c) => ({
      name: NAME_RE.test(String(c.displayName ?? "")) ? c.displayName : NAME_RE.test(String(c.agent ?? "")) ? c.agent : "An expert",
      purpose: c.purpose,
      outcome: c.outcome,
    }));
}

const joinNames = (names) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function consultedLine(list) {
  const c = cleanConsulted(list);
  if (!c.length) return null;
  return `Consulted: ${c.map((x) => `${x.name} (${x.purpose}, ${OUTCOME_WORDS[x.outcome]})`).join(", ")}.`;
}

export function missedLine(list) {
  const names = [...new Set(cleanConsulted(list).filter((x) => x.outcome !== "answered").map((x) => x.name))];
  if (!names.length) return null;
  return `${joinNames(names)} didn't answer, so they didn't review this.`;
}

export const capNote = (n) => `The team stopped at its limit of ${n} expert consultations, so some experts didn't review this. Read the diff with extra care.`;
export const capNoProposal = (n) =>
  `The team reached its limit of ${n} expert consultations before it finished. Nothing was changed. Try a smaller request, or ask one agent directly.`;

// Email for the header's account slot (ux-spec § 6.1): from the verified
// session the page already holds; shown with textContent only.
export function slotEmail(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 254 && value.includes("@") && !/[\u0000-\u001f\u007f\s]/.test(value) ? value : null;
}
