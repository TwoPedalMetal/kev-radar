// Checks the agent team's files: every agent and skill has valid front matter,
// every skill an agent preloads exists, only the orchestrator can delegate, and
// the roster doc lists every agent. Catches typos that would make Claude Code
// silently skip a skill or an agent.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AGENTS = path.join(ROOT, ".claude", "agents");
const SKILLS = path.join(ROOT, ".claude", "skills");
const MODELS = new Set(["opus", "sonnet", "haiku"]);
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Skills bundled with Claude Code. A project skill with the same name is
// hidden by the built-in one, so agents that preload it get the wrong text.
// Add names here when Claude Code ships new built-in skills.
const BUILT_IN_SKILLS = new Set([
  "claude-api", "code-review", "simplify", "security-review", "init", "run",
  "loop", "update-config", "keybindings-help", "fewer-permission-prompts",
  "session-start-hook", "plugin-authoring", "dataviz",
]);

// Minimal front-matter reader for the subset of YAML these files use:
// `key: value`, `key: "json string"` and `key:` followed by `  - item` lines.
function frontMatter(file) {
  const text = fs.readFileSync(file, "utf8");
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, `${file}: missing front matter`);
  const data = {};
  let listKey = null;
  for (const line of m[1].split("\n")) {
    const item = line.match(/^ {2}- (.+)$/);
    if (item && listKey) {
      data[listKey].push(item[1].trim());
      continue;
    }
    const kv = line.match(/^([A-Za-z-]+):\s*(.*)$/);
    assert.ok(kv, `${file}: unreadable front-matter line: ${line}`);
    const [, key, raw] = kv;
    if (raw === "") {
      data[key] = [];
      listKey = key;
    } else {
      data[key] = raw.startsWith('"') ? JSON.parse(raw) : raw;
      listKey = null;
    }
  }
  return { data, body: text.slice(m[0].length) };
}

const agentFiles = fs.readdirSync(AGENTS).filter((f) => f.endsWith(".md"));
const skillDirs = fs
  .readdirSync(SKILLS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

test("there is a team: an orchestrator and at least one expert", () => {
  assert.ok(agentFiles.includes("orchestrator.md"));
  assert.ok(agentFiles.length > 1);
});

for (const file of agentFiles) {
  test(`agent ${file} is well formed`, () => {
    const { data, body } = frontMatter(path.join(AGENTS, file));
    assert.match(data.name, NAME_RE);
    assert.equal(`${data.name}.md`, file, "file name should match name");
    assert.ok(data.description && data.description.length > 40, "description says when to delegate");
    assert.ok(MODELS.has(data.model), `model must be one of ${[...MODELS]}`);
    assert.ok(Array.isArray(data.skills) && data.skills.length > 0, "skills list");
    assert.ok(data.skills.length <= 32, "only the first 32 skills are preloaded");
    assert.equal(new Set(data.skills).size, data.skills.length, "no duplicate skills");
    for (const s of data.skills) {
      assert.ok(skillDirs.includes(s), `skill ${s} does not exist in .claude/skills`);
    }
    for (const s of ["kev-radar-context", "change-proposal-protocol"]) {
      assert.ok(data.skills.includes(s), `every agent preloads ${s}`);
    }
    if (data.name === "orchestrator") {
      assert.equal(data.disallowedTools, undefined, "orchestrator must be able to delegate");
    } else {
      assert.equal(data.disallowedTools, "Agent", "experts hand work back through the orchestrator");
    }
    assert.ok(body.trim().length > 200, "system prompt body");
  });
}

for (const dir of skillDirs) {
  test(`skill ${dir} is well formed`, () => {
    const file = path.join(SKILLS, dir, "SKILL.md");
    assert.ok(fs.existsSync(file), "SKILL.md exists");
    const { data, body } = frontMatter(file);
    assert.equal(data.name, dir, "name matches folder");
    assert.ok(data.description, "description");
    assert.ok(data.description.length <= 1536, "description fits the skill listing cap");
    assert.notEqual(data["disable-model-invocation"], "true", "preloaded skills must stay model-invocable");
    assert.ok(body.trim().length > 100, "skill body");
  });
}

test("no project skill shares a name with a built-in Claude Code skill", () => {
  const clashes = skillDirs.filter((name) => BUILT_IN_SKILLS.has(name));
  assert.deepEqual(clashes, [], "rename these skills (e.g. add a kev- prefix)");
});

test("every skill is preloaded by at least one agent", () => {
  const used = new Set(
    agentFiles.flatMap((f) => frontMatter(path.join(AGENTS, f)).data.skills),
  );
  for (const dir of skillDirs) assert.ok(used.has(dir), `${dir} is unused`);
});

test("the roster doc lists every agent", () => {
  const roster = fs.readFileSync(path.join(ROOT, "docs", "expert-roster.md"), "utf8");
  for (const file of agentFiles) {
    const name = file.replace(/\.md$/, "");
    assert.ok(roster.includes(`\`${name}\``), `${name} missing from docs/expert-roster.md`);
  }
});

// Step 8: every agent has a knowledge folder (README, docs/ with sources,
// examples/) and is told to read it before answering.
const KNOWLEDGE = path.join(ROOT, "knowledge");

for (const file of agentFiles) {
  const name = file.replace(/\.md$/, "");
  test(`agent ${name} has a knowledge folder and reads it first`, () => {
    const dir = path.join(KNOWLEDGE, name);
    assert.ok(fs.existsSync(path.join(dir, "README.md")), `knowledge/${name}/README.md`);
    const docs = fs.readdirSync(path.join(dir, "docs")).filter((f) => f.endsWith(".md"));
    assert.ok(docs.length > 0, `knowledge/${name}/docs/ has notes`);
    for (const d of docs) {
      const text = fs.readFileSync(path.join(dir, "docs", d), "utf8");
      assert.match(text, /https:\/\//, `${d} cites a source URL`);
      assert.match(text, /20\d\d-\d\d-\d\d/, `${d} gives a retrieval date`);
    }
    assert.ok(fs.readdirSync(path.join(dir, "examples")).length > 0, `knowledge/${name}/examples/`);
    const { body } = frontMatter(path.join(AGENTS, file));
    assert.ok(body.includes("## Before you answer"), "Before you answer section");
    assert.ok(body.includes(`knowledge/${name}/`), "points at its own knowledge folder");
  });
}

test("no knowledge folder without an agent", () => {
  for (const dir of fs.readdirSync(KNOWLEDGE)) {
    assert.ok(agentFiles.includes(`${dir}.md`), `knowledge/${dir} has no agent`);
  }
});

// Step 9: every agent has a name and personality, and docs/agent-brains.md
// matches the agent files (name and model).
const brains = fs.readFileSync(path.join(ROOT, "docs", "agent-brains.md"), "utf8");

for (const file of agentFiles) {
  const name = file.replace(/\.md$/, "");
  test(`agent ${name} has a name, a personality and a matching brains row`, () => {
    const { data, body } = frontMatter(path.join(AGENTS, file));
    const first = body.match(/You are ([A-Z][a-z]+), /);
    assert.ok(first, "body starts with 'You are <Name>, ...'");
    assert.match(body, /## Personality\n\n\S/, "Personality section");
    const row = brains.split("\n").find((l) => l.startsWith(`| \`${name}\` |`));
    assert.ok(row, `${name} row in docs/agent-brains.md`);
    const cells = row.split("|").map((c) => c.trim());
    assert.ok(cells[2].startsWith(`${first[1]} `), `brains name ${cells[2]} matches ${first[1]}`);
    assert.equal(cells[3], data.model, "brains model matches the agent file");
  });
}

test("agent names are unique", () => {
  const names = agentFiles.map((f) => frontMatter(path.join(AGENTS, f)).body.match(/You are ([A-Z][a-z]+), /)?.[1]);
  assert.equal(new Set(names).size, names.length);
});
