# KEV Radar — research (step 5)

Researched 2026-12-13. The first app code is the KEV data layer,
`public/js/kev.mjs` (D20); step 12 builds the Radar, sign-in, How it works
and Resources on it. Each document cites
its sources inline as `[S#]` (listed in [sources.md](sources.md)) and marks
anything not confirmed in an official source **[UNVERIFIED]**.

This is step 5 of the course assignment [S44]. The structure follows the
course's Beach Day example repo [S45]. The agent team (steps 6–9) will live in
this same repo.

## What KEV Radar is

A responsive web app on Netlify (not a PWA). A small business picks the
vendors and products it uses and sees which CISA Known Exploited
Vulnerabilities affect them: required action, ransomware use, CISA's due
date and a CVE link. The browser reads CISA's catalog straight from its
GitHub mirror. An admin-only **Agents** page lets the super_admin chat with
the project's Claude agents, review proposed code changes as diffs, and
commit them to GitHub with an Approve button (which triggers a deploy). Also:
a How it works page and a Resources page.

## Documents

| # | Topic | File |
|---|---|---|
| 01 | CISA KEV catalog: feed, schema, live-data findings, BOD 26-04 and what due dates mean for a small business | [01-kev-catalog.md](01-kev-catalog.md) |
| 02 | Netlify: function limits, streaming, background functions, Blobs, env vars and secrets on Free, rate limits, credits | [02-netlify.md](02-netlify.md) |
| 03 | Claude API: Messages, models, effort, tool use, structured outputs, streaming, errors, spend | [03-claude-api.md](03-claude-api.md) |
| 04 | GitHub REST API: fine-grained PAT, atomic commits, Approve checks | [04-github-rest-api.md](04-github-rest-api.md) |
| 05 | Supabase Auth: keys, Google sign-in, RLS, role table, server-side checks | [05-supabase-auth.md](05-supabase-auth.md) |
| 06 | Synthesis: pages, Agent Console flow, agent roster, security summary, build order by assignment step | [06-architecture-and-agent-console.md](06-architecture-and-agent-console.md) |
| 07 | Testing, accessibility (WCAG 2.2 AA) and responsive layout | [07-testing-accessibility.md](07-testing-accessibility.md) |
| 08 | Exposure checklist and saved vendor lists (feature design) | [08-exposure-checklist.md](08-exposure-checklist.md) |
| 09 | Server-side auth check (guard spec) and sign-in callback rules (step 11) | [09-auth-check.md](09-auth-check.md) |
| — | Expert roster and shared skills (assignment step 6) | [expert-roster.md](expert-roster.md) |
| — | Agent names, models and personalities (assignment step 9) | [agent-brains.md](agent-brains.md) |
| — | Assignment steps 10–16: what each asks and how to do it for KEV Radar | [assignment-steps.md](assignment-steps.md) |
| — | Step 10 interview prompts (copy and paste) and screenshot tips | [step-10-interviews.md](step-10-interviews.md) |
| — | Step 12: the build request, the orchestrator's wave plan, the UX spec | [step-12-request.md](step-12-request.md), [step-12-plan.md](step-12-plan.md), [design/ux-spec.md](design/ux-spec.md) |
| — | Sources with URLs and dates | [sources.md](sources.md) |
| — | Decisions: decided, proposed, open | [decision-log.md](decision-log.md) |

## Key findings at a glance

1. **BOD 22-01 is revoked.** Since 2026-06-10 KEV due dates come from
   **BOD 26-04**, which sets deadlines by exposure, automatability and impact
   (as short as 3 days) [S5][S6][S7]. Both directives bind US federal
   civilian agencies only; CISA urges everyone else to prioritise KEV entries
   anyway [S4].
2. **Nearly every due date is in the past**: 9 of 1,826 entries are due on or
   after 2026-12-13 [S1]. Ranking purely by due date shows an "all overdue"
   list; newest-added first is more useful (decision D28).
3. **The feed has a field the brief didn't list:** `forensicTriage`
   (Yes/No, BOD 26-04) [S3].
4. **Product names don't match how people search**: Chrome appears as
   `Google / Chromium V8` and similar. Vendor-level picking plus aliases [S1].
5. **The feed is browser-friendly**: CORS `*`, 1.9 MB, `max-age=300`, served
   as `text/plain` [S1]. CSP `connect-src` includes
   `https://raw.githubusercontent.com` (D53).
6. **Netlify documents 60 s for functions, we measured ~30 s.** Chat streams
   with a 25 s deadline; long agent turns run as background functions (15
   min, retried twice on error, 256 KB payload) with results in Blobs using
   strong consistency [S9][S11][S12].
7. **Free plan can't limit secrets to production** [S13][S17]: Deploy
   Previews and branch deploys must be off, and functions must check
   `context.deploy.context === "production"`.
8. **Opus 5.5 always thinks** and returns 400 for forced `tool_choice`;
   default effort is `medium`, so set it explicitly [S21][S28].
9. **One Approve = one atomic commit** through the Git Database API with a
   fine-grained PAT limited to Contents: write on this repo, no Workflows
   permission [S33][S34]. The path deny list is a security control: the
   token could otherwise write function code that runs with every secret.
10. **Supabase:** publishable key in the browser, RLS on every table, user
    checked with `getUser` and role read server-side on every request (D19).
    Sign-ups stay off until the admin setup is done, then open for role
    `user` (D18, D16) [S35][S37][S38][S41][S66].
11. **Testing without live services**: Node's test runner (stable, built-in
    mocks and fake timers), Playwright route mocks for the feed, Supabase and
    GitHub, a local Anthropic SSE mock (AuditSwarm's pattern), axe scans for
    WCAG 2.2 AA. None of it runs in the Netlify build [S46][S47][S50].
12. **Free plan budget**: 300 credits/month ≈ 20 production deploys, so
    Approve needs a cap [S17][S18].

## Next step

Step 12 is in progress (PR A: Radar and sign-in; PR B: Agents page, 7
Netlify Functions and 14 `netlify/lib` modules). Next: step 13, deploy on Netlify (root README, "Deploy").

Earlier steps:

Step 8 is done: every agent has `knowledge/<agent>/` (README, `docs/` with
source and retrieval date, `examples/` that were run) and a "Before you
answer" section telling it to read that folder first. `test/team.test.mjs`
checks both.

Step 9 is done: [agent-brains.md](agent-brains.md) gives every agent a first
name, a model and a personality, and maps models to API ids. Next: step 10
(talk to the agents about the architecture), in a new Claude Code session so
the updated agent files load. Every remaining step, with the setup you do by
hand, is in [assignment-steps.md](assignment-steps.md).

Step 11 Part A: the Supabase SQL is in `supabase/migrations/` (run by hand,
in order) and `supabase/manual/promote-super-admin.sql`; the server-side
check and callback rules are in [09-auth-check.md](09-auth-check.md); two
agents joined, supabase-auth-engineer (Sora) and backend-engineer (Isaac).
Next: your setup by hand (assignment-steps, "Setup done by hand"), then step
12 in a new session so the new agents load.
