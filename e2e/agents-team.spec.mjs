// Agents page team mode (ux-spec § 6.4, docs/team-jobs-design.md § 10) and
// the header account slot (§ 6.1). Route mocks only; no real network.
import { test, expect, axeViolations, horizontalOverflow } from "./fixtures.mjs";

const CONFIG = `export const SUPABASE_URL = "https://abcdefghijklmnop.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_TESTONLY_notarealkey";
export const CALLBACK_PATH = "/agents/callback/";
export const SUPABASE_JS_VERSION = "2.119.2";
export function isSupabaseConfigured() { return true; }`;
const EMAIL = "owner.with.a.long.address@example.test";
const fakeSupabase = (email) => `window.supabase = { createClient: () => ({ auth: {
  getSession: async () => ({ data: { session: { access_token: "aaa.bbb.ccc", user: ${email === null ? "{}" : JSON.stringify({ email })} } }, error: null }),
  signOut: async () => ({ error: null }) } }) };`;

const AGENTS = {
  agents: [
    { name: "orchestrator", displayName: "Shepard", role: "the team lead", personality: "Calm.", model: "opus", modelId: "claude-opus-5-5", skills: [], knowledge: [] },
    { name: "qa-engineer", displayName: "Geralt", role: "the QA engineer", personality: "Methodical.", model: "sonnet", modelId: "claude-sonnet-5-5", skills: [], knowledge: [] },
    { name: "security-engineer", displayName: "Snake", role: "the security engineer", personality: "Calm.", model: "opus", modelId: "claude-opus-5-5", skills: [], knowledge: [] },
  ],
  limits: { jobsPerDay: 15, teamJobsPerDay: 5, consultsMax: 6, teamLead: "orchestrator" },
};
const JOB = "a".repeat(32);
const PID = "b".repeat(32);
const EVIL = "Asking <img src=x onerror=alert(1)>…";
const PROGRESS = (steps, used = 2, capReached = false) => ({ steps, consultsUsed: used, consultsMax: 6, capReached });
const CONSULTED = [
  { agent: "qa-engineer", displayName: "Geralt", purpose: "advice", outcome: "answered" },
  { agent: "security-engineer", displayName: "Snake", purpose: "review", outcome: "timeout" },
];
const PROPOSAL = {
  id: PID, agent: "orchestrator", summary: "Tidy the footer.", status: "pending", branch: "main", baseSha: "1".repeat(40),
  createdAt: "2026-12-14T00:00:00.000Z", refused: [], approvals: { used: 1, cap: 12 }, commit: null, summaryBy: "model",
  consulted: CONSULTED,
  reviewWarning: "The security expert didn't review this change to the site's code, so read the changes below with extra care.",
  files: [{ path: "public/index.html", change: "changed", refused: false, hunks: [{ oldStart: 1, newStart: 1, lines: [{ op: "-", text: "<p>a</p>" }, { op: "+", text: "<p>b</p>" }] }] }],
};

// polls: the bodies GET /api/jobs/:id returns in turn (the last repeats).
async function setup(page, { polls = [], start = { status: 202, body: { jobId: JOB, status: "queued" } }, email = EMAIL } = {}) {
  const calls = [];
  let n = 0;
  await page.route("**/js/config.mjs", (r) => r.fulfill({ contentType: "text/javascript", body: CONFIG }));
  await page.route("**/vendor/supabase-js-2.119.2/supabase.js", (r) => r.fulfill({ contentType: "text/javascript", body: fakeSupabase(email) }));
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    calls.push({ method: req.method(), path, body: req.postData() });
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (path === "/api/agents") return json(200, AGENTS);
    if (path === "/api/jobs") return json(start.status, start.body);
    if (path === `/api/jobs/${JOB}`) return json(200, polls[Math.min(n++, polls.length - 1)]);
    if (path === `/api/proposals/${PID}`) return json(200, PROPOSAL);
    if (path === "/api/chat") {
      return route.fulfill({ status: 200, contentType: "application/x-ndjson", body: `${JSON.stringify({ type: "text", text: "Hi." })}\n${JSON.stringify({ type: "done" })}\n` });
    }
    return json(404, { error: "Not found." });
  });
  return calls;
}

test("opens on the Orchestrator's chat; Other agents lists the rest; only the lead has Run with the team", async ({ page }) => {
  await setup(page);
  await page.goto("/agents/");
  await expect(page.getByRole("heading", { level: 2, name: "Shepard" })).toBeVisible();
  const team = page.getByRole("button", { name: "Run with the team" });
  await expect(team).toBeVisible();
  await expect(team).toHaveClass(/btn--primary/);
  await expect(page.getByRole("button", { name: "Send" })).toHaveClass(/btn--secondary/);
  await expect(page.getByRole("button", { name: "Run in background" })).toBeHidden();
  await expect(page.locator("#message-hint")).toHaveText(/It uses one of your 15 daily background jobs \(at most 5 team runs a day\)\./);
  expect(await axeViolations(page), "axe on the lead's chat").toEqual([]);

  await page.getByRole("button", { name: "Other agents" }).click();
  await expect(page.getByRole("heading", { name: "Choose an agent" })).toBeFocused();
  await expect(page.locator("#agent-list > li")).toHaveCount(3);
  await page.getByRole("button", { name: "Chat with Geralt" }).click();
  await expect(page.getByRole("button", { name: "Run with the team" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Run in background" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send" })).toHaveClass(/btn--primary/);
});

test("empty message: field error and focus, no request", async ({ page }) => {
  const calls = await setup(page);
  await page.goto("/agents/");
  await page.getByRole("button", { name: "Run with the team" }).click();
  await expect(page.locator("#message-error")).toHaveText("Describe what you want the team to do.");
  await expect(page.getByLabel("Message")).toBeFocused();
  await expect(page.getByLabel("Message")).toHaveAttribute("aria-invalid", "true");
  expect(calls.filter((c) => c.path === "/api/jobs")).toHaveLength(0);
});

test("team run: posts mode team, shows progress as text, then the proposal with notes and Approve", async ({ page }) => {
  const calls = await setup(page, {
    polls: [
      { status: "running", elapsedSeconds: 4, mode: "team", progress: PROGRESS(["Shepard is planning…", EVIL, "Asking Geralt…"], 2) },
      { status: "running", elapsedSeconds: 7, mode: "team", progress: PROGRESS(["Shepard is planning…", EVIL, "Asking Geralt…", "Geralt answered."], 2) },
      {
        status: "done", reply: "I propose a footer fix.", proposalId: PID, error: null, mode: "team",
        progress: PROGRESS(["Shepard is planning…", EVIL, "Asking Geralt…", "Geralt answered.", "No more consults: limit reached.", "Proposal stored."], 6, true),
        consulted: CONSULTED, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 },
      },
    ],
  });
  await page.goto("/agents/");
  await page.getByLabel("Message").fill("Tidy the footer.");
  await page.getByRole("button", { name: "Run with the team" }).click();
  const body = JSON.parse(calls.find((c) => c.path === "/api/jobs").body);
  expect(body).toEqual({ agent: "orchestrator", messages: [{ role: "user", text: "Tidy the footer." }], mode: "team" });

  const steps = page.locator("#job-steps");
  await expect(page.getByRole("heading", { name: "Team progress" })).toBeVisible({ timeout: 10_000 });
  await expect(steps.locator("li").nth(1)).toHaveText(EVIL); // shown literally
  await expect(steps.locator("img")).toHaveCount(0);
  await expect(steps).not.toHaveAttribute("aria-live");
  await expect(page.locator("#job-status")).toHaveText("Asking Geralt…");
  await expect(page.locator("#job-meta")).toContainText("Experts asked: 2 of 6");
  await expect(steps.locator("li[aria-current=step]")).toHaveText("Asking Geralt…");
  await expect(page.getByRole("button", { name: "Run with the team" })).toBeDisabled();
  await expect(page.locator("#message-hint")).toHaveText("A team job is running. You can start another when it finishes.");
  expect(await axeViolations(page), "axe with steps visible").toEqual([]);

  await expect(page.getByRole("heading", { name: "Proposed change" })).toBeFocused({ timeout: 15_000 });
  await expect(page.locator("#job-status")).toHaveText("The team has finished. Review the proposed change below.");
  await expect(page.getByRole("log")).toContainText("I propose a footer fix.");
  await expect(page.getByRole("log")).toContainText("Consulted: Geralt (advice, answered), Snake (review, didn't answer in time).");
  await expect(page.locator("#team-done summary")).toHaveText("Team steps (6)");
  await expect(page.locator("#team-done")).not.toHaveAttribute("open");
  const notes = page.locator("#proposal-notes");
  await expect(notes).toContainText("The security expert didn't review this change to the site's code, so read the changes below with extra care.");
  await expect(notes).toContainText("The team stopped at its limit of 6 expert consultations, so some experts didn't review this. Read the diff with extra care.");
  await expect(notes).toContainText("Snake didn't answer, so they didn't review this.");
  await expect(page.locator("#proposal-summary-label")).toHaveText("Summary, written by AI (check it against the changes below):");
  await expect(page.locator("#proposal-consulted")).toHaveText("Consulted: Geralt (advice, answered), Snake (review, didn't answer in time).");
  // The consult-cap warning still allows Approve: the owner is the gate.
  await page.getByLabel("I have read the diff").check();
  await expect(page.getByRole("button", { name: "Approve and publish" })).toBeEnabled();
  expect(await axeViolations(page), "axe on the team proposal").toEqual([]);
  const o = await horizontalOverflow(page);
  expect(o.scrollWidth).toBeLessThanOrEqual(o.clientWidth);
});

test("consult cap with no proposal: alert with Try again and Other agents", async ({ page }) => {
  await setup(page, {
    polls: [{ status: "failed", reply: null, proposalId: null, error: { code: "too_many_rounds", message: "x" }, mode: "team", progress: PROGRESS(["No more consults: limit reached."], 6, true), consulted: [], usage: {} }],
  });
  await page.goto("/agents/");
  await page.getByLabel("Message").fill("Do a lot.");
  await page.getByRole("button", { name: "Run with the team" }).click();
  const alert = page.getByRole("alert").filter({ hasText: "The team reached its limit of 6 expert consultations before it finished." });
  await expect(alert).toBeVisible({ timeout: 10_000 });
  await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  await alert.getByRole("button", { name: "Other agents" }).click();
  await expect(page.getByRole("heading", { name: "Choose an agent" })).toBeVisible();
});

test("the 6th team run of the day shows the server's cap text", async ({ page, net }) => {
  net.allowConsoleErrors(); // the 429 is logged by the browser
  await setup(page, { start: { status: 429, body: { code: "cap_team", error: "You've used today's 5 team runs. Try again tomorrow, or run a single agent." } } });
  await page.goto("/agents/");
  await page.getByLabel("Message").fill("Again.");
  await page.getByRole("button", { name: "Run with the team" }).click();
  await expect(page.getByRole("alert")).toContainText("You've used today's 5 team runs. Try again tomorrow, or run a single agent.");
  await expect(page.getByRole("button", { name: "Run with the team" })).toBeEnabled();
});

test("header: account slot shows the email (accessible name 'Account: …'), Sign out kept, no Account nav item", async ({ page }) => {
  await setup(page);
  await page.goto("/agents/");
  const slot = page.locator("a.account-slot");
  await expect(slot).toHaveAttribute("href", "/account/");
  await expect(page.getByRole("link", { name: `Account: ${EMAIL}` })).toBeVisible();
  await expect(slot.locator(".account-slot__text")).toHaveText(EMAIL);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["Radar", "How it works", "Resources"]);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  const o = await horizontalOverflow(page);
  expect(o.scrollWidth).toBeLessThanOrEqual(o.clientWidth);
  const box = await slot.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(24);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(await axeViolations(page), "axe on the header").toEqual([]);
});

test("header: a session without an email shows Account", async ({ page }) => {
  await setup(page, { email: null });
  await page.goto("/agents/");
  await expect(page.getByRole("heading", { level: 2, name: "Shepard" })).toBeVisible();
  await expect(page.locator(".account-slot__text")).toHaveText("Account");
  await expect(page.locator(".account-slot__prefix")).toHaveCount(0);
});
