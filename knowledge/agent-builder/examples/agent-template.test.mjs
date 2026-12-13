// Checks the template with the same rules test/team.test.mjs applies to real agents.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const text = await readFile(new URL("agent-template.md", import.meta.url), "utf8");
const [, fm, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
const meta = {};
let list = null;
for (const line of fm.split("\n")) {
  const item = line.match(/^\s+-\s+(.+)$/);
  if (item && list) { meta[list].push(item[1]); continue; }
  const kv = line.match(/^([A-Za-z]+):\s*(.*)$/);
  if (!kv) continue;
  if (kv[2] === "") { list = kv[1]; meta[list] = []; } else { list = null; meta[kv[1]] = kv[2].startsWith('"') ? JSON.parse(kv[2]) : kv[2]; }
}

test("template front matter follows the team rules", () => {
  assert.match(meta.name, /^[a-z]+(-[a-z0-9]+)*$/);
  assert.ok(meta.description.length > 40);
  assert.ok(["opus", "sonnet", "haiku"].includes(meta.model));
  assert.equal(meta.disallowedTools, "Agent");
  for (const s of ["kev-radar-context", "change-proposal-protocol"]) assert.ok(meta.skills.includes(s));
  for (const s of meta.skills) assert.ok(existsSync(new URL(`../../../.claude/skills/${s}/SKILL.md`, import.meta.url)), s);
});

test("template body has the Before you answer section", () => {
  assert.match(body, /## Before you answer\nRead every file in `knowledge\/example-expert\/`/);
  assert.ok(body.length > 200);
});
