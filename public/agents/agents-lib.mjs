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
