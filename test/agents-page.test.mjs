// Agents page (public/agents/, D29): pure helpers, UX strings, and static
// rules (text-only rendering, Approve sends only the id, no URL-driven
// navigation, own copies of shared code). The D29 subresource walk for the
// whole folder is in test/auth-callback.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  TEXT,
  approvalsUsed,
  approveSummary,
  describeFailure,
  isLiveHost,
  jobFailed,
  makeNdjsonReader,
  plural,
  published,
  refusedPath,
  safeCommitUrl,
  trimHistory,
} from "../public/agents/agents-lib.mjs";
import { AUTH_OPTIONS } from "../public/agents/session.mjs";

test("UX strings (ux-spec § 5)", () => {
  assert.equal(TEXT.signIn, "Sign in to use the Agents page.");
  assert.equal(TEXT.noAccess, "This page is only for the site owner.");
  assert.equal(approvalsUsed(12), "All 12 approvals are used. No more changes can be published from this page.");
  assert.equal(TEXT.notOpen, "This proposal was already approved or rejected.");
  assert.equal(TEXT.unconfirmed, "Couldn't confirm the result. Check the repository's commits before trying again.");
  assert.equal(approveSummary(2, "main", 3, 12), "Approving will: commit 2 files to main; start a live deploy of the site (uses 15 of 300 monthly Netlify credits). 3 of 12 approvals used.");
  assert.equal(approveSummary(1, "main", 0, 12).startsWith("Approving will: commit 1 file to main;"), true);
  assert.equal(published("abc1234"), "Published. Commit abc1234. A deploy is starting; the live site updates in a few minutes.");
  assert.equal(refusedPath("public/agents/x.mjs"), "This change touches a protected file (public/agents/x.mjs), so it can't be approved.");
  assert.equal(jobFailed("The agent declined this request"), "That job didn't finish. The agent declined this request. Select Try again.");
  assert.equal(plural(1, "file", "files"), "1 file");
  assert.equal(plural(0, "file", "files"), "0 files");
});

test("failures map to one fixed message each; never which check failed", () => {
  assert.equal(describeFailure(401, { error: "Sign in required." }, "site.netlify.app").kind, "signin");
  assert.deepEqual(describeFailure(403, { error: "Not allowed." }, "site.netlify.app"), { kind: "forbidden", text: TEXT.noAccess });
  assert.equal(describeFailure(503, { error: "Service unavailable." }, "localhost").text, TEXT.notLive);
  assert.equal(describeFailure(503, { error: "Service unavailable." }, "deploy-preview-3--site.netlify.app").text, TEXT.notLive);
  assert.equal(describeFailure(503, { error: "Service unavailable." }, "site.netlify.app").text, "Agents aren't set up yet. Check the site's settings.");
  assert.equal(describeFailure(503, { code: "not_configured", error: "x" }, "site.netlify.app").text, TEXT.notSetUpLive);
  assert.equal(describeFailure(409, { code: "not_pending", error: "x" }, "h").text, TEXT.notOpen);
  assert.equal(describeFailure(504, { code: "unconfirmed", error: "x" }, "h").text, TEXT.unconfirmed);
  assert.equal(describeFailure(429, { code: "cap_chat", error: "You've used today's 50 chat turns. Try again tomorrow." }, "h").text, "You've used today's 50 chat turns. Try again tomorrow.");
  assert.equal(describeFailure(429, null, "h").text, TEXT.rateLimited, "Netlify's own rate-limit 429 has no body code");
  assert.equal(describeFailure(409, { code: "base_moved", error: "x" }, "h").text, TEXT.conflict);
  assert.equal(describeFailure(500, null, "h").text, TEXT.sendFailed);
});

test("live host detection for the 503 message", () => {
  assert.equal(isLiveHost("kev-radar.netlify.app"), true);
  for (const h of ["localhost", "127.0.0.1", "[::1]", "app.localhost", "deploy-preview-1--kev.netlify.app", "branch--kev.netlify.app"]) assert.equal(isLiveHost(h), false, h);
});

test("NDJSON reader handles split chunks and ignores junk", () => {
  const push = makeNdjsonReader();
  assert.deepEqual(push('{"type":"text","te'), []);
  assert.deepEqual(push('xt":"a"}\n{"type":"do'), [{ type: "text", text: "a" }]);
  assert.deepEqual(push('ne"}\nnot json\n[1]\n'), [{ type: "done" }]);
  assert.deepEqual(push('{"type":"error","message":"m"}', true), [{ type: "error", message: "m" }]);
});

test("commit links: only https://github.com/<o>/<r>/commit/<sha>", () => {
  const sha = "c".repeat(40);
  assert.equal(safeCommitUrl(`https://github.com/o/r/commit/${sha}`), `https://github.com/o/r/commit/${sha}`);
  for (const bad of [`http://github.com/o/r/commit/${sha}`, `https://github.com.evil.example/o/r/commit/${sha}`, "javascript:alert(1)", `https://u:p@github.com/o/r/commit/${sha}`, "https://github.com/o/r/pulls", null]) {
    assert.equal(safeCommitUrl(bad), null, String(bad));
  }
});

test("history sent to the server stays within its caps and starts with the owner", () => {
  const msgs = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: "x".repeat(3000) }));
  const t = trimHistory(msgs);
  assert.ok(t.length <= 20);
  assert.ok(t.reduce((n, m) => n + m.text.length, 0) <= 40_000);
  assert.equal(t[0].role, "user");
});

test("session client: PKCE, never reads auth codes from the URL", () => {
  assert.equal(AUTH_OPTIONS.flowType, "pkce");
  assert.equal(AUTH_OPTIONS.detectSessionInUrl, false);
});

const pageFiles = readdirSync("public/agents").filter((f) => f.endsWith(".mjs")).map((f) => `public/agents/${f}`);

test("page scripts render text only and navigate only to fixed targets", () => {
  for (const f of pageFiles) {
    const src = readFileSync(f, "utf8");
    assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/, f);
    assert.doesNotMatch(src, /searchParams|location\.(search|hash)/, `${f}: the page reads nothing from its URL`);
    for (const m of src.matchAll(/location\.(replace|assign)\(([^)]*)\)/g)) assert.equal(m[2], '"/agents/"', f);
    assert.doesNotMatch(src, /localStorage\.setItem|sessionStorage\.setItem/, `${f}: chat history is kept in memory only`);
  }
});

test("Approve sends only the proposal id", () => {
  const src = readFileSync("public/agents/agents.mjs", "utf8");
  const calls = [...src.matchAll(/api\("\/api\/approve",\s*\{([^}]*\{[^}]*\}[^}]*)\}/g)];
  assert.equal(calls.length, 1);
  assert.match(calls[0][1], /body:\s*\{\s*proposalId:\s*p\.id\s*\}/);
});

test("the page HTML is CSP-clean and never linked from the public pages", () => {
  const html = readFileSync("public/agents/index.html", "utf8");
  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) assert.match(tag, /\bsrc=/i);
  assert.doesNotMatch(html, /<style\b|\sstyle\s*=|\son[a-z]+\s*=/i);
  for (const f of ["public/index.html", "public/how-it-works/index.html", "public/resources/index.html"]) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /href="\/agents\/?"/, `${f} must not link to the Agents page`);
  }
});

test("copied stylesheets keep the diff readable (no rule hides diff lines)", () => {
  const css = readdirSync("public/agents/css").map((f) => readFileSync(`public/agents/css/${f}`, "utf8")).join("\n");
  assert.doesNotMatch(css, /\.diff[^{]*\{[^}]*(display:\s*none|visibility:\s*hidden|opacity:\s*0[;\s}])/);
  assert.doesNotMatch(css, /@import|url\(/, "no extra loads from CSS");
});

// ---- team mode (ux-spec § 6.4) and the account slot (§ 6.1) ------------------------------
import * as T from "../public/agents/agents-lib.mjs";

test("team mode: default agent, hints and limits from the server", () => {
  assert.equal(T.pickDefaultAgent([{ name: "qa-engineer" }, { name: "orchestrator" }]).name, "orchestrator");
  assert.equal(T.pickDefaultAgent([{ name: "qa-engineer" }]), null);
  assert.equal(T.pickDefaultAgent(null), null);
  assert.deepEqual(T.readLimits({ limits: { jobsPerDay: 15, teamJobsPerDay: 5, consultsMax: 6 } }), { jobsPerDay: 15, teamJobsPerDay: 5, consultsMax: 6 });
  assert.deepEqual(T.readLimits({ limits: { jobsPerDay: "9", teamJobsPerDay: -1 } }), T.DEFAULT_LIMITS);
  assert.equal(
    T.teamHint(15, 5),
    "Run with the team: the Orchestrator asks the experts it needs, then gives you one proposed change to review. It runs in the background and can take a few minutes. It uses one of your 15 daily background jobs (at most 5 team runs a day). Send is a quick chat and can't read files.",
  );
  assert.match(T.soloHint(15), /one of your 15 daily background jobs\.$/);
  assert.equal(T.TEXT.teamEmpty, "Describe what you want the team to do.");
  assert.equal(T.TEXT.summaryLabel, "Summary, written by AI (check it against the changes below):");
  assert.equal(T.TEXT.teamFinished, "The team has finished. Review the proposed change below.");
});

test("team progress: strings only, at most 120 chars, newest 10, integer counts", () => {
  const steps = Array.from({ length: 14 }, (_, i) => `Step ${i}`);
  const p = T.progressLines({ progress: { steps: [...steps, { text: "x" }, "y".repeat(121), ""], consultsUsed: 2, consultsMax: 6, capReached: true } });
  assert.deepEqual(p.steps, steps.slice(-10));
  assert.deepEqual([p.consultsUsed, p.consultsMax, p.capReached], [2, 6, true]);
  assert.deepEqual(T.progressLines({ progress: { steps: "nope", consultsUsed: 2.5, consultsMax: "6", capReached: "yes" } }), { steps: [], consultsUsed: 0, consultsMax: 0, capReached: false });
  assert.equal(T.progressLines({}), null);
  assert.equal(T.consultsCount(2, 6), "Experts asked: 2 of 6");
  assert.equal(T.teamStepsSummary(7), "Team steps (7)");
});

test("consult lines: validated names and outcomes only", () => {
  const c = [
    { agent: "ux-designer-apple-hig", displayName: "Zelda", purpose: "advice", outcome: "answered" },
    { agent: "security-engineer", displayName: "Snake", purpose: "review", outcome: "timeout" },
    { agent: "x", displayName: "<img src=x>", purpose: "review", outcome: "failed" },
    { agent: "y", displayName: "Evil", purpose: "approve", outcome: "answered" },
  ];
  assert.equal(T.consultedLine(c), "Consulted: Zelda (advice, answered), Snake (review, didn't answer in time), x (review, couldn't answer).");
  assert.equal(T.missedLine(c), "Snake and x didn't answer, so they didn't review this.");
  assert.equal(T.missedLine([c[0]]), null);
  assert.equal(T.consultedLine([]), null);
  assert.equal(T.capNote(6), "The team stopped at its limit of 6 expert consultations, so some experts didn't review this. Read the diff with extra care.");
  assert.equal(T.capNoProposal(6), "The team reached its limit of 6 expert consultations before it finished. Nothing was changed. Try a smaller request, or ask one agent directly.");
});

test("account slot email: shape-checked before display", () => {
  assert.equal(T.slotEmail("owner@example.com"), "owner@example.com");
  for (const bad of [null, "", "no-at-sign", "a b@c.d", "a@b\n", "x".repeat(250) + "@b.cd", 7]) assert.equal(T.slotEmail(bad), null, String(bad));
});

test("Agents page markup: slot instead of the Account nav item; team controls present", () => {
  const html = readFileSync("public/agents/index.html", "utf8");
  assert.doesNotMatch(html, /<li><a href="\/account\/">Account<\/a><\/li>/);
  assert.match(html, /<a class="account-slot" id="account-slot" href="\/account\/"><span class="account-slot__text" id="account-slot-text">Sign in<\/span><\/a>/);
  assert.match(html, /<ol class="team-steps" id="job-steps"><\/ol>/);
  assert.doesNotMatch(html.match(/<ol[^>]*id="job-steps"[^>]*>/)[0], /aria-live|role=/, "the step list is not a live region");
  assert.match(html, /id="btn-team" type="button" hidden>Run with the team</);
  assert.match(html, />Other agents</);
  assert.doesNotMatch(html, /\b1[0-9] daily\b/, "no limit typed in HTML");
});
