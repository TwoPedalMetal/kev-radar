# Orchestrating Claude Code subagents

Source: Claude Code docs, Create custom subagents https://code.claude.com/docs/en/sub-agents (cached 2026-12-13; retrieved 2026-12-13).

- A subagent works in **its own fresh context** with the prompt you pass and returns only its result. It doesn't see this conversation, so every hand-off must carry the goal, inputs, constraints, expected output and the skill to follow (team-protocol).
- Subagents spawned from the main conversation start **in the background** by default and run concurrently; launching several in one turn is how a wave runs in parallel.
- Background subagents get a smaller tool set; permission prompts surface in the main session, named by subagent.
- Nesting: a subagent can spawn its own, up to three layers below the main conversation, unless `Agent` is withheld. Our experts have `disallowedTools: Agent`, so only you delegate and every hand-off passes through you.
- `maxTurns` limits an agent; when hit, output comes back marked partial and can be resumed. A finished subagent can receive follow-up messages (resume) instead of starting cold.
- Each spawn starts cold and re-reads what it needs, so spawn only experts whose output is needed; merge small, related tasks into one hand-off.
- Agents added or edited mid-session may not load until the next session (CLAUDE.md, assignment).
