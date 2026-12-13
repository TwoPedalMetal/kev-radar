import { test } from "node:test";
import assert from "node:assert/strict";
import { claudeTurnUsd, monthly, netlifyCredits } from "./cost-model.mjs";

test("per-turn costs match docs/03-claude-api.md § 9", () => {
  assert.equal(claudeTurnUsd("opus", 20_000, 3_000).toFixed(2), "0.14");
  assert.equal(claudeTurnUsd("sonnet", 20_000, 3_000).toFixed(2), "0.07");
  assert.equal(claudeTurnUsd("haiku", 20_000, 3_000).toFixed(4), "0.0035");
});

test("prompt caching cuts the input part", () => {
  // 15K of 20K input tokens cached: 0.14 → 0.083. Output (incl. thinking) is now most of the cost.
  assert.equal(claudeTurnUsd("opus", 20_000, 3_000, 15_000).toFixed(3), "0.083");
});

test("deploys, not visitors, dominate Netlify credits", () => {
  const quiet = monthly({ visitors: 0, adminTurns: 100, model: "opus", deploys: 4 });
  const busy = monthly({ visitors: 100_000, adminTurns: 100, model: "opus", deploys: 4 });
  assert.deepEqual(quiet, busy);
  assert.equal(quiet.usd, 14);
  assert.equal(quiet.credits, 65.6); // 60 for deploys + ~5.6 for 2,000 function-seconds
  assert.equal(netlifyCredits({ deploys: 20, functionSeconds: 0 }), 300);
  assert.equal(monthly({ visitors: 0, adminTurns: 0, model: "opus", deploys: 21 }).withinFree, false);
});
