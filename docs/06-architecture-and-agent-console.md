# 06 — Architecture and Agent Console (synthesis)

This file pulls docs 01–05 together into a proposed design. It is a plan,
not code. It follows the Beach Day example's Agent Console pattern [S45],
adapted to the stricter ~30 s function cutoff we measured (CLAUDE.md).

## 1. Pages

| Page | Who | Data | Functions used |
|---|---|---|---|
| **Radar** (home) | Anyone | KEV JSON from raw.githubusercontent.com, in the browser | None |
| **How it works** | Anyone | Static text: what KEV is, what the federal due date means, limits of the app | None |
| **Resources** | Anyone | Static links: CISA KEV, BOD 26-04, SSVC, vendor advisory pages | None |
| **Agents** (Agent Console), `public/agents/index.html` at `/agents/` (D29) | Signed-in super_admin only | Chat, proposals, diffs | chat, job start, job status, approve |
| Sign in | Admin | Supabase Auth (email/password, Google) | None (Supabase direct) |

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
use `/agents/` with the trailing slash.

## 2. Radar page behaviour

1. Fetch the KEV JSON once per visit; show "catalog version X, released Y".
   On failure, show an error with a retry button.
2. Validate each entry (doc 01 § 6) and drop malformed ones.
3. Vendor picker built from the data (305 vendors) with search, plus a
   small alias table (e.g. "Chrome" → Google products containing "Chrom").
   Optional product filter within a vendor. Choices saved in `localStorage`.
4. Results table/cards for the chosen vendors: CVE (link), vendor/product,
   name, date added, CISA federal due date (with "past" badge), ransomware
   use, forensic triage flag, required action, short description.
5. Default sort (decision D28): newest added first, with filters for
   "ransomware: Known" and "added in last 30/90 days"; due date as an
   optional sort.
6. All text through `textContent`; links built from validated values.

## 3. Agent Console flow

```
Browser (admin)                 Netlify Functions                External
---------------                 -----------------                --------
sign in ───────────────────────────────────────────────────────▶ Supabase Auth
POST /api/chat (JWT, msg) ───▶ chat (stream, 25 s deadline)
                                 ├ auth: getUser + role check ──▶ Supabase
                                 ├ limits: counters in Blobs
                                 └ Claude (stream) ─────────────▶ Anthropic
◀── text deltas ────────────────┘
   if the turn needs tools/longer:
POST /api/jobs (JWT, msg) ───▶ jobs-start: store request in Blobs,
                                 invoke agent-job-background(jobId)
◀── 202 {jobId}
                               agent-job-background (≤15 min)
                                 ├ Claude tool loop ────────────▶ Anthropic
                                 ├ read_file/list_files ────────▶ GitHub (read)
                                 └ propose_change → proposal in Blobs
GET /api/jobs/:id every 2–3 s ▶ job-status (strong read; delete once read)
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
- Job and proposal ids: 128-bit random, format-checked before any Blobs
  lookup.
- The background function must be idempotent (Netlify retries it twice on
  error, doc 02 § 3): mark the job "running" with `onlyIfMatch` before
  calling Claude.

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
| Supabase auth engineer (added in step 11) | Auth, profiles table, RLS | opus or sonnet |

No other optional roles (D12). A backend engineer joins only if the
database grows beyond the `profiles` table (D14).

### How the Agents page uses them

- A function reads `.claude/agents/*.md` (front matter: name, description,
  `model:`; body: personality and rules) and the agent's `knowledge/` folder,
  and maps `opus`/`sonnet`/`haiku` to API model ids (`claude-opus-5-5`,
  `claude-sonnet-5-5`, `claude-haiku-5-5`) [S20].
- Netlify bundles extra files into a function with `included_files` globs
  under `[functions]` in `netlify.toml` [S51], e.g.
  `[".claude/agents/*.md", ".claude/skills/**", "knowledge/**"]`. Watch the
  size: knowledge folders can grow, and every chat turn sends the agent's
  knowledge as input tokens (cache it).
- `.claude/**` and `knowledge/**` stay on the proposal deny list so an agent
  can't rewrite its own (or another agent's) instructions from the live app.
- Assignment step 5 also asks about a "password gate". We use Supabase login
  plus the super_admin role check instead; Beach Day found that a Netlify
  site password needs a paid plan [S45] (**[UNVERIFIED]** in Netlify's own
  docs during this research).

## 5. Security summary

| Threat | Control |
|---|---|
| Stolen/forged session token | `getUser` server check and role lookup on every request (D19), short JWT expiry; no MFA (D26): path allow-list that excludes `public/agents/**`, `public/agents.html`, `public/vendor/**` and `public/js/config.mjs` (D23, D29), server-side diff, `force: false` commit, Approve caps (D24). Residual risk: a stolen password or session can propose *and* Approve its own changes, up to 3 commits/day, to any allowed file under `public/`, until it is revoked. The Agents page itself can't be rewritten (D29), but all pages share one origin: an approved change to any other allowed page or script under `public/` (e.g. a Radar or Account script) can read the Supabase session from `localStorage` when the admin visits those pages (a service worker registered from an allowed script can't take over `/agents/`: the CSP sets `worker-src 'none'` and `child-src 'none'`, D30). D29 narrows the hole, it doesn't close same-origin session theft; human diff review stays the main control |
| Someone else signs up | Sign-ups off until the admin setup is tested (D18); new accounts get role `user`; role check is the real gate |
| Secrets read by a preview build | Previews and branch deploys off; secrets production-only; production-context check in code |
| Agent writes a malicious function or workflow | Path deny-list (`netlify/**`, `.github/**`, config files); no Workflows permission on the token; human Approve |
| Prompt injection from KEV text, repo files or chat | Content wrapped as untrusted data; agent has no commit tool; Approve shows the full diff |
| Runaway cost | Anthropic workspace spend limit; per-day message caps; site-wide compute budget; Approve caps under the credit budget; 2 Netlify rate-limit rules |
| XSS via feed data | `textContent` only; strict CSP (`script-src 'self'`, no inline; `worker-src 'none'`, `child-src 'none'`, D30) |
| Identifying the owner | Anonymity test on `public/`; neutral Supabase project and OAuth app names; no emails on the served site |

## 6. Build order (follows the assignment [S44])

| Step | What | Where |
|---|---|---|
| 5 | This research | This PR |
| 6 | Roster + shared skills → `docs/expert-roster.md` | Same repo |
| 7 | `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`, team section in CLAUDE.md | Same repo |
| 8 | `knowledge/<agent>/docs` and `examples/` (run every example) | Same repo |
| 9 | Models and personalities → `docs/agent-brains.md` | Same repo |
| 10 | Interview the architect, KEV API, security and responsive-web experts (screenshots for hand-in) | **New Claude Code session**: agents created in a session may not load until the next one [S44] |
| 11 | Supabase login + supabase-auth-engineer agent | Orchestrator |
| 12 | Orchestrator builds the app in waves (Radar first: no secrets, no functions) | Orchestrator |
| 13–15 | Deploy, keys, test, change the app from the Agents page | You + Netlify |

Each step is one PR (CLAUDE.md), not a push to `main` as in the assignment.
From step 12 on, previews are off, so test locally with fakes and batch
merges.
