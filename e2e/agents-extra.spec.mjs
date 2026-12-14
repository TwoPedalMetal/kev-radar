// Extra Agents-page paths not in agents.spec.mjs: agent list failure + Retry,
// and a proposal that touches a protected path (no Approve button).
import { test, expect, axeViolations } from "./fixtures.mjs";

const CONFIG = `export const SUPABASE_URL = "https://abcdefghijklmnop.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_TESTONLY_notarealkey";
export const CALLBACK_PATH = "/agents/callback/";
export const SUPABASE_JS_VERSION = "2.119.2";
export function isSupabaseConfigured() { return true; }`;
const FAKE = `window.supabase = { createClient: () => ({ auth: {
  getSession: async () => ({ data: { session: { access_token: "aaa.bbb.ccc" } }, error: null }),
  signOut: async () => ({ error: null }) } }) };`;
const AGENTS = { agents: [{ name: "qa-engineer", displayName: "Lara", role: "the QA engineer", personality: "x", model: "sonnet", modelId: "claude-sonnet-5-5", skills: [], knowledge: ["knowledge/qa-engineer/README.md"] }] };
const JOB = "a".repeat(32), PID = "b".repeat(32);

async function base(page, handler) {
  await page.route("**/js/config.mjs", (r) => r.fulfill({ contentType: "text/javascript", body: CONFIG }));
  await page.route("**/vendor/supabase-js-2.119.2/supabase.js", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE }));
  await page.route("**/api/**", (r) => handler(r, new URL(r.request().url()).pathname));
}
const json = (r, status, body) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

test("agent list failure shows the fixed message and Retry recovers", async ({ page, net }) => {
  net.allowConsoleErrors(); // the 503 is logged by the browser
  let n = 0;
  await base(page, (r, p) => (p === "/api/agents" ? (n++ === 0 ? json(r, 500, { error: "x" }) : json(r, 200, AGENTS)) : json(r, 404, {})));
  await page.goto("/agents/");
  await expect(page.getByText("Unable to load the agent list. Select Retry.")).toBeVisible();
  expect(await axeViolations(page), "axe on the failure state").toEqual([]);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("button", { name: "Chat with Lara" })).toBeVisible();
});

test("a proposal touching a protected file: alert, no Approve button", async ({ page }) => {
  const proposal = { id: PID, agent: "qa-engineer", summary: "Edit a protected file.", status: "pending", branch: "main", baseSha: "1".repeat(40),
    createdAt: "2026-12-13T00:00:00.000Z", refused: ["netlify.toml"], approvals: { used: 0, cap: 12 }, commit: null,
    files: [{ path: "netlify.toml", change: "changed", refused: true, hunks: [] }] };
  await base(page, (r, p) => {
    if (p === "/api/agents") return json(r, 200, AGENTS);
    if (p === "/api/jobs") return json(r, 202, { jobId: JOB, status: "queued" });
    if (p === `/api/jobs/${JOB}`) return json(r, 200, { status: "done", reply: "done", proposalId: PID, error: null });
    if (p === `/api/proposals/${PID}`) return json(r, 200, proposal);
    return json(r, 404, {});
  });
  await page.goto("/agents/");
  await page.getByRole("button", { name: "Chat with Lara" }).click();
  await page.getByLabel("Message").fill("Change it.");
  await page.getByRole("button", { name: "Run in background" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This change touches a protected file (netlify.toml), so it can't be approved." })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Approve and publish" })).toHaveCount(0);
  expect(await axeViolations(page), "axe on the refused proposal").toEqual([]);
});
