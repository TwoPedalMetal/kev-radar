# Step 12 request to the orchestrator

How to use: start a **new** Claude Code session on this repo (so all 14
agents load), then send this one line:

> @agent-orchestrator Build KEV Radar as described in docs/step-12-request.md.

Everything below is the request itself. It points at the docs that already
hold the details instead of repeating them.

---

## Goal

Build KEV Radar end to end (assignment step 12, docs/assignment-steps.md
"Step 12"). Plan the work in waves, run every expert whose inputs are ready in
parallel, route every hand-off and peer review through you (team-protocol),
and finish with a deploy-ready `main`.

Read first: docs/assignment-steps.md "Step 12" (the full feature list, the
Radar front-end decisions D47–D57, the test plan and the CSP note),
docs/06-architecture-and-agent-console.md, docs/08-exposure-checklist.md,
docs/09-auth-check.md, docs/decision-log.md and docs/expert-roster.md.

## What to build

1. **The Radar** (`public/`), built on the existing data layer
   `public/js/kev.mjs` (D20): do not write a second one. Picker, results,
   exposure checklist (Tier 1; Tier 2 lazily, D56), saved lists (localStorage
   for visitors; `saved_stacks` when signed in and opted in, D55),
   responsive 320 px to desktop, no PWA. Follow D47–D57 exactly.
2. **Sign-in pages:** email/password (sign up, log in, log out, forgot
   password) and Continue with Google, via one pinned supabase-js browser
   bundle in `public/vendor/` (D22). Callback page at `/agents/callback/`
   with the rules in docs/09 § 5 (PKCE, `redirectTo` on every call, URL
   cleaned, no open redirect).
3. **The Agents page** (`public/agents/`, D29 isolation rules) and its
   Netlify Functions: agent list, chat using each agent's own prompt,
   knowledge and model, background jobs for long turns, proposals as a diff,
   Approve as one atomic GitHub commit, super_admin only. Every function runs
   the guard in docs/09 § 3 exactly (getUser every request, role via
   `maybeSingle()`, `SUPER_ADMIN_USER_ID`, exactly one Google identity, fail
   closed), plus the caps (D46) and the production-only gate (D6).
4. **How it works** and **Resources** pages, linked in the header or footer.
5. **`netlify.toml`:** functions, `included_files`, security headers, CSP
   with the KEV feed host `https://raw.githubusercontent.com` (D53) and the
   Supabase host, and the `ignore` rule. Gordon's step-11 note: the ignore
   path list must include `netlify`, `package.json`, `package-lock.json` and
   the `included_files` sources, and must **not** include `supabase/`.
6. **README:** deploy steps and every environment variable (incl.
   `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_REPO`, `JOB_TRIGGER_SECRET`,
   `SUPER_ADMIN_USER_ID`, Supabase URL and publishable key). Never the
   Supabase secret key.

## Decisions for open items

These were open; the owner accepts the team's recommendations so the build
isn't blocked:
- **P14** callback at `/agents/callback/`: accepted.
- **P15** Site URL = the exact callback URL; every auth call names it: accepted.
- **P16** no in-app account deletion; "Delete my saved data" only: accepted.
- **P17** `saved_stacks` content rules and `yes`/`no`/`unsure` codes: accepted.
  When the database size cap rejects a save, show a clear message (Snake F4).
- **P18** SMTP: not needed for the build (sign-ups stay off); decide before
  sign-ups open. Build email sign-up normally.
- **Q15** Resources page: credit CISA and link the KEV page; no email
  addresses anywhere on the site.
- **Tier 2 vendors (Samus):** the default authoring order (D56): ransomware
  Known first, then added in the last 12 months. Start with the 5 vendors
  that rank highest by that order.
- **D58** (accepted risk: admin password) stands; no extra work.

Record P14–P17 and Q15 as decided in docs/decision-log.md.

## How to deliver

- **Two stacked PRs** (docs/06 § 6 order): PR A = the Radar, sign-in pages,
  How it works, Resources, `netlify.toml`; PR B (built on A) = the Agents
  page and its functions. Say so in PR B's description.
- Tests per the step-12 test plan (D47): `node --test` units, Playwright with
  route mocks at 320×568, 390×844 and 1280×800, axe on each state, and fake
  GitHub and fake Supabase for the Approve flow and the guard. Pin
  `@playwright/test` and `@axe-core/playwright` exactly (≥ 14 days old,
  lockfile committed, `ignore-scripts` kept).
- **CI:** `.github/workflows/test.yml` already runs `npm test` (PR #28).
  Agents can't edit `.github/` (D25): if Playwright needs `npm ci` and a
  browser install in CI, hand the exact lines back in the report for the
  owner to add.
- Prove the build with `netlify build --offline` (CLAUDE.md session quirks).
- Security-engineer reviews everything touching auth, functions, the GitHub
  token, CSP, path lists and caps, and can block. Sora reviews all sign-in
  code against docs/09. QA gives the release verdict.
- Merge both PRs to `main` once `npm test` and the CI check pass. Netlify
  isn't connected yet, so merging costs no credits.

## Report back

Which expert did what, which ran in parallel and where they handed work to
each other (the course asks for this), the PR links, test results, anything
unverified, and exactly what the owner must do by hand for step 13.
