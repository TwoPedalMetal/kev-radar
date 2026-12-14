// Agents page controller (/agents/, admin only). The server decides who may
// use it (every function runs the guard); this page only shows the result.
// D29: loads only from public/agents/**, public/vendor/** and
// public/js/config.mjs. All text through textContent; diffs come from the
// server and are rendered line by line as text; Approve sends only the id.
import { $, clear, el, show } from "./dom.mjs";
import { accessToken, getClient, sessionEmail, signOut } from "./session.mjs";
import {
  CHANGE_LABEL,
  TEXT,
  approvalsUsed,
  approveSummary,
  capNote,
  capNoProposal,
  consultedLine,
  consultsCount,
  isLead,
  missedLine,
  pickDefaultAgent,
  progressLines,
  readLimits,
  slotEmail,
  soloHint,
  teamHint,
  teamStepsSummary,
  describeFailure,
  isId,
  jobFailed,
  makeNdjsonReader,
  plural,
  published,
  refusedPath,
  running,
  safeCommitUrl,
  thinking,
  trimHistory,
} from "./agents-lib.mjs";

const REQUEST_TIMEOUT_MS = 20_000;
const CHAT_TIMEOUT_MS = 35_000; // the function stops itself at 25 s
const POLL_MS = 2500;
const STILL_WORKING_MS = 90_000;

const state = { agents: [], agent: null, history: [], busy: false, pollTimer: null, proposal: null, limits: readLimits(null), job: null };

// ---- status and errors ---------------------------------------------------------
const setStatus = (text) => ($("status").textContent = text);

function showAlert(text, actions = []) {
  $("alert-text").textContent = text;
  const box = $("alert-actions");
  clear(box);
  for (const a of actions) box.append(a);
  show(box, actions.length > 0);
  show($("alert"));
  $("alert").focus();
}
const hideAlert = () => show($("alert"), false);

function gate({ heading = "Agents", text, link }) {
  for (const id of ["view-list", "view-chat", "view-proposal"]) show($(id), false);
  hideAlert();
  setStatus("");
  $("heading").textContent = heading;
  $("gate-text").textContent = text;
  const a = $("gate-link");
  if (link) {
    a.textContent = link.text;
    a.href = link.href;
  }
  show(a.parentElement, !!link);
  show($("view-gate"));
  $("heading").focus();
}

// Shows a failed response: signed-out and no-access states replace the page.
function handleFailure(res, body) {
  const f = describeFailure(res.status, body, location.hostname);
  if (f.kind === "signin") {
    gate({ text: f.text, link: { text: "Go to sign in", href: "/account/" } });
    return true;
  }
  if (f.kind === "forbidden") {
    gate({ heading: "No access", text: f.text, link: { text: "Back to the Radar", href: "/" } });
    show($("btn-signout")); // signed in, but not as the owner: allow switching accounts
    return true;
  }
  return f.text;
}

// ---- API ---------------------------------------------------------------------------
async function api(path, { method = "GET", body, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const token = await accessToken();
  if (!token) return { res: { status: 401, ok: false }, body: null };
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ac.signal,
      credentials: "omit",
      cache: "no-store",
    });
    let data = null;
    if (!(res.headers.get("content-type") ?? "").includes("ndjson")) {
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    }
    return { res, body: data, raw: res };
  } finally {
    clearTimeout(t);
  }
}

// ---- agent list ----------------------------------------------------------------------
function retryButton(fn) {
  const b = el("button", { className: "btn btn--secondary", text: "Retry", attrs: { type: "button" } });
  b.addEventListener("click", () => {
    hideAlert();
    fn();
  });
  return b;
}

async function loadAgents() {
  setStatus(TEXT.loadingAgents);
  let r;
  try {
    r = await api("/api/agents");
  } catch {
    setStatus("");
    return showAlert(TEXT.agentsFailed, [retryButton(loadAgents)]);
  }
  if (!r.res.ok) {
    const h = handleFailure(r.res, r.body);
    if (h === true) return;
    setStatus("");
    return showAlert(r.res.status === 503 ? h : TEXT.agentsFailed, [retryButton(loadAgents)]);
  }
  const agents = Array.isArray(r.body?.agents) ? r.body.agents : [];
  state.agents = agents;
  state.limits = readLimits(r.body);
  show($("btn-signout"));
  renderAgents(agents);
  setStatus(plural(agents.length, "agent", "agents"));
  // ux-spec § 6.4: open straight into the Orchestrator's chat.
  const lead = pickDefaultAgent(agents);
  if (lead) openChat(lead);
}

// Only these values reach the data-model attribute the CSS colours by.
const modelTier = (a) => (["opus", "sonnet", "haiku"].includes(a?.model) ? a.model : "other");

// Decorative initial in a circle; the name is in the heading next to it.
function avatar(a) {
  const initial = String(a?.displayName ?? a?.name ?? "?").trim().charAt(0).toUpperCase() || "?";
  return el("span", { className: "agent-avatar", text: initial, attrs: { "aria-hidden": "true", "data-model": modelTier(a) } });
}

function renderAgents(agents) {
  const list = $("agent-list");
  clear(list);
  for (const a of agents) {
    const name = String(a.displayName ?? a.name);
    const button = el("button", { className: "btn btn--primary", text: `Chat with ${name}`, attrs: { type: "button" } });
    button.addEventListener("click", () => openChat(a));
    list.append(
      el("li", {}, [
        el("article", { className: "card agent-card", attrs: { "data-model": modelTier(a) } }, [
          el("div", { className: "agent-card__head" }, [
            avatar(a),
            el("div", {}, [
              el("h3", { className: "card__title", text: name }),
              el("p", { className: "agent-role", text: String(a.role ?? a.name) }),
            ]),
          ]),
          el("dl", { className: "agent-tags" }, [
            el("div", { className: "badge agent-tag agent-tag--model" }, [
              el("dt", { text: "Model" }),
              el("dd", { text: `${a.model} (${a.modelId})` }),
            ]),
            el("div", { className: "badge agent-tag" }, [
              el("dt", { text: "Knowledge" }),
              el("dd", { text: plural(Array.isArray(a.knowledge) ? a.knowledge.length : 0, "file", "files") }),
            ]),
          ]),
          a.personality ? el("p", { className: "card__text agent-personality", text: String(a.personality) }) : null,
          button,
        ]),
      ]),
    );
  }
  show($("view-gate"), false);
  show($("view-list"));
}

// ---- chat ----------------------------------------------------------------------------
function openChat(agent) {
  stopPolling();
  state.agent = agent;
  state.history = [];
  state.job = null;
  clear($("chat-log"));
  $("job-status").textContent = "";
  resetTeamProgress();
  clearFieldError();
  show($("view-proposal"), false);
  // The lead: Run with the team (primary) + Send; no Run in background.
  const lead = isLead(agent);
  show($("btn-team"), lead);
  show($("btn-task"), !lead);
  $("btn-send").className = `btn ${lead ? "btn--secondary" : "btn--primary"}`;
  $("message-hint").textContent = defaultHint();
  $("h-chat").textContent = String(agent.displayName ?? agent.name);
  const head = $("chat-avatar");
  clear(head);
  head.append(avatar(agent));
  $("chat-meta").textContent = `${String(agent.role ?? agent.name)} · ${agent.model} (${agent.modelId})`;
  show($("view-list"), false);
  show($("view-chat"));
  $("h-chat").focus();
}

function addMessage(role, text) {
  const who = role === "user" ? "You" : String(state.agent?.displayName ?? "Agent");
  const body = el("p", { className: "chat-msg__text", text });
  const item = el("div", { className: `chat-msg chat-msg--${role}` }, [el("p", { className: "chat-msg__who", text: who }), body]);
  $("chat-log").append(item);
  item.scrollIntoView({ block: "nearest" });
  return body;
}

const defaultHint = () => (isLead(state.agent) ? teamHint(state.limits.jobsPerDay, state.limits.teamJobsPerDay) : soloHint(state.limits.jobsPerDay));

function setBusy(busy) {
  state.busy = busy;
  for (const id of ["btn-send", "btn-task", "btn-team", "btn-new"]) $(id).disabled = busy;
  // Never a disabled button without a reason (ux-spec § 6.4).
  if (state.agent) $("message-hint").textContent = busy && state.job?.team ? TEXT.teamRunning : defaultHint();
}

function showFieldError(text) {
  const e = $("message-error");
  e.textContent = text;
  show(e);
  $("message").setAttribute("aria-invalid", "true");
  $("message").setAttribute("aria-describedby", "message-hint message-error");
  $("message").focus();
}
function clearFieldError() {
  show($("message-error"), false);
  $("message").removeAttribute("aria-invalid");
  $("message").setAttribute("aria-describedby", "message-hint");
}

function readMessage() {
  const text = $("message").value.trim();
  if (!text || state.busy || !state.agent) return null;
  return text;
}

async function sendChat(e) {
  e.preventDefault();
  const text = readMessage();
  if (!text) return;
  hideAlert();
  addMessage("user", text);
  state.history.push({ role: "user", text });
  $("message").value = "";
  setBusy(true);
  const name = String(state.agent.displayName ?? state.agent.name);
  setStatus(thinking(name));
  let target = null;
  let reply = "";
  let failure = null;
  try {
    const r = await api("/api/chat", {
      method: "POST",
      body: { agent: state.agent.name, messages: trimHistory(state.history) },
      timeoutMs: CHAT_TIMEOUT_MS,
    });
    if (!r.res.ok) {
      const h = handleFailure(r.res, r.body);
      if (h === true) return;
      failure = h;
    } else {
      const reader = r.raw.body.getReader();
      const dec = new TextDecoder();
      const parse = makeNdjsonReader();
      for (;;) {
        const { value, done } = await reader.read();
        const events = parse(done ? "" : dec.decode(value, { stream: true }), done);
        for (const ev of events) {
          if (ev.type === "text" && typeof ev.text === "string") {
            target ??= addMessage("assistant", "");
            reply += ev.text;
            target.textContent = reply;
          } else if (ev.type === "error") {
            failure = typeof ev.message === "string" ? ev.message : TEXT.sendFailed;
          }
        }
        if (done) break;
      }
    }
  } catch {
    failure = TEXT.sendFailed;
  } finally {
    setBusy(false);
  }
  if (failure) {
    if (target) target.append(el("span", { className: "chat-msg__note", text: " (incomplete)" }));
    setStatus("");
    showAlert(failure);
    // Keep the turn out of history if it didn't finish.
    state.history.pop();
    return;
  }
  state.history.push({ role: "assistant", text: reply });
  setStatus(TEXT.replyReceived);
}

// ---- background jobs -------------------------------------------------------------------
function stopPolling() {
  if (state.pollTimer) clearTimeout(state.pollTimer);
  state.pollTimer = null;
}

async function runTask(team = false) {
  if (team && !state.busy && !$("message").value.trim()) return showFieldError(TEXT.teamEmpty);
  const text = readMessage();
  if (!text) return;
  clearFieldError();
  hideAlert();
  state.job = { team, lastStep: null, lastChange: Date.now(), stillSaid: false, progress: null };
  resetTeamProgress();
  addMessage("user", text);
  state.history.push({ role: "user", text });
  $("message").value = "";
  setBusy(true);
  setStatus(TEXT.longTurn);
  const body = { agent: state.agent.name, messages: trimHistory(state.history), ...(team ? { mode: "team" } : {}) };
  let r;
  try {
    r = await api("/api/jobs", { method: "POST", body });
  } catch {
    setBusy(false);
    state.history.pop();
    return showAlert(TEXT.sendFailed);
  }
  if (!r.res.ok || !isId(r.body?.jobId)) {
    setBusy(false);
    state.history.pop();
    const h = handleFailure(r.res, r.body);
    if (h !== true) showAlert(h);
    return;
  }
  $("job-status").textContent = team ? TEXT.teamStarting : TEXT.queued;
  poll(r.body.jobId, 0);
}

// ---- team progress (ux-spec § 6.4) ------------------------------------------------------
// The list is not a live region; only a changed current step goes to the
// polite #job-status, once. Elapsed time and counts sit in a quiet line.
function resetTeamProgress() {
  const ol = $("job-steps");
  clear(ol);
  $("team-progress").insertBefore(ol, $("job-meta")); // back from the finished <details>
  $("job-meta").textContent = "";
  show($("team-progress"), false);
  show($("team-done"), false);
  $("team-done").open = false;
}

function renderTeamProgress(p, elapsed) {
  const job = state.job;
  job.progress = p;
  const ol = $("job-steps");
  clear(ol);
  p.steps.forEach((text, i) => {
    const li = el("li", { text });
    if (i === p.steps.length - 1) li.setAttribute("aria-current", "step");
    ol.append(li);
  });
  show($("team-progress"), p.steps.length > 0);
  $("job-meta").textContent = `${p.consultsMax ? `${consultsCount(p.consultsUsed, p.consultsMax)} · ` : ""}about ${elapsed} s`;
  const current = p.steps.at(-1) ?? null;
  const key = `${p.steps.length}:${current}`;
  if (current && key !== job.lastStep) {
    job.lastStep = key;
    job.lastChange = Date.now();
    $("job-status").textContent = current;
  } else if (!job.stillSaid && Date.now() - job.lastChange >= STILL_WORKING_MS) {
    job.stillSaid = true;
    $("job-status").textContent = TEXT.stillWorking;
  }
}

// After the run: the list collapses into a closed "Team steps (n)".
function finishTeamProgress(body) {
  const p = progressLines(body) ?? state.job?.progress;
  if (p) renderTeamProgress(p, 0);
  const ol = $("job-steps");
  for (const li of ol.children) li.removeAttribute("aria-current");
  const n = ol.children.length;
  show($("team-progress"), false);
  if (!n) return;
  $("team-done-summary").textContent = teamStepsSummary(n);
  $("team-done").append(ol);
  $("team-done").open = false;
  show($("team-done"));
}

function otherAgentsLink() {
  const b = el("button", { className: "btn btn--link", text: "Other agents", attrs: { type: "button" } });
  b.addEventListener("click", () => $("btn-back").click());
  return b;
}

function poll(jobId, fails) {
  state.pollTimer = setTimeout(async () => {
    let r;
    try {
      r = await api(`/api/jobs/${jobId}`);
    } catch {
      r = null;
    }
    if (!r || (!r.res.ok && r.res.status !== 404 && r.res.status !== 401 && r.res.status !== 403)) {
      $("job-status").textContent = TEXT.pollRetrying;
      if (fails + 1 >= 3) {
        setBusy(false);
        return showAlert(TEXT.pollRetrying, [retryButton(() => poll(jobId, 0))]);
      }
      return poll(jobId, fails + 1);
    }
    if (r.res.status === 401 || r.res.status === 403) return handleFailure(r.res, r.body);
    const s = r.body?.status;
    if (s === "queued") {
      $("job-status").textContent = TEXT.queued;
      return poll(jobId, 0);
    }
    const team = !!state.job?.team;
    if (s === "running") {
      const elapsed = Number(r.body.elapsedSeconds) || 0;
      const p = team ? progressLines(r.body) : null;
      if (p) renderTeamProgress(p, elapsed);
      else $("job-status").textContent = running(elapsed);
      return poll(jobId, 0);
    }
    state.job = team ? { ...state.job, team: false } : state.job; // the hint returns to normal
    setBusy(false);
    setStatus(""); // the job is over: drop "This one will take a whileâ€¦"
    const p = team ? progressLines(r.body) : null;
    if (team && (s === "done" || s === "failed")) finishTeamProgress(r.body);
    const consulted = team ? r.body.consulted : null;
    const capped = !!p?.capReached;
    const capMax = p?.consultsMax || state.limits.consultsMax;
    const hasProposal = isId(r.body?.proposalId);
    if (team && capped && !hasProposal && (s === "done" || s === "failed")) {
      $("job-status").textContent = "";
      if (s === "done" && typeof r.body.reply === "string") addMessage("assistant", r.body.reply);
      const again = el("button", { className: "btn btn--secondary", text: "Try again", attrs: { type: "button" } });
      again.addEventListener("click", () => {
        hideAlert();
        $("message").focus();
      });
      state.history.pop();
      return showAlert(capNoProposal(capMax), [again, otherAgentsLink()]);
    }
    const notes = team ? { capNote: capped ? capNote(capMax) : null, missed: missedLine(consulted) } : null;
    if (s === "done") {
      $("job-status").textContent = team && hasProposal ? TEXT.teamFinished : TEXT.finished;
      const reply = typeof r.body.reply === "string" ? r.body.reply : "";
      const msg = addMessage("assistant", reply);
      const line = team ? consultedLine(consulted) : null;
      if (line) msg.parentElement.append(el("p", { className: "chat-msg__consulted", text: line }));
      state.history.push({ role: "assistant", text: reply });
      if (hasProposal) loadProposal(r.body.proposalId, notes);
      return;
    }
    if (s === "failed") {
      const reason = String(r.body?.error?.message ?? "").replace(/\.$/, "");
      $("job-status").textContent = "";
      state.history.pop();
      const again = el("button", { className: "btn btn--secondary", text: "Try again", attrs: { type: "button" } });
      again.addEventListener("click", () => {
        hideAlert();
        $("message").focus();
      });
      showAlert(jobFailed(reason), [again]);
      if (hasProposal) loadProposal(r.body.proposalId, notes);
      return;
    }
    $("job-status").textContent = "";
    state.history.pop();
    showAlert(TEXT.expired);
  }, POLL_MS);
}

// ---- proposal review and Approve ----------------------------------------------------------
async function loadProposal(id, notes = null) {
  let r;
  try {
    r = await api(`/api/proposals/${id}`);
  } catch {
    return showAlert(TEXT.sendFailed);
  }
  if (!r.res.ok) {
    const h = handleFailure(r.res, r.body);
    if (h !== true) showAlert(h);
    return;
  }
  renderProposal(r.body, notes);
}

function diffBlock(file) {
  const code = el("code", { className: "diff" });
  for (const h of Array.isArray(file.hunks) ? file.hunks : []) {
    code.append(el("span", { className: "diff__line diff__line--hunk", text: `Lines from ${Number(h.oldStart) || 0} (before) and ${Number(h.newStart) || 0} (after)` }));
    for (const l of Array.isArray(h.lines) ? h.lines : []) {
      const op = l.op === "+" ? "+" : l.op === "-" ? "-" : " ";
      const cls = op === "+" ? "diff__line diff__line--add" : op === "-" ? "diff__line diff__line--del" : "diff__line";
      const line = el("span", { className: cls });
      if (op !== " ") line.append(el("span", { className: "visually-hidden", text: op === "+" ? "Added: " : "Removed: " }));
      line.append(document.createTextNode(`${op} ${String(l.text ?? "")}`));
      code.append(line);
    }
  }
  if (!code.firstChild) code.append(el("span", { className: "diff__line", text: "(no line changes)" }));
  return el("pre", { className: "code-block", attrs: { tabindex: "0", "aria-label": `Diff of ${file.path}` } }, [code]);
}

function renderProposal(p, notes = null) {
  state.proposal = p;
  const files = Array.isArray(p.files) ? p.files : [];
  // Notes for the reviewer: the server's own review warning (fixed text,
  // length-capped), the consult cap, experts that didn't answer. Approve
  // stays available: the owner reading the diff is the gate.
  const list = [
    typeof p.reviewWarning === "string" ? p.reviewWarning.slice(0, 300) : null,
    notes?.capNote ?? null,
    notes?.missed ?? missedLine(p.consulted),
  ].filter(Boolean);
  const box = $("proposal-notes-list");
  clear(box);
  for (const t of list) box.append(el("li", { text: t }));
  show($("proposal-notes"), list.length > 0);
  $("proposal-summary-label").textContent = TEXT.summaryLabel;
  $("proposal-summary").textContent = String(p.summary ?? "");
  const consulted = consultedLine(p.consulted);
  $("proposal-consulted").textContent = consulted ?? "";
  show($("proposal-consulted"), !!consulted);
  $("proposal-count").textContent = `${plural(files.length, "file", "files")}:`;
  const fileList = $("proposal-files");
  clear(fileList);
  for (const f of files) fileList.append(el("li", { text: `${f.path}, ${CHANGE_LABEL[f.change] ?? "changed"}` }));
  const diffs = $("proposal-diffs");
  clear(diffs);
  for (const f of files) {
    const d = el("details", { className: "disclosure" }, [el("summary", { text: `${f.path} (${CHANGE_LABEL[f.change] ?? "changed"})` }), diffBlock(f)]);
    d.open = files.length <= 5;
    diffs.append(d);
  }
  const refused = Array.isArray(p.refused) ? p.refused : [];
  show($("proposal-refused"), refused.length > 0);
  if (refused.length) $("proposal-refused-text").textContent = refusedPath(refused[0]);
  const used = Number(p.approvals?.used) || 0;
  const cap = Number(p.approvals?.cap) || 12;
  const open = p.status === "pending" && refused.length === 0 && used < cap;
  show($("approve-box"), open);
  $("approve-summary").textContent = approveSummary(files.length, String(p.branch ?? "main"), used, cap);
  $("approve-read").checked = false;
  $("btn-approve").disabled = true;
  $("btn-approve").textContent = "Approve and publish";
  $("approve-status").textContent = p.status !== "pending" ? TEXT.notOpen : used >= cap && refused.length === 0 ? approvalsUsed(cap) : "";
  show($("approve-result"), false);
  show($("view-proposal"));
  $("h-proposal").focus();
}

async function approve() {
  const p = state.proposal;
  if (!p || !isId(p.id) || !$("approve-read").checked) return;
  const button = $("btn-approve");
  button.disabled = true;
  $("btn-reject").disabled = true;
  button.textContent = TEXT.publishing;
  $("approve-status").textContent = TEXT.publishing;
  let r;
  try {
    // Only the id: the server commits what it stored, never browser content.
    r = await api("/api/approve", { method: "POST", body: { proposalId: p.id }, timeoutMs: 30_000 });
  } catch {
    r = null;
  }
  button.textContent = "Approve and publish";
  $("btn-reject").disabled = false;
  if (!r) {
    // Timeout or network error: the commit may or may not have landed.
    $("approve-status").textContent = TEXT.unconfirmed;
    $("approve-status").focus();
    return;
  }
  if (r.res.ok && r.body?.status === "approved") {
    show($("approve-box"), false);
    $("approve-status").textContent = published(String(r.body.commit?.shortSha ?? ""));
    const url = safeCommitUrl(r.body.commit?.url);
    if (url) {
      $("commit-link").href = url;
      show($("approve-result"));
    }
    $("approve-status").focus();
    return;
  }
  const h = handleFailure(r.res, r.body);
  if (h === true) return;
  $("approve-status").textContent = r.res.status === 503 ? TEXT.publishFailed : h;
  $("approve-status").focus();
  if (r.res.status === 409 || r.res.status === 429 || r.res.status === 504) show($("approve-box"), false);
  else button.disabled = !$("approve-read").checked;
}

async function reject() {
  const p = state.proposal;
  if (!p || !isId(p.id)) return;
  $("btn-reject").disabled = true;
  let r;
  try {
    r = await api(`/api/proposals/${p.id}`, { method: "DELETE" });
  } catch {
    r = null;
  }
  $("btn-reject").disabled = false;
  if (r?.res.ok) {
    show($("approve-box"), false);
    $("approve-status").textContent = TEXT.rejected;
    $("approve-status").focus();
    return;
  }
  const h = r ? handleFailure(r.res, r.body) : TEXT.sendFailed;
  if (h !== true) {
    $("approve-status").textContent = h;
    $("approve-status").focus();
  }
}

// ---- header account slot (ux-spec § 6.1) ------------------------------------------------
// The page already holds a verified session; signed out stays "Sign in".
function showAccount(raw) {
  const email = slotEmail(raw);
  const slot = $("account-slot");
  slot.querySelector(".account-slot__prefix")?.remove();
  if (email) slot.insertBefore(el("span", { className: "account-slot__prefix visually-hidden", text: "Account: " }), $("account-slot-text"));
  $("account-slot-text").textContent = email ?? "Account";
}

// ---- start --------------------------------------------------------------------------------
function wire() {
  $("chat-form").addEventListener("submit", sendChat);
  $("btn-task").addEventListener("click", () => runTask(false));
  $("btn-team").addEventListener("click", () => runTask(true));
  $("message").addEventListener("input", () => {
    if (!$("message-error").hidden && $("message").value.trim()) clearFieldError();
  });
  $("btn-new").addEventListener("click", () => state.agent && openChat(state.agent));
  $("btn-back").addEventListener("click", () => {
    stopPolling();
    setBusy(false);
    show($("view-chat"), false);
    show($("view-proposal"), false);
    show($("view-list"));
    $("h-list").focus();
  });
  $("approve-read").addEventListener("change", (e) => ($("btn-approve").disabled = !e.target.checked));
  $("btn-approve").addEventListener("click", approve);
  $("btn-reject").addEventListener("click", reject);
  $("btn-signout").addEventListener("click", async () => {
    await signOut();
    location.replace("/agents/");
  });
}

async function start() {
  wire();
  if (!getClient()) return gate({ text: TEXT.notSetUp });
  if (!(await accessToken())) return gate({ text: TEXT.signIn, link: { text: "Go to sign in", href: "/account/" } });
  showAccount(await sessionEmail());
  loadAgents();
}

start();
