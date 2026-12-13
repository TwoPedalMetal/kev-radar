# Claude Messages API for the Agents page

Sources (retrieved 2026-12-13; full notes in docs/03-claude-api.md):
- Messages API https://platform.claude.com/docs/en/api/messages/create
- Models https://platform.claude.com/docs/en/about-claude/models/overview
- Effort https://platform.claude.com/docs/en/build-with-claude/effort
- Tool use https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview
- Strict tool use https://platform.claude.com/docs/en/agents-and-tools/tool-use/strict-tool-use
- Structured outputs https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- Errors https://platform.claude.com/docs/en/api/errors
- Streaming https://platform.claude.com/docs/en/build-with-claude/streaming
- Anthropic's `claude-api` skill bundled with Claude Code (model table cached 2026-11-03)

Model ids (exact strings, no date suffix): `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`.
Agent front matter `model: opus|sonnet|haiku` maps to those (see `examples/agent-manifest.mjs`).

| Fact | Consequence for our code |
|---|---|
| Opus 5.5 always thinks; `thinking: {type: "disabled"}` or `budget_tokens` → 400 | Omit `thinking` or send `{type: "adaptive"}` |
| Effort default on Opus 5.5 is `medium` (Sonnet 5.5: `high`) | Always set `output_config.effort` explicitly |
| Forced `tool_choice` (`any` / `tool`) → 400 on Opus 5.5 and Sonnet 5.5 | Use `auto` + `strict: true` tools, or structured outputs |
| `stop_reason` may be `refusal`, `max_tokens`, `tool_use`, `end_turn` | Check it before using content; never commit a truncated proposal |
| 429 / 529 errors | Retry with backoff, honour `retry-after`, show the API's error text |
| `output_config.format` = JSON schema | Use for anything code consumes (proposal objects) |
| Streaming via SSE | Short chat turns stream inside our 25 s deadline; long ones go to a background job |
| Prices per MTok: Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Haiku 5.5 $0.10/$0.50 | Default chat to the agent's own model; budget in docs/03 § 9 |

Untrusted text (chat, repo files, KEV data, advisories) goes inside a random tag
(security-engineer `examples/untrusted-wrap.mjs`) with a system instruction that it is data.
