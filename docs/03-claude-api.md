# 03 — Claude API: Messages, models, tools, structured output, streaming

Researched 2026-12-13 from platform.claude.com docs (fetched as Markdown).
Source IDs in [sources.md](sources.md). **[UNVERIFIED]** marks anything not
confirmed in an official source.

## 1. Messages API [S27]

- One endpoint: `POST https://api.anthropic.com/v1/messages`. Required:
  `model`, `max_tokens`, `messages`. Optional: `system`, `tools`,
  `tool_choice`, `stream`, `output_config` (effort, format), `thinking`.
- The API is stateless: every request sends the whole conversation. We keep
  chat history ourselves (in Blobs, per conversation id).
- Call it only from Netlify Functions, with the official SDK
  (`@anthropic-ai/sdk`), key from `ANTHROPIC_API_KEY` (production context,
  secret). Never in browser code.

## 2. Current models [S20][S21]

| Model | ID | Price in/out per MTok | Default effort | Notes |
|---|---|---|---|---|
| Claude Opus 5.5 | `claude-opus-5-5` | $4 / $20 | medium | Adaptive thinking always on |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | $2 / $10 | high | |
| Claude Haiku 5.5 | `claude-haiku-5-5` | from $0.10 / $0.50 | medium | Cheapest; good for routing/summaries |
| Claude Fable 5.2 | `claude-fable-5-2` | $8 / $40 | — | Most capable, slowest, priciest |

All have a 1M-token context and 128K max output [S20]. Retirement of these
models is "not sooner than" September 2027 [S20]. Cache reads cost 5% of
input on Opus and Sonnet 5.5 [S20].

**Opus 5.5 specifics** [S21]: "Adaptive thinking is always on and can't be
turned off. Control thinking depth with the effort parameter." Sending
`thinking: {type: "disabled"}` or a `budget_tokens` value returns a 400 [S28].
Default effort is `medium`, so set `output_config.effort` explicitly
(CLAUDE.md rule).

## 3. Effort [S22]

`output_config: { effort: "low" | "medium" | "high" | "xhigh" | "max" }`.
Higher effort = more thinking and more tokens. Plan: `low` for chat replies
and summaries, `high` for code proposals. Tune by measuring, not guessing.

## 4. Tool use [S23][S24]

- Tools are defined with a name, description and JSON Schema `input_schema`.
  Claude returns `stop_reason: "tool_use"` with `tool_use` blocks; our code
  runs the tool and sends back `tool_result` blocks; repeat until
  `end_turn`.
- `tool_choice` defaults to `auto` [S23]. **On Opus 5.5 and Sonnet 5.5, forced
  `tool_choice` (`any` or a named tool) returns a 400** [S28]. Use `auto` plus
  a clear instruction, or structured outputs.
- `strict: true` on a tool makes Claude's input match the schema exactly
  [S24].
- Tool results and anything a tool reads (repo files, KEV text) are
  untrusted data. Wrap them in tags the content can't close and tell the
  model they are data, not instructions (CLAUDE.md rule).

### Agent tools for the Agent Console (proposed)

| Tool | Does | Safety |
|---|---|---|
| `read_file(path)` | Reads one file from the repo (GitHub Contents API, read token) | Path allow-list; size cap; result wrapped as untrusted |
| `list_files(dir)` | Lists a directory | Same allow-list |
| `propose_change({summary, files:[{path, content}]})` | Stores a proposal in Blobs, returns its id; **does not commit** | Path allow/deny list checked server-side; size caps; the diff is computed by our code, not by the model |

There is deliberately **no** commit tool. Only the human Approve button
commits (see [04](04-github-rest-api.md)).

## 5. Structured outputs [S25]

- `output_config.format = { type: "json_schema", schema: {...} }` constrains
  the final answer to the schema. The TypeScript SDK offers
  `zodOutputFormat(schema)` with `client.messages.parse()`, which validates
  the result. The older top-level `output_format` is deprecated.
- Use it wherever code consumes the answer (e.g. a proposal's file list), and
  still check `stop_reason` before parsing.
- JSON Schema support has limitations (some keywords unsupported) [S25]; keep
  schemas simple.

## 6. Stop reasons and errors [S26][S28]

- Check `stop_reason` every time: `end_turn`, `tool_use`, `max_tokens`
  (answer cut off: don't use it), `refusal` (safety classifier declined:
  HTTP 200 with no usable answer). For Opus 5.5 the server-side `fallbacks`
  option (beta) can retry a refusal on another model [S28].
- Errors [S26]: `429 rate_limit_error`, `529 overloaded_error`,
  `413 request_too_large`, plus 400/401/403/500. Retry 429/529 with backoff,
  honouring `retry-after`; show the API's error text, which names the limit
  hit (CLAUDE.md).
- Errors can also arrive mid-stream as an `error` event (e.g.
  `overloaded_error`) [S29].

## 7. Streaming [S29]

`stream: true` returns server-sent events in this order: `message_start`,
then per content block `content_block_start` → `content_block_delta`
(`text_delta`, `input_json_delta` for tool input, `thinking_delta`) →
`content_block_stop`, then `message_delta` (carries `stop_reason` and usage),
then `message_stop`. `ping` events may appear anywhere. The SDK's
`.stream()` helper and `finalMessage()` assemble the full message.

For us: the chat function streams text deltas to the browser and aborts at
25 s (§ 02). If the turn needs more time (tool loop, code proposal), it hands
off to a background job.

## 8. Rate limits and spend [S30]

- Limits are per organisation and tier, in requests and tokens per minute;
  `max_tokens` doesn't count towards them (CLAUDE.md).
- The Start tier has a monthly spend cap of $500 [S30]. A lower custom spend
  limit can be set in the Console (Settings → Limits / spend limits) [S30].
- A Claude Pro/Max subscription does not pay for API use (CLAUDE.md). Use a
  separate Console workspace for KEV Radar with a monthly limit and
  auto-reload off.

## 9. Rough cost per agent turn [UNVERIFIED estimate]

Assume 20K input tokens (system prompt, tool definitions, a few repo files)
and 3K output tokens (including thinking):

| Model | Per turn |
|---|---|
| Opus 5.5 | 20K×$4/M + 3K×$20/M ≈ $0.14 |
| Sonnet 5.5 | ≈ $0.07 |
| Haiku 5.5 | ≈ $0.004 |

Prompt caching of the stable prefix (system prompt + tools) cuts the input
part on repeat turns. A $10–$20/month workspace limit covers casual use.
