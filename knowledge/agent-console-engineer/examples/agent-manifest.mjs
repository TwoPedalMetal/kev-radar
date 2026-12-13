// Worked example: build the Agents page's list of agents from .claude/agents/*.md.
// The page shows each agent's id, first name, model and personality; the body becomes the system prompt.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export const MODEL_IDS = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };

export function parseAgent(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error("no front matter");
  const meta = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([A-Za-z]+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2];
    if (v.startsWith('"')) v = JSON.parse(v);
    meta[kv[1]] = v;
  }
  const model = MODEL_IDS[meta.model];
  if (!model) throw new Error(`unknown model ${meta.model}`);
  const body = m[2].trim();
  const firstName = body.match(/^You are ([A-Z][a-z]+), /)?.[1] ?? null;
  const personality = body.match(/## Personality\n\n([^\n]+)/)?.[1] ?? null;
  return { name: meta.name, firstName, personality, description: meta.description, model, systemPrompt: body };
}

export async function loadAgents(dir) {
  const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
  return Promise.all(files.map(async (f) => parseAgent(await readFile(join(dir, f), "utf8"))));
}
