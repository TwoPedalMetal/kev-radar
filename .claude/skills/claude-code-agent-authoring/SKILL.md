---
name: claude-code-agent-authoring
description: Format and conventions for KEV Radar's Claude Code subagents, skills and knowledge folders. Use when creating or editing files in .claude/agents, .claude/skills or knowledge/.
user-invocable: false
---

# Authoring agents and skills

Source: Claude Code docs, "Create custom subagents" and "Extend Claude with skills" (code.claude.com, read 2026-12-13).

**Agent file** `.claude/agents/<name>.md`: YAML front matter, then the system prompt in Markdown. Fields we use:
- `name` (required, lowercase-hyphen, unique), `description` (required: when the orchestrator should delegate to it).
- `model`: `opus`, `sonnet` or `haiku` (aliases), chosen in docs/agent-brains.md.
- `skills`: list of skill names to preload; their full content is injected at startup (first 32 names). Every line is a recurring token cost.
- `disallowedTools: Agent` on every expert, so only the orchestrator delegates. Subagents can otherwise start their own subagents (up to three levels deep).
- The body is the agent's whole system prompt (it does not get Claude Code's system prompt). It does get CLAUDE.md unless `omitClaudeMd: true`.

**Skill** `.claude/skills/<name>/SKILL.md`: front matter `name` (never the name of a skill built into Claude Code, such as `claude-api`, `code-review` or `init`: the built-in one wins and ours is silently hidden; prefix project skills with `kev-` when in doubt; `test/team.test.mjs` keeps a list), `description` (key use first; description + `when_to_use` are capped at 1,536 characters in the listing), `user-invocable: false` for background knowledge. Don't set `disable-model-invocation: true` on a skill an agent preloads (it then can't be preloaded). Keep the body short and imperative; put long reference material in supporting files next to SKILL.md and link them.

**Knowledge** `knowledge/<agent>/docs/` (notes from official docs, each starting with source URL and retrieval date) and `knowledge/<agent>/examples/` (small examples that were actually run).

**Rules for this repo:** agents created during a session may not load until the next session; `test/team.test.mjs` checks every agent's front matter and skill references, so run `npm test` after any change here.
