// Agents page (/agents/, ux-spec § 5) with route mocks only: a configured
// config.mjs and a fake supabase-js stand in for sign-in, and every /api/*
// call is answered here. No real network (e2e/fixtures.mjs aborts the rest).
import { test, expect, axeViolations, horizontalOverflow, usePlaceholderConfig } from "./fixtures.mjs";

const SHA = "c".repeat(40);
const JOB = "a".repeat(32);
const PROPOSAL = "b".repeat(32);

const CONFIG = `export const SUPABASE_URL = "https://abcdefghijklmnop.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_TESTONLY_notarealkey";
export const CALLBACK_PATH = "/agents/callback/";
export const SUPABASE_JS_VERSION = "2.119.2";
export function isSupabaseConfigured() { return true; }`;

const fakeSupabase = (signedIn) => `window.supabase = { createClient: () => ({ auth: {
  getSession: async () => ({ data: { session: ${signedIn ? '{ access_token: "aaa.bbb.ccc" }' : "null"} }, error: null }),
  signOut: async () => ({ error: null }) } }) };`;

const AGENTS = {
  agents: [
    { name: "qa-engineer", displayName: "Lara", role: "the QA engineer", personality: "Methodical bug hunter.", model: "sonnet", modelId: "claude-sonnet-5-5", skills: [], knowledge: ["knowledge/qa-engineer/README.md", "knowledge/qa-engineer/docs/a.md"] },
    { name: "security-engineer", displayName: "Snake", role: "the security engineer", personality: "Calm.", model: "opus", modelId: "claude-opus-5-5", skills: [], knowledge: ["knowledge/security-engineer/README.md"] },
  ],
};

const PROPOSAL_BODY = {
  id: PROPOSAL, agent: "qa-engineer", summary: "Fix the footer <b>text</b>.", status: "pending", branch: "main", baseSha: "1".repeat(40),
  createdAt: "2026-12-13T00:00:00.000Z", refused: [], approvals: { used: 3, cap: 12 }, commit: null,
  files: [{ path: "public/index.html", change: "changed", refused: false, hunks: [{ oldStart: 4, newStart: 4, lines: [
    { op: " ", text: "<footer>" }, { op: "-", text: "<p>Old</p>" }, { op: "+", text: "<p>New <img src=x onerror=alert(1)></p>" }, { op: " ", text: "</footer>" }] }] }],
};

async function setup(page, { signedIn = true, agents = { status: 200, body: AGENTS } } = {}) {
  const calls = [];
  await page.route("**/js/config.mjs", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: CONFIG }));
  await page.route("**/vendor/supabase-js-2.119.2/supabase.js", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: fakeSupabase(signedIn) }));
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    calls.push({ method: req.method(), path: url.pathname, auth: req.headers().authorization, body: req.postData() });
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/api/agents") return json(agents.status, agents.body);
    if (url.pathname === "/api/chat") {
      const lines = [{ type: "text", text: "Hello " }, { type: "text", text: "from Lara." }, { type: "done" }];
      return route.fulfill({ status: 200, contentType: "application/x-ndjson", body: lines.map((l) => JSON.stringify(l)).join("\n") + "\n" });
    }
    if (url.pathname === "/api/jobs") return json(202, { jobId: JOB, status: "queued" });
    if (url.pathname === `/api/jobs/${JOB}`) return json(200, { status: "done", reply: "I proposed a footer fix.", proposalId: PROPOSAL, error: null });
    if (url.pathname === `/api/proposals/${PROPOSAL}` && req.method() === "GET") return json(200, page.__proposal ?? PROPOSAL_BODY);
    if (url.pathname === `/api/proposals/${PROPOSAL}` && req.method() === "DELETE") return json(200, { status: "rejected" });
    if (url.pathname === "/api/approve") {
      if (page.__approve === "abort") return route.abort("connectionreset");
      return page.__approve
        ? json(page.__approve.status, page.__approve.body)
        : json(200, { status: "approved", commit: { sha: SHA, shortSha: "ccccccc", url: `https://github.com/o/r/commit/${SHA}` }, approvals: { used: 4, cap: 12 } });
    }
    return json(404, { error: "Not found." });
  });
  return calls;
}

test("not signed in: asks to sign in and shows no agent names", async ({ page }) => {
  const calls = await setup(page, { signedIn: false });
  await page.goto("/agents/");
  await expect(page.getByText("Sign in to use the Agents page.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to sign in" })).toHaveAttribute("href", "/account/");
  await expect(page.getByText("Lara")).toHaveCount(0);
  expect(calls).toEqual([]);
  expect(await axeViolations(page)).toEqual([]);
});

test("not authorised (403): one message, never which check failed", async ({ page, net }) => {
  net.allowConsoleErrors(); // the browser logs the expected 403
  await setup(page, { agents: { status: 403, body: { error: "Not allowed." } } });
  await page.goto("/agents/");
  await expect(page.getByRole("heading", { level: 1, name: "No access" })).toBeVisible();
  await expect(page.getByText("This page is only for the site owner.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to the Radar" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

test("sign-in not configured: says agents aren't set up", async ({ page }) => {
  await usePlaceholderConfig(page);
  await page.goto("/agents/");
  await expect(page.getByText("Agents aren't set up yet.")).toBeVisible();
});

test("agent list and a streamed chat reply", async ({ page }) => {
  const calls = await setup(page);
  await page.goto("/agents/");
  await expect(page.getByRole("heading", { name: "Choose an agent" })).toBeVisible();
  await expect(page.locator("#agent-list > li")).toHaveCount(2);
  await expect(page.getByText("2 files")).toBeVisible();
  // Each card names the model in words; the colour only follows it.
  const lara = page.locator("#agent-list > li").first();
  await expect(lara.locator(".agent-tag--model")).toHaveText("Modelsonnet (claude-sonnet-5-5)");
  await expect(lara.locator(".agent-avatar")).toHaveAttribute("aria-hidden", "true");
  await expect(lara.locator(".agent-card")).toHaveAttribute("data-model", "sonnet");
  // Cards still fit with a wide font at 200% text (Linux CI fonts are wider).
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
    document.documentElement.style.setProperty("--font-sans", "Verdana, 'DejaVu Sans', sans-serif");
  });
  const wide = await horizontalOverflow(page);
  expect(wide.scrollWidth, "agent list at 200% text").toBeLessThanOrEqual(wide.clientWidth);
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; document.documentElement.style.removeProperty("--font-sans"); });
  expect(await axeViolations(page), "axe on the agent list").toEqual([]);

  await page.getByRole("button", { name: "Chat with Lara" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Lara" })).toBeFocused();
  await expect(page.locator("#chat-meta")).toHaveText("the QA engineer · sonnet (claude-sonnet-5-5)");
  await page.getByLabel("Message").fill("What do you test first?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("log")).toContainText("Hello from Lara.");
  await expect(page.locator("#status")).toHaveText("Reply received.");
  const chat = calls.find((c) => c.path === "/api/chat");
  expect(chat.auth).toBe("Bearer aaa.bbb.ccc");
  expect(JSON.parse(chat.body)).toEqual({ agent: "qa-engineer", messages: [{ role: "user", text: "What do you test first?" }] });
  expect(await axeViolations(page), "axe on the chat").toEqual([]);
});

test("background task -> proposal diff as text -> Approve sends only the id", async ({ page }) => {
  const calls = await setup(page);
  await page.goto("/agents/");
  await page.getByRole("button", { name: "Chat with Lara" }).click();
  await page.getByLabel("Message").fill("Fix the footer.");
  await page.getByRole("button", { name: "Run in background" }).click();
  await expect(page.getByRole("heading", { name: "Proposed change" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("log")).toContainText("I proposed a footer fix.");
  await expect(page.getByText("Fix the footer <b>text</b>.")).toBeVisible(); // rendered as text
  await expect(page.getByText("public/index.html, changed")).toBeVisible();
  const diff = page.locator("pre.code-block");
  await expect(diff).toContainText("- <p>Old</p>");
  await expect(diff).toContainText("+ <p>New <img src=x onerror=alert(1)></p>");
  await expect(diff.locator("img")).toHaveCount(0);
  await expect(diff.locator(".diff__line--add .visually-hidden")).toHaveText("Added: ");
  await expect(page.getByText("Approving will: commit 1 file to main; start a live deploy of the site (uses 15 of 300 monthly Netlify credits). 3 of 12 approvals used.")).toBeVisible();
  const approve = page.getByRole("button", { name: "Approve and publish" });
  await expect(approve).toBeDisabled();
  expect(await axeViolations(page), "axe on the proposal").toEqual([]);
  const o = await horizontalOverflow(page); // only the diff <pre> may scroll sideways
  expect(o.scrollWidth).toBeLessThanOrEqual(o.clientWidth);

  await page.getByLabel("I have read the diff").check();
  await approve.click();
  await expect(page.getByText("Published. Commit ccccccc. A deploy is starting; the live site updates in a few minutes.")).toBeVisible();
  await expect(page.getByRole("link", { name: "View the commit" })).toHaveAttribute("href", `https://github.com/o/r/commit/${SHA}`);
  const ap = calls.filter((c) => c.path === "/api/approve");
  expect(ap).toHaveLength(1);
  expect(JSON.parse(ap[0].body)).toEqual({ proposalId: PROPOSAL });
  const job = calls.find((c) => c.path === "/api/jobs");
  expect(JSON.parse(job.body).messages.at(-1)).toEqual({ role: "user", text: "Fix the footer." });
});

test("Approve when main moved: nothing published, ask again", async ({ page, net }) => {
  net.allowConsoleErrors(); // the browser logs the expected 409
  await setup(page);
  page.__approve = { status: 409, body: { code: "base_moved", error: "x" } };
  await page.goto("/agents/");
  await page.getByRole("button", { name: "Chat with Lara" }).click();
  await page.getByLabel("Message").fill("Fix the footer.");
  await page.getByRole("button", { name: "Run in background" }).click();
  await page.getByLabel("I have read the diff").check({ timeout: 15_000 });
  await page.getByRole("button", { name: "Approve and publish" }).click();
  await expect(page.getByText("The site changed since this proposal was made. Nothing was published. Ask the agent to propose it again.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve and publish" })).toBeHidden();
});

test("Reject changes nothing", async ({ page }) => {
  const calls = await setup(page);
  await page.goto("/agents/");
  await page.getByRole("button", { name: "Chat with Lara" }).click();
  await page.getByLabel("Message").fill("Fix the footer.");
  await page.getByRole("button", { name: "Run in background" }).click();
  await page.getByRole("button", { name: "Reject" }).click({ timeout: 15_000 });
  await expect(page.getByText("Proposal rejected. Nothing was changed.")).toBeVisible();
  expect(calls.filter((c) => c.path === "/api/approve")).toHaveLength(0);
});

async function openProposal(page) {
  await page.goto("/agents/");
  await page.getByRole("button", { name: "Chat with Lara" }).click();
  await page.getByLabel("Message").fill("Fix the footer.");
  await page.getByRole("button", { name: "Run in background" }).click();
  await expect(page.getByRole("heading", { name: "Proposed change" })).toBeVisible({ timeout: 15_000 });
}

test("all approvals used: no checkbox or Approve, the cap text instead", async ({ page }) => {
  await setup(page);
  page.__proposal = { ...PROPOSAL_BODY, approvals: { used: 12, cap: 12 } };
  await openProposal(page);
  await expect(page.getByText("All 12 approvals are used. No more changes can be published from this page.")).toBeVisible();
  await expect(page.getByLabel("I have read the diff")).toBeHidden();
  await expect(page.getByRole("button", { name: "Approve and publish" })).toBeHidden();
  await expect(page.locator("#status")).toHaveText(""); // the "takes a while" line is gone once the job ended
});

test("a proposal that is no longer pending says so", async ({ page }) => {
  await setup(page);
  page.__proposal = { ...PROPOSAL_BODY, status: "approved" };
  await openProposal(page);
  await expect(page.getByText("This proposal was already approved or rejected.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve and publish" })).toBeHidden();
});

test("Approve with a network error: can't confirm, check the repository", async ({ page, net }) => {
  net.allowConsoleErrors(); // the aborted request is logged
  await setup(page);
  page.__approve = "abort";
  await openProposal(page);
  await page.getByLabel("I have read the diff").check();
  await page.getByRole("button", { name: "Approve and publish" }).click();
  const status = page.locator("#approve-status");
  await expect(status).toHaveText("Couldn't confirm the result. Check the repository's commits before trying again.");
  await expect(status).toBeFocused();
});
