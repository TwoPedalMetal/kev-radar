import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { makeHandler } from "./fail-closed-function.mjs";

const fullEnv = { ANTHROPIC_API_KEY: "sk-test", SUPABASE_URL: "https://x.supabase.co" };
const post = () => new Request("https://example.test/api/x", { method: "POST" });

test("refuses outside production, even with secrets", async () => {
  const work = mock.fn(async () => new Response("ok"));
  const h = makeHandler({ getEnv: (n) => fullEnv[n], work });
  for (const ctx of ["deploy-preview", "branch-deploy", "dev", undefined]) {
    const res = await h(post(), { deploy: { context: ctx } });
    assert.equal(res.status, 403);
  }
  assert.equal(work.mock.callCount(), 0);
});

test("fails closed with 503 when a secret is missing, without naming it", async () => {
  mock.method(console, "error", () => {});
  const work = mock.fn();
  const h = makeHandler({ getEnv: (n) => (n === "SUPABASE_URL" ? fullEnv[n] : undefined), work });
  const res = await h(post(), { deploy: { context: "production" } });
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes("ANTHROPIC"));
  assert.equal(work.mock.callCount(), 0);
});

test("runs the work in production with secrets", async () => {
  const h = makeHandler({ getEnv: (n) => fullEnv[n], work: async () => new Response("ok") });
  const res = await h(post(), { deploy: { context: "production" } });
  assert.equal(await res.text(), "ok");
  assert.equal((await h(new Request("https://example.test/"), { deploy: { context: "production" } })).status, 405);
});
