import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { loadAgents, parseAgent } from "./agent-manifest.mjs";

const agentsDir = fileURLToPath(new URL("../../../.claude/agents/", import.meta.url));

test("every real agent maps to a current model id", async () => {
  const agents = await loadAgents(agentsDir);
  assert.ok(agents.length >= 12);
  for (const a of agents) {
    assert.match(a.model, /^claude-(opus|sonnet|haiku)-5-5$/, a.name);
    assert.ok(a.systemPrompt.length > 200, a.name);
    assert.ok(a.firstName && a.personality, `${a.name} has a name and personality`);
  }
  const va = agents.find((a) => a.name === "vulnerability-analyst");
  assert.equal(va.model, "claude-opus-5-5");
  assert.equal(va.firstName, "Samus");
});

test("unknown models are refused", () => {
  assert.throws(() => parseAgent("---\nname: x\nmodel: gpt\n---\nbody"), /unknown model/);
});
