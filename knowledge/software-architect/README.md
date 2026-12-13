# Knowledge: software-architect

1. `docs/architecture-on-record.md`: the design as decided (D1–D57), in one page. D32–D45 (2026-12-13): signed single-use background-job trigger, Google-only admin with 2-step verification, 900 s sessions, rate limits and spend caps, exact redirect URLs, CI read-only, accepted same-origin session risk, teardown after grading. D46: Approve cap 12 in total, no daily cap. D47–D57 (2026-12-13, Faith's step-12 plan): Playwright + axe dev deps, card list with a 25-result render cap, search-first picker, static header on phones, CSP `connect-src` for the feed in the step-12 PR, no Web Worker unless measured, opt-in saving, lazy Tier 2, budget after the throttled run.
2. `docs/platform-constraints.md`: the limits that shape it, each with its official source.
3. `examples/cost-model.mjs` + test: Claude and Netlify cost per month. Shows that visitors cost nothing and deploys dominate credits (20 deploys = the whole Free allowance).
Full research: docs/01–08. Open questions: docs/decision-log.md.
