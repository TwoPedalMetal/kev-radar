---
name: change-proposal-protocol
description: How any agent proposes a code or content change in KEV Radar. Use before writing or proposing any change to the repository.
user-invocable: false
---

# Proposing a change

1. Keep it small: one logical change. Say what changes and why in two or three sentences.
2. Touch only allowed paths. Never propose changes to: `netlify/**` or `netlify.toml` (unless you are netlify-engineer or agent-console-engineer working in a Claude Code session, with security-engineer review), `.github/**`, `package.json`, `package-lock.json`, `.npmrc`, `CLAUDE.md`, `.claude/**`, `knowledge/**`. From the live Agents page these paths are always refused.
3. Include or update tests (`test/*.test.mjs`) for behaviour changes. Run `npm test` in a Claude Code session before handing back.
4. Never commit or push to `main` yourself. In a Claude Code session, changes go on a `claude/` branch and a pull request; the human merges. On the live Agents page, call `propose_change`; only the human's Approve commits.
5. List which review gates apply (docs/expert-roster.md § 5) and hand back to the orchestrator.
6. Never put secrets, personal names, usernames or email addresses in files under `public/`.

Hand-back format:
```
Summary: <what and why>
Files: <paths>
Tests: <added/updated, result of npm test>
Reviews needed: <agents>
Open questions: <for the human, or "none">
```
