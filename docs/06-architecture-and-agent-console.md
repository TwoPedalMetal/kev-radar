# 06 — Architecture and Agent Console (synthesis)

This file pulls docs 01–05 together into a proposed design. It is a plan,
not code. It follows the Beach Day example's Agent Console pattern [S45],
adapted to the stricter ~30 s function cutoff we measured (CLAUDE.md).

## 1. Pages

| Page | Who | Data | Functions used |
|---|---|---|---|
| **Radar** (home), `/` | Anyone | KEV JSON from raw.githubusercontent.com, in the browser | None |
| **How it works**, `/how-it-works/` | Anyone | Static text: what KEV is, what the federal due date means, limits of the app | None |
| **Resources**, `/resources/` | Anyone | Static links: CISA KEV, BOD 26-04, SSVC, vendor advisory pages | None |
| **Agents** (Agent Console), `public/agents/index.html` at `/agents/` (D29) | Signed-in super_admin only | Chat, proposals, diffs | chat, job start, job status, approve |
| Sign in / Account, `public/account/index.html` at `/account/` | Anyone with an account (admin: Google only, D34) | Supabase Auth (email/password, Google); saved lists in `saved_stacks` (D15, D55) | None (Supabase direct) |
| Sign-in callback, `public/agents/callback/index.html` at `/agents/callback/` (D59) | Anyone signing in | Receives every sign-in redirect (Google, email confirmation, password reset); rules in [09](09-auth-check.md) § 5 | None (Supabase direct) |

Responsive (mobile first), no PWA: no manifest install prompt, no service
worker, no offline mode.

**Agents page files (D29).** Everything the Agents page loads sits in one
protected set that Approve can never write: `public/agents/**` (the page and
its own scripts, including its own copies of auth/session and DOM helpers),
`public/vendor/**` (pinned supabase-js, D22) and `public/js/config.mjs`;
`public/agents.html` is protected too, so it can't shadow the page (Netlify's
serving order for `/agents` is **[UNVERIFIED]**). The page imports nothing
else from `public/js/**`. A test, added with the page, checks that every
`<script src>`, `import`, `<link href>` (stylesheets, icons, manifest), `<img src>`, and `url(...)`/`@import` in its CSS
under `public/agents/**` resolves inside that set. Links to the page always
use `/agents/` with the trailing slash. The page's CSS in
`public/agents/css/` is a frozen copy of `public/css/` (no equality test, so
an approved Radar style change can't break CI); re-sync it by hand in a
Claude Code PR. The sign-in callback page,
`public/agents/callback/`, is part of `public/agents/**` and serves every
sign-in redirect, so Approve can't rewrite the page that receives auth codes
(D59).

## 2. Radar page behaviour

1. Fetch the KEV JSON once per visit; show "catalog version X, released Y".
   On failure, show an error with a retry button.
2. Validate each entry (doc 01 § 6) and drop malformed ones.
3. Search-first vendor picker (D51): at most 30 matches plus "N more, keep
   typing", removable chips, a "Most common" list, and the alias table
   (e.g. "Chrome" → Google products containing "Chrom"). Saved lists stay in
   `localStorage`; saving to the account (`saved_stacks`) is opt-in (D55).
4. Results as a card list, not a table (D49), for the chosen vendors: CVE
   (link), vendor/product, name, date added, CISA federal due date (with a
   "past" badge), ransomware use, `forensicTriage` badge, `requiredAction` in
   `<details>` (D48). 25 shown, then "Show 25 more" (D50). Exposure
   checklist: Tier 1 questions built in the browser, Tier 2 fetched lazily
   from `/data/exposure/tier2/` (D56).
5. Default sort (decision D28): newest added first, with filters for
   "ransomware: Known" and "added in last 30/90 days"; due date as an
   optional sort.
6. All text through `textContent`; links built from validated values.
7. Module map (step 12): `public/js/kev.mjs` is the only data layer (D20);
   pure logic in `picker.mjs`, `paging.mjs`, `exposure.mjs`,
   `saved-lists.mjs` and `auth.mjs`; DOM code in `radar.mjs` and
   `radar-*.mjs`; `config.mjs` is protected (D29).

## 3. Agent Console flow

```
Browser (admin)                 Netlify Functions                External
---------------                 -----------------                --------
sign in ───────────────────────────────────────────────────────▶ Supabase Auth
GET /api/agents (JWT) ───────▶ agents: list from the bundled files
POST /api/chat (JWT, msg) ───▶ chat (NDJSON stream, 25 s from request start)
                                 ├ auth: getUser + role check ──▶ Supabase
                                 ├ limits: counters in Blobs
                                 └ Claude (stream) ─────────────▶ Anthropic
◀── text deltas ────────────────┘
   if the turn needs tools/longer:
POST /api/jobs (JWT, msg) ───▶ jobs-start: store request in Blobs, POST
                                 ${URL}/.netlify/functions/agent-job-background
                                 with {jobId, sig} (HMAC, JOB_TRIGGER_SECRET)
◀── 202 {jobId}
                               agent-job-background (own 10 min deadline)
                                 ├ GitHub headSha read (base for the diff)
                                 ├ Claude tool loop ────────────▶ Anthropic
                                 ├ read_file/list_files ────────▶ GitHub (read)
                                 └ propose_change → proposal in Blobs
GET /api/jobs/:id every 2–3 s ▶ jobs-status (strong read; delete once read)
GET|DELETE /api/proposals/:id ▶ proposals (DELETE = reject)
◀── result + proposal id + diff
[Approve] POST /api/approve ──▶ approve: fresh auth, checks (doc 04 § 4),
                                 Git Database API commit ───────▶ GitHub main
                                                                   │
                                                  Netlify production deploy ◀┘
```

- The diff shown in the browser is computed by our function from the current
  file and the proposed content, then rendered as text (`textContent`, one
  line per element). Approve sends only the proposal id; the server commits
  what it stored, not what the browser sends.
- Job and proposal ids: 128-bit random, generated on the server,
  format-checked before any Blobs lookup.
- Retention: job records (which hold the owner's request text) that are
  never polled, and old proposals, stay in Blobs until teardown (D45).
  Accepted in step 12 (Gordon, Snake).
- The background function must be idempotent (Netlify retries it twice on
  error, doc 02 § 3): mark the job "running" with `onlyIfMatch` before
  calling Claude.
- **Team jobs** (built on `claude/team-jobs`, D68–D74): the orchestrator is
  open by default, and "Run with the team" is the same background job with
  `mode: "team"`, where the orchestrator can call `ask_expert` (read-only
  nested expert turns, at most 6, $4 estimated spend cap per job) before its
  one proposal. Design as built, limits,
  costs and risks: [team-jobs-design.md](team-jobs-design.md).

## 4. Agents

The assignment builds the team as **Claude Code project subagents in this
repo** (steps 6–9 [S44]): one file per agent in `.claude/agents/`, shared
skills in `.claude/skills/<name>/SKILL.md`, a `knowledge/<agent>/` folder
each (docs with sources + run examples), and a model and personality per
agent listed in `docs/agent-brains.md`. No separate repo. The same files
are what the Agents page lists and chats with.

### Roster (step 6, adapted)

The assignment requires these roles [S44]; the PWA role becomes a
responsive-web role because KEV Radar is not a PWA:

| Role | Job | Likely model (step 9) |
|---|---|---|
| Orchestrator | Plans waves, runs experts in parallel, routes hand-offs | opus |
| Meta agent (agent-builder) | Builds and improves agents and skills | opus or sonnet |
| Software architect | Overall design, risks | opus |
| API integration expert (KEV feed) | Feed schema, validation, vendor aliases, BOD 26-04 wording | sonnet |
| Responsive web expert (replaces mobile/PWA) | Layouts across phone/desktop, performance of the 1.9 MB feed | sonnet |
| Security engineer | Secrets, auth, path lists, prompt injection, CSP | opus |
| Agent-console engineer | Claude API and GitHub commits from functions, jobs, Blobs | opus |
| UI designer (Aloy, `ui-designer-apple-liquid-glass`) | Look | sonnet |
| UX designer (Zelda, `ux-designer-apple-hig`) | Flow | sonnet |
| QA engineer | Node and Playwright tests, accessibility | sonnet |
| Netlify engineer | `netlify.toml`, functions config, deploy settings, credits | sonnet |
| Vulnerability analyst (added by you) | Exposure preconditions per CVE from the CVE record and vendor advisories | opus |
| Supabase auth engineer (Sora, step 11) | Auth, profiles, RLS, guard spec ([09](09-auth-check.md)) | opus |
| Backend engineer (Isaac, step 11, D17) | `saved_stacks`, migrations, RLS tests, data deletion | sonnet |

No other optional roles (D12). The backend engineer joined because
`saved_stacks` met the D14 trigger (D17).

### How the Agents page uses them

- A function reads `.claude/agents/*.md` (front matter: name, description,
  `model:`; body: personality and rules) and the agent's `knowledge/` folder,
  and maps `opus`/`sonnet`/`haiku` to API model ids (`claude-opus-5-5`,
  `claude-sonnet-5-5`, `claude-haiku-5-5`) [S20].
- Netlify bundles extra files into a function with `included_files` globs
  under `[functions]` in `netlify.toml` [S51], e.g.
  as built in step 12: `.claude/agents/*.md`, `.claude/skills/**/*.md`,
  `knowledge/**/*.md`, `knowledge/**/*.mjs`, `knowledge/**/*.json`. The
  system prompt is the console rules + the agent body + its skills + its
  knowledge, cached. `findRoot` looks for the bundled files in the Lambda
  task root, then the working directory, then the repo root, and answers
  503 if none has them (**[UNVERIFIED]** which root wins; check in step 13). Watch the
  size: knowledge folders can grow, and every chat turn sends the agent's
  knowledge as input tokens (cache it).
- `.claude/**` and `knowledge/**` stay on the proposal deny list so an agent
  can't rewrite its own (or another agent's) instructions from the live app.
- Assignment step 5 also asks about a "password gate". We use Supabase login
  plus the super_admin role check instead; Beach Day found that a Netlify
  site password needs a paid plan [S45] (**[UNVERIFIED]** in Netlify's own
  docs during this research).

## 5. Security summary

**Fail-closed order.** Every function runs one shared guard first
(`netlify/lib/auth.mjs`, deny-listed, built in step 12) and stops at the
first failure: production context, env vars, bearer token, `getUser` on
every request, `profiles.role`, and for the Agents page `SUPER_ADMIN_USER_ID`
plus exactly one Google identity. The order and status codes are specified
once, in [09-auth-check.md](09-auth-check.md) § 3; don't repeat them here.
No Blobs write happens before the guard passes, and a test checks that every
function imports it.

| Threat | Control |
|---|---|
| Stolen/forged session token | `getUser` server check and role lookup on every request (D19); JWT expiry 900 s with refresh-token reuse detection (D33); the admin signs in with Google only and the guard also checks `user.id === SUPER_ADMIN_USER_ID` and that the identities are exactly one Google identity (D34; `user.identities[].provider`, documented, not the first-provider field `app_metadata.provider`, which stays `google` if an email identity is linked later; whether a live `getUser` response always includes `identities` is **[UNVERIFIED]**, the guard fails closed), so Google 2-step verification partly substitutes for the MFA rejected in D26 (it protects sign-in, not a session already stolen). Supabase links identities with the same email automatically, so any extra identity on the admin account fails closed; path allow-list that excludes `public/agents/**`, `public/agents.html`, `public/vendor/**` and `public/js/config.mjs` (D23, D29), server-side diff, `force: false` commit, Approve cap (D46). Residual risk: a stolen session can propose *and* Approve its own changes, up to 12 commits in total, to any allowed file under `public/`, until it is revoked. **The owner accepted this residual risk** (the app is torn down after the semester, D45) |
| Same-origin session theft | The Agents page itself can't be rewritten (D29), but all pages share one origin: an approved change to any other allowed page or script under `public/` (e.g. a Radar or Account script) can read the Supabase session from `localStorage` when the admin visits those pages (a service worker registered from an allowed script can't take over `/agents/`: the CSP sets `worker-src 'none'` and `child-src 'none'`, D30). The proposed mitigation (session in `sessionStorage` under the Agents page's own key, plus a separate browser profile for admin work) was **declined; the owner accepted the residual risk** (D41; the app is torn down after the semester, D45). Human diff review stays the main control |
| Someone else signs up | Sign-ups off until the admin setup is tested (D18); the admin is Google-only (D34), and a new Google account must be shown to be refused while sign-ups are off **[UNVERIFIED]**; no CAPTCHA (D42), relying on Supabase's built-in auth rate limits **[UNVERIFIED]**; redirect URLs exact, no wildcards (D39); role check is the real gate |
| Role escalation through sign-up metadata (F2, D44) | The sign-up trigger (`private.handle_new_user`, not callable through the API) inserts the literal `'user'` and never reads `raw_user_meta_data` (which the user controls, e.g. `options.data.role = 'super_admin'`); no insert, update or delete policies on `profiles`, all privileges revoked from `anon` and `authenticated` and only SELECT granted back; at most one `super_admin` (unique index); `super_admin` set only by hand with `supabase/manual/promote-super-admin.sql`; plus the `SUPER_ADMIN_USER_ID` check. Tested in PGlite (`knowledge/backend-engineer/examples/sql-harness.mjs`) and by static tests (`test/supabase-migrations.test.mjs`) |
| Auth code lands on an Approve-writable page | Callback at `/agents/callback/` inside the protected set (D59); every auth call names it; Site URL = callback URL (D60, **[UNVERIFIED]**); PKCE; `detectSessionInUrl: false` everywhere, one explicit code exchange on the callback; no open redirect ([09](09-auth-check.md) § 5) |
| Forged background-job trigger (F1, D32) | The background function's URL is public, so anyone could POST to it and start a paid Claude run. `jobs-start` (after the guard) stores the job with `onlyIfNew` and sends `{jobId, sig}` with `sig = HMAC-SHA256(JOB_TRIGGER_SECRET, jobId + "." + createdAt)`. The background function checks production context and env vars, a body ≤ 1 KB, `jobId` format, `sig` with `timingSafeEqual`, and that the job (strong read) is `queued` and under 5 minutes old; it claims it with `onlyIfMatch` (a retry of a `running` job is marked failed, not re-run) and enforces its own 10-minute deadline (D36). Any failed check exits with no side effects. **[UNVERIFIED]** whether the default `/.netlify/functions/<name>` path stays reachable when `config.path` is set; assume it does |
| Host-header SSRF of the trigger (F4, D32) | `jobs-start` builds the background URL from Netlify's `URL` variable, never from the request's `Host` header (which would send the call, and the signature, to an attacker's server); `URL` missing → 503 |
| Approved code runs locally or in CI (F3, D40) | Approve may write `test/**` and `public/js/*.mjs`, which `npm test` runs in Node on the owner's PC and in CI. Read every such diff as code that runs on your PC, and run `npm test` after an Approve only once you've read the commit. CI: `permissions: contents: read`, actions pinned by SHA, no `pull_request_target`, repo workflow permissions read-only |
| Secrets read by a preview build | Previews and branch deploys off; secrets production-only; production-context check in code; no build command (D44), so nothing agent-writable runs in the build |
| Agent writes a malicious function or workflow | Path deny-list (`netlify/**`, `.github/**`, config files); no Workflows permission on the token; human Approve |
| Prompt injection from KEV text, repo files or chat | Content wrapped as untrusted data; agent has no commit tool and no web fetch at launch (D43); Approve shows the full diff |
| Runaway cost | Anthropic workspace spend limit ($20/month, already set, D38); counters in Blobs: 50 chat turns and 15 jobs a day (D35), 120 background-job minutes a month in its own monthly counter (D36); GitHub token expires at most 90 days, shortly after grading, then revoked (D37); Approve caps under the credit budget |
| Rate-limit and credit exhaustion | Netlify Free's 2 rate-limit rules (D35) protect the functions that spend Claude credits: chat and job start, 20 per 60 s per IP each; job status, Approve and the agent list rely on the guard and Blobs counters (doc 02 § 6). An invalid rule doesn't fail the deploy: check the deploy log. Per-IP limits don't stop a distributed flood, and even 401s use compute; the Free plan's hard 300-credit limit is the backstop, so the likely result is the site stopping, not a bill. Public pages call no functions (D15). `saved_stacks` has size and content CHECKs (short vendor names, answer codes only) and a per-user row cap (D44, P17) so a stranger who signs up can't fill the free database |
| XSS via feed data | `textContent` only; strict CSP (`script-src 'self'`, no inline; `worker-src 'none'`, `child-src 'none'`, D30) |
| Identifying the owner | Anonymity test on `public/`; neutral Supabase project and OAuth app names; no emails on the served site; `GITHUB_REPO` env var keeps the owner name out of code |

## 6. Build order (follows the assignment [S44])

| Step | What | Where |
|---|---|---|
| 5 | This research | This PR |
| 6 | Roster + shared skills → `docs/expert-roster.md` | Same repo |
| 7 | `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`, team section in CLAUDE.md | Same repo |
| 8 | `knowledge/<agent>/docs` and `examples/` (run every example) | Same repo |
| 9 | Models and personalities → `docs/agent-brains.md` | Same repo |
| 10 | Interview the architect, KEV API, security and responsive-web experts (screenshots for hand-in) | **New Claude Code session**: agents created in a session may not load until the next one [S44] |
| 11 | Supabase SQL in `supabase/migrations/` (run by hand, in order) and `supabase/manual/`; guard spec [09](09-auth-check.md); supabase-auth-engineer and backend-engineer agents (D17). The callback page and guard code are built in step 12 | Orchestrator |
| 12 | Orchestrator builds the app in waves: PR A = Radar, sign-in, How it works, Resources, `netlify.toml`; PR B (stacked) = Agents page and functions ([step-12-plan.md](step-12-plan.md)) | Orchestrator |
| 13–15 | Deploy, keys, test, change the app from the Agents page | You + Netlify |

Each step is one PR (CLAUDE.md), not a push to `main` as in the assignment.
From step 12 on, previews are off, so test locally with fakes and batch
merges.
