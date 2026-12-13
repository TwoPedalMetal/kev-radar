# Knowledge: agent-console-engineer

1. `docs/claude-messages-and-tools.md`: model ids, effort, thinking, tool_choice, stop reasons, retries.
2. `docs/github-atomic-commit.md`: the Approve commit, step by step.
3. `docs/background-jobs-and-blobs.md`: long turns without hitting the ~30 s cutoff.
4. `examples/atomic-commit.mjs` + test: the commit flow against a fake GitHub (no network, no token).
5. `examples/agent-manifest.mjs` + test: reads the real `.claude/agents/` and maps models to API ids.
Security rules: skill `agent-console-security` and security-engineer's knowledge folder.
