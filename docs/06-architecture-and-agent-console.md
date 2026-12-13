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
| **Agents** (Agent Console) | Signed-in super_admin only | Chat, proposals, diffs | chat, job start, job status, approve |
| Sign in | Admin | Supabase Auth (email/password, Google) | None (Supabase direct) |

Responsive (mobile first), no PWA: no manifest install prompt, no service
worker, no offline mode.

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
5. Default sort (decision Q3): newest added first, with filters for
   "ransomware: Known" and "added in last 30/90 days"; due date as an
   optional sort.
6. All text through `textContent`; links built from validated values.

## 3. Agent Console flow

```
Browser (admin)                 Netlify Functions                External
---------------                 -----------------                --------
sign in ───────────────────────────────────────────────────────▶ Supabase Auth
POST /api/chat (JWT, msg) ───▶ chat (stream, 25 s deadline)
                                 ├ auth: getClaims + role check ▶ Supabase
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

The Beach Day example runs 12 named agents with an orchestrator [S45]. For
a one-person project, propose **3 agents** (decision Q9):

| Agent | Model | Effort | Role |
|---|---|---|---|
| Lead / orchestrator | `claude-opus-5-5` | high | Plans changes, writes code proposals |
| Security reviewer | `claude-opus-5-5` | medium | Reviews each proposal against CLAUDE.md rules before it's shown |
| Docs & content | `claude-sonnet-5-5` or `claude-haiku-5-5` | low | How it works / Resources text, summaries |

Each agent = a system prompt + tool set + model + effort. Prompts and the
roster live in the repo (`agents/`), but on the deny-list for proposals so
agents can't edit their own instructions.

## 5. Security summary

| Threat | Control |
|---|---|
| Stolen/forged session token | `getClaims` signature check, role lookup on every request, short JWT expiry, MFA |
| Someone else signs up | Sign-ups off; role check is the real gate |
| Secrets read by a preview build | Previews and branch deploys off; secrets production-only; production-context check in code |
| Agent writes a malicious function or workflow | Path deny-list (`netlify/**`, `.github/**`, config files); no Workflows permission on the token; human Approve |
| Prompt injection from KEV text, repo files or chat | Content wrapped as untrusted data; agent has no commit tool; Approve shows the full diff |
| Runaway cost | Anthropic workspace spend limit; per-day message caps; site-wide compute budget; Approve caps under the credit budget; 2 Netlify rate-limit rules |
| XSS via feed data | `textContent` only; strict CSP (`script-src 'self'`, no inline) |
| Identifying the owner | Anonymity test on `public/`; neutral Supabase project and OAuth app names; no emails on the served site |

## 6. Build order (proposed)

1. Radar page with mocked KEV JSON in tests (no secrets, no functions).
2. How it works + Resources pages.
3. Supabase project, sign-in page, `profiles` table + RLS.
4. Functions: auth helper + chat (streamed, 25 s).
5. Background jobs + status polling.
6. Proposals + diff view + Approve (GitHub commit).
7. Hardening: limits, rate rules, Security Advisor, MFA.

Each step is one PR. From step 4 on, previews are off, so test locally with
fakes and batch merges.
