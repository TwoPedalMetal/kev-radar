import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { withDeadline } from "./deadline.mjs";

test("a slow call fails with a clear error at 25 s, and is aborted", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let signal;
  const p = withDeadline((s) => { signal = s; return new Promise(() => {}); }, 25_000, "Claude call");
  mock.timers.tick(24_999);
  assert.equal(signal.aborted, false);
  mock.timers.tick(1);
  await assert.rejects(p, /Claude call took longer than 25 s/);
  assert.equal(signal.aborted, true);
  mock.timers.reset();
});

test("a fast call returns its value", async () => {
  assert.equal(await withDeadline(async () => 42, 25_000), 42);
});
