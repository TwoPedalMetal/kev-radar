# 02 — Netlify: functions, limits, Blobs, secrets on the Free plan

Researched 2026-12-13. Source IDs (`[S9]`) are listed in
[sources.md](sources.md). **[UNVERIFIED]** marks anything not confirmed in an
official source.

## 1. Function limits (documented) [S9]

| Limit | Value |
|---|---|
| Memory | 1024 MB |
| Synchronous function execution | 60 s |
| Scheduled function execution | 30 s |
| Background function execution | 15 min |
| Buffered request/response payload | 6 MB |
| Streamed response | 20 MB |
| Background function request payload | 256 KB |
| Default region | `us-east-2` (Ohio); changing region is Pro and above |

"Streaming functions have a 60-second execution limit and a 20 MB response
size limit" [S10].

### Limit observed in practice (from CLAUDE.md, our own measurement)

Streamed functions were cut off at about **29–30 s** in our heartbeat test,
not 60 s. Design rule: every synchronous or streamed call finishes in under
**25 s** and enforces its own deadline (`AbortController`), so a slow call ends
with a clear error, not a dropped connection. This is stricter than the Beach
Day example, which uses a 55 s deadline [S45].

## 2. Functions API (v2 syntax) [S10]

- A function is a default-exported `async (req: Request, context: Context)`
  returning a `Response`. Export `config` to set `path`, `method`,
  `rateLimit` and others.
- **Streaming:** return a `Response` whose body is a `ReadableStream`.
- `context.deploy.context` tells the function which deploy context it runs in
  (`production`, `deploy-preview`, `branch-deploy`, `dev`); `context.deploy.published`
  says whether it is the published deploy. We use this as a production-only gate.
- `context.waitUntil(promise)` lets work finish after the response is sent.
- `config.rateLimit = { windowLimit, windowSize, aggregateBy, action }`
  attaches a rate-limit rule to the function.

## 3. Background functions [S11]

- Mark with `config.background: true` or a `-background` file-name suffix.
- The caller gets **HTTP 202 immediately**; the function runs up to 15 min.
- On error, Netlify **retries after 1 minute, then after 2 minutes**. Our job
  handler must therefore be idempotent (check job state before calling Claude
  again, or it may pay twice).
- No streaming from a background function; the result must be stored
  somewhere and polled.
- Available on the Free plan [S11].
- Request payload cap is 256 KB [S9], so the browser sends only a job id and
  the chat request is stored in Blobs first.

## 4. Netlify Blobs [S12]

- Key/value store. `getStore(name)` is **site-wide and shared across deploy
  contexts**: a Deploy Preview can read and delete production data.
  `getDeployStore()` is scoped to one deploy.
- **Consistency:** eventual by default; "updates and deletions propagate
  within 60 seconds". Strong consistency can be enabled per store or per read
  (`consistency: "strong"`). For job status polling we need strong reads, or
  the poller may see "pending" for up to a minute after the job finished.
- Concurrency: last write wins. `set(key, value, { onlyIfNew, onlyIfMatch })`
  gives create-only and compare-and-swap (ETag) writes. Use `onlyIfNew` to
  create a job exactly once and `onlyIfMatch` for counters such as the
  Approve cap.
- Limits: key ≤ 600 bytes, object ≤ 5 GB, metadata ≤ 2 KB.

## 5. Environment variables and secrets on the Free plan

- Variables can have **different values per deploy context** (production,
  deploy previews, branch deploys, local) [S13].
- **Scopes** (builds / functions / runtime / post-processing) and "scope
  environment variables per deploy context" are **not on the Free plan** (Pro
  and Enterprise) [S13][S17].
- Values are limited to 5,000 characters; a value set in `netlify.toml`
  overrides the UI [S13].
- **Secrets Controller** [S14]: a variable marked *secret* is write-only in
  the UI and API after creation, must be given explicit contexts, can't have
  the post-processing scope, and is masked in logs. Secret scanning fails a
  build if a secret value appears in build output or the published files
  (`SECRETS_SCAN_ENABLED`, on by default); smart detection of unmarked
  secrets is on paid plans only.

**What it means here:** on Free, the build and every deploy context's functions
can read the same secrets. A Deploy Preview of a malicious or buggy PR (for
example one an agent proposed) could read `GITHUB_TOKEN` and
`ANTHROPIC_API_KEY`. Hence the four layers (also in the Beach Day example
[S45]):

1. Set secrets only for the **production** context and mark them secret.
2. **Turn off Deploy Previews and branch deploys** [S15]: Project
   configuration → Developer settings → Continuous deployment → Branches and deploy
   contexts → Configure.
3. Every function refuses to run unless `context.deploy.context === "production"`
   and fails closed (503) if a required variable is missing.
4. Nothing agent-writable runs in the build (no `npm test`, no build scripts
   from the repo that agents can edit). Our build is "publish `public/`" plus
   function bundling: **no build command** (D44) in `netlify.toml` (checked by
   `test/site.test.mjs`).

### Environment variables for KEV Radar

**On Free, every deploy context and every function can read every
variable.** "Contains secret values" only makes a variable write-only in the
UI and masked in logs; it doesn't hide it from other code. "Read by" below
is code discipline, not isolation: any function, including the one that
processes untrusted text, could read `GITHUB_TOKEN`, and so could any
preview build. That is why previews are off, the production check exists
and `netlify/**` is on the proposal deny-list.

| Name | Purpose | Secret? | Where set | Read by | If missing |
|---|---|---|---|---|---|
| `ANTHROPIC_API_KEY` | Claude calls | Yes | Netlify UI, "Contains secret values", production context only | chat, agent-job-background | 503, no Claude call |
| `GITHUB_TOKEN` | Approve commit and read tools | Yes | Same | approve, agent-job-background | 503 |
| `SUPABASE_URL` | `getUser` and role read | No (public by design) | Netlify UI (plain); the browser copy is in `public/js/config.mjs` (protected) | every function except background | 503 |
| `SUPABASE_PUBLISHABLE_KEY` | Same | No (RLS protects data) | Same as `SUPABASE_URL` | Same | 503 |
| `GITHUB_REPO` (`owner/name`, D44) | Target of commits and reads; keeps the username out of code | No | Netlify UI | approve, agent-job-background | 503; strict format check |
| `JOB_TRIGGER_SECRET` | HMAC on background-job triggers (D32) | Yes, 32 or more random bytes | Netlify UI, secret, production context only | jobs-start, agent-job-background | 503, no job runs |
| `SUPER_ADMIN_USER_ID` | Pins the one admin UUID as a second check next to `profiles.role` (D34); set after the admin account exists, then redeploy | Not secret, but never served | Netlify UI | the guard (all functions) | 503 |
| `URL` | Production site URL for the background trigger | No | Set by Netlify automatically (**[UNVERIFIED]** that functions can read it at runtime) | jobs-start | 503; **never** fall back to the `Host` header |
| (none) production check | `context.deploy.context` at request time | n/a | n/a | all functions | Not production: 503 |
| (none) caps | Constants in `netlify/lib/limits.mjs` (deny-listed), not env vars | n/a | Code | all functions | n/a |

Not set in Netlify on purpose: the Supabase secret key, the Google OAuth
client secret (it lives only in Supabase → Providers → Google) and the
database password.

Build the background-function URL from `URL`, never from the request's
`Host` header: a forged `Host` would send the trigger, and its HMAC
signature, to an attacker's server (SSRF, D32).

Trade-off: without previews, every PR merge is a production deploy (15
credits). Batch changes (stacked PRs, the `ignore` rule for docs/tests-only
merges) to stay within the Free allowance.

## 6. Rate limiting [S16]

- Code-based rules (in a function's `config.rateLimit`) are on **all plans**;
  Free allows **2 rules per project**, Pro 5.
- Aggregate by IP and/or domain; `windowSize` max 180 s; enforcement can lag
  up to ~10 s.
- An invalid rule does **not** fail the deploy; check the deploy log.
- Function rate-limit rules can't be set in `netlify.toml`.

Two rules is enough for: chat/job start, and the polling/status endpoint. Per
user limits (messages/day, approves/day) have to be our own counters in Blobs.

Numbers (D35), per IP:

- Rule 1, chat and job start: **20 requests per 60 s**.
- Rule 2, job status: **40 per 60 s** (covers polling every 2–3 s).
- **Constraint:** Free allows 2 rules per project, and a rule lives in one
  function's `config.rateLimit`. Whether one rule can cover several
  functions is **[UNVERIFIED]**. If each function's rule counts as one,
  the safe default is: **chat** and **job start** each get a 20/60 s rule
  (they spend money), and **job status** gets none. It is protected by the
  guard (no Blobs write before the role check), only reads one job, and
  costs compute but no Claude spend. Approve relies on its D24 counters.
- Our own counters in Blobs (compare-and-swap, written only after the auth
  and role check): **50 chat turns a day, 15 jobs a day, 120 background-job
  minutes a month** (D36: its own monthly Blobs counter, checked by
  `jobs-start` before a job is queued and updated when a job ends; each job
  has its own 10-minute deadline), Approves 3 a day and 10 a month (D24).
- After each deploy that adds or changes a rule, **read the deploy log** to
  confirm both rules were accepted, since an invalid rule doesn't fail the
  deploy.
- Per-IP limits don't stop a distributed flood, and even 401 responses use
  compute. The Free plan's hard credit limit is the backstop: the site
  stops rather than billing.

## 7. Credits (Free plan) [S17][S18][S19]

- Free: **300 credits per month, hard limit** (the site stops when it runs out)
  [S17].
- **Production deploy: 15 credits** each; Deploy Previews are free [S18].
- Compute: **10 credits per GB-hour** [S18]. An older changelog entry said 5
  [S19]; we use the docs figure. At 1 GB memory, 1 credit ≈ 6 function-minutes.
- So: 300 credits ≈ 20 production deploys, or ≈ 30 function-hours. A
  15-minute background job that mostly waits on Claude still bills its wall
  time **[UNVERIFIED]** (the docs bill compute by GB-hour; they don't say
  idle time is excluded).

## 8. Plan for KEV Radar

| Piece | Netlify feature | Why |
|---|---|---|
| Dashboard, How it works, Resources | Static files in `public/` | No functions, no credits per view (bandwidth only) |
| KEV data | Browser fetch from raw.githubusercontent.com | CORS `*`, no key; keeps our functions out of it |
| Agent chat, short turns | Streamed function, own 25 s deadline | Under the observed ~30 s cutoff |
| Agent turns that may run long (code proposals) | Background function, request and result in Blobs (strong consistency), browser polls a status function every 2–3 s; status function deletes the result once read | 15 min limit; survives the 30 s cutoff |
| Proposals awaiting approval | Blobs, keyed by random id (≥ 128 bits) | Approve reads the stored diff, never browser-supplied content |
| Approve | Synchronous function: one atomic GitHub commit (see [04](04-github-rest-api.md)) | Fast (a few API calls) |
| Abuse control | 2 `rateLimit` rules + per-user and site-wide counters in Blobs | Free plan allows only 2 rules |

`netlify.toml` changes needed when we build: `[functions] directory =
"netlify/functions"`; CSP `connect-src 'self' https://raw.githubusercontent.com
https://<project>.supabase.co` (exact Supabase host once the project exists);
keep the `ignore` rule's path list equal to what the build reads.
