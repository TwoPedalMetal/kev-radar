---
name: netlify-functions-blobs
description: Netlify Functions and Blobs patterns for the KEV Radar Agents page (deadlines, streaming, background jobs, consistency, rate limits). Use when writing or reviewing anything in netlify/functions or netlify/lib.
user-invocable: false
---

# Functions and Blobs

Research: docs/02-netlify.md.

- v2 syntax: `export default async (req, context) => Response`, `export const config = { path, method, rateLimit }`.
- Every function starts with one shared guard, in this order: wrong method/path 405/404 → not production (`context.deploy.context`) 503 → env var missing 503 → bad/missing token or `getUser` fails 401 → not `super_admin` (or not `SUPER_ADMIN_USER_ID` with one Google identity, D34) 403 → bad input 400 → over a cap 429 → work. Fail closed; no Blobs write before the role check.
- Background trigger (D32): `jobs-start` stores the job `onlyIfNew`, posts `{jobId, sig}` (`HMAC-SHA256(JOB_TRIGGER_SECRET, jobId + "." + createdAt)`) to `${URL}`, never `Host`; the background function checks body ≤ 1 KB, id format, `timingSafeEqual`, `queued` and < 5 min (strong read), claims `onlyIfMatch`, 10-minute deadline (D36).
- Time: Netlify documents 60 s, but streamed functions were cut off at ~30 s in our test. Every synchronous or streamed call gets our own 25 s deadline (`AbortController`).
- Long work: background function (`-background` name or `config.background: true`), returns 202 at once, runs up to 15 min, request payload ≤ 256 KB, retried after 1 and 2 minutes on error. So: store the request in Blobs, pass only a job id, and make the job idempotent (claim it with `onlyIfMatch` before calling Claude).
- Browser polls a status function every 2–3 s; the status function deletes the result once read.
- Blobs: `getStore` is site-wide (shared across deploy contexts). Read job and proposal state with `consistency: "strong"`. Use `onlyIfNew` to create and `onlyIfMatch` (ETag) for counters and state changes.
- Ids: 128-bit random, format-checked before any store lookup.
- Rate limits (D35): we stay on Free, which allows 2 code-based `rateLimit` rules per project (one per function). They go to **chat** and **job start**, 20/60 s per IP each; job status, Approve and the agent list get none and rely on the guard and counters. Blobs counters: 50 chat turns/day, 15 jobs/day, 120 job-minutes/month (D36), Approves 12 in total, no daily cap (D46). Read the deploy log: an invalid rule doesn't fail the deploy.
- Bundle agent files with `[functions] included_files` in `netlify.toml`.
- Test with local fakes; `netlify dev` fails in Claude Code sessions, and running functions locally needs `env -u NODE_OPTIONS`.
