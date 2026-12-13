---
name: netlify-functions-blobs
description: Netlify Functions and Blobs patterns for the KEV Radar Agents page (deadlines, streaming, background jobs, consistency, rate limits). Use when writing or reviewing anything in netlify/functions or netlify/lib.
user-invocable: false
---

# Functions and Blobs

Research: docs/02-netlify.md.

- v2 syntax: `export default async (req, context) => Response`, `export const config = { path, method, rateLimit }`.
- Every function starts with: production-context check (`context.deploy.context === "production"`, else 503), required env vars present (else 503), then the Supabase token and role check (401/403). Fail closed.
- Time: Netlify documents 60 s, but streamed functions were cut off at ~30 s in our test. Every synchronous or streamed call gets our own 25 s deadline (`AbortController`).
- Long work: background function (`-background` name or `config.background: true`), returns 202 at once, runs up to 15 min, request payload ≤ 256 KB, retried after 1 and 2 minutes on error. So: store the request in Blobs, pass only a job id, and make the job idempotent (claim it with `onlyIfMatch` before calling Claude).
- Browser polls a status function every 2–3 s; the status function deletes the result once read.
- Blobs: `getStore` is site-wide (shared across deploy contexts). Read job and proposal state with `consistency: "strong"`. Use `onlyIfNew` to create and `onlyIfMatch` (ETag) for counters and state changes.
- Ids: 128-bit random, format-checked before any store lookup.
- Rate limits: Free allows 2 code-based `rateLimit` rules per project; per-user and per-day caps are our own counters in Blobs.
- Bundle agent files with `[functions] included_files` in `netlify.toml`.
- Test with local fakes; `netlify dev` fails in Claude Code sessions, and running functions locally needs `env -u NODE_OPTIONS`.
