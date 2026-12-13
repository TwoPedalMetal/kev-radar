# Subagent and skill file format

Sources: Claude Code docs, Create custom subagents https://code.claude.com/docs/en/sub-agents and Extend Claude with skills https://code.claude.com/docs/en/skills (both cached 2026-12-13; retrieved 2026-12-13).

**Agent** `.claude/agents/<name>.md`: YAML front matter between `---` lines, then the system prompt in Markdown.
- Required: `name` (lowercase letters and hyphens), `description` (when to delegate).
- Optional fields we use: `model` (`opus`, `sonnet`, `haiku`, `fable`, `inherit` or a full id), `skills` (preloaded in full, first 32 names), `disallowedTools` (removed from the inherited pool; applied before `tools`).
- Others available: `tools`, `permissionMode`, `mcpServers`, `hooks`, `maxTurns`, `effort`, `memory`, `background`, `omitClaudeMd`.
- The body is the agent's system prompt, plus basic environment details; CLAUDE.md still loads unless `omitClaudeMd: true`.
- Omitting `Agent` from `tools`, or listing it in `disallowedTools`, stops the agent spawning subagents.
- Project agents in `.claude/agents/` are checked in and shared.

**Skill** `.claude/skills/<name>/SKILL.md`: front matter + Markdown body.
- `name`, `description` (lead with the key use; `description` + `when_to_use` capped at 1,536 characters in the listing).
- `user-invocable: false` hides it from the `/` menu (background knowledge). Don't use `disable-model-invocation: true` on preloaded skills.
- Body is loaded into context each time, so keep it short; long references go in files beside SKILL.md.

**YAML gotcha found in step 7:** a description containing `: ` must be quoted (we use JSON-style double quotes).
