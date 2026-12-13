---
name: kev-radar-context
description: KEV Radar product brief, architecture on record and glossary. Use for any work on this repository.
user-invocable: false
---

# KEV Radar context

**Product.** A responsive web app (not a PWA: no manifest install prompt, no service worker, no offline mode) on Netlify. A small business picks the vendors and products it uses and sees which CISA Known Exploited Vulnerabilities (KEV) affect them: required action, ransomware use, CISA's federal due date, forensic-triage flag and a CVE link. Pages: Radar (home), How it works, Resources, and an admin-only Agents page.

**Architecture on record** (docs/06-architecture-and-agent-console.md):
- Static front end in `public/`. The browser fetches the KEV JSON directly from `https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json`.
- Netlify Functions exist only for the Agents page: chat with an agent (Claude API), background jobs, proposals, Approve (one atomic GitHub commit, which triggers a deploy).
- Supabase Auth (email/password, Google). Only the `super_admin` role may use the Agents page; every function checks the token and role on every request and fails closed.
- No other servers. Netlify Free plan: Deploy Previews and branch deploys off; secrets only in production env vars.

**Glossary.** KEV: CISA's catalog of CVEs exploited in the wild. BOD 26-04: the directive (issued 2026-06-10) that sets federal remediation deadlines and replaced BOD 22-01. CVE: vulnerability ID. CWE: weakness type. `forensicTriage`: BOD 26-04 flag meaning agencies must also check for compromise.

**Where things are.** Research: `docs/01`–`07`. Decisions: `docs/decision-log.md`. Team: `docs/expert-roster.md`. Sources: `docs/sources.md`.

**Standing rules** (CLAUDE.md): render feed and API data with `textContent`; keys never in browser code; keep the served site anonymous (no names, usernames or emails in `public/`); one logical change per PR; tests in `test/*.test.mjs` with `node --test`.
