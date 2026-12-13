# Knowledge: agent-builder

1. `docs/subagent-and-skill-format.md`: every front-matter field we use, skill rules, the YAML quoting gotcha.
2. `examples/agent-template.md`: a new expert, ready to copy into `.claude/agents/` (rename everywhere, add a knowledge folder, add it to docs/expert-roster.md).
3. `examples/agent-template.test.mjs`: checks the template with the team test's rules. The real check for live agents is `test/team.test.mjs` (`npm test`).
Conventions: skill `claude-code-agent-authoring`.
