import { test } from "node:test";
import assert from "node:assert/strict";
import { planWaves } from "./waves.mjs";

// The plan in wave-plan-ransomware-filter.md.
const plan = [
  { id: "ux-flow", agent: "ux-designer-apple-hig", needs: [] },
  { id: "data-filter", agent: "kev-data-integrator", needs: [] },
  { id: "visual", agent: "ui-designer-apple-liquid-glass", needs: ["ux-flow"] },
  { id: "build", agent: "responsive-web-engineer", needs: ["ux-flow", "visual", "data-filter"] },
  { id: "qa", agent: "qa-engineer", needs: ["build"] },
  { id: "security-review", agent: "security-engineer", needs: ["build"] },
  { id: "a11y-review", agent: "ux-designer-apple-hig", needs: ["build"] },
];

test("independent work runs together; reviews run in parallel at the end", () => {
  assert.deepEqual(planWaves(plan), [["ux-flow", "data-filter"], ["visual"], ["build"], ["qa", "security-review", "a11y-review"]]);
});

test("cycles and unknown inputs are refused", () => {
  assert.throws(() => planWaves([{ id: "a", needs: ["b"] }, { id: "b", needs: ["a"] }]), /cycle/);
  assert.throws(() => planWaves([{ id: "a", needs: ["x"] }]), /unknown x/);
});
