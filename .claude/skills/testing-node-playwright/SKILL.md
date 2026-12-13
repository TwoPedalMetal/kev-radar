---
name: testing-node-playwright
description: How KEV Radar is tested (node --test, Playwright with route mocks, axe, function fakes). Use when writing, running or reviewing tests.
user-invocable: false
---

# Testing

Research: docs/07-testing-accessibility.md.

- Unit and function tests: `node --test`, files `test/*.test.mjs`. Use `mock.fn`, `mock.method` and `mock.timers` (fake time for deadlines and polling).
- No live services in tests. Fixtures: a small hand-made KEV JSON covering the edge cases (Known/Unknown ransomware, forensicTriage Yes/No/missing, empty cwes, multi-URL notes, malformed cveID, an HTML payload that must render as text, Chromium products, past and future due dates).
- Functions: run them against local fakes: an Anthropic SSE mock server via `ANTHROPIC_BASE_URL` (AuditSwarm's pattern), a fake Supabase JWKS/auth, a fake GitHub that records trees/commits/refs calls, an in-memory Blobs store.
- Browser: Playwright with `page.route(...).fulfill(...)` registered before `page.goto()`; three viewports; Chromium is pre-installed in Claude Code cloud sessions.
- Accessibility: `@axe-core/playwright` after each UI state reaches its final form.
- Must-have cases: every fail-closed path (no token, wrong role, missing env var, non-production context), deny-listed paths, caps, idempotent background job, Approve when `main` moved.
- Tests never run in the Netlify build. Run `npm test` before every push and report the result.
- New test dependencies (`@playwright/test`, `@axe-core/playwright`): exact versions at least 14 days old, lockfile committed.
