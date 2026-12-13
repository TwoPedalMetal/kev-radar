# Knowledge: kev-data-integrator

1. `docs/kev-feed-and-schema.md`: the feed, its headers and the schema.
2. `docs/due-dates-and-wording.md`: BOD 26-04 and the words the app must (and must not) use.
3. `examples/kev-validate.mjs` + `.test.mjs`: validation, safe links, CVE links, vendor aliases, sorting. Runs with `npm test`.
4. `examples/fixtures/kev-sample.json`: real KEV entries (CC0) plus crafted edge cases (`CVE-2099-*`). Reuse it for app tests.
5. `examples/check-live-feed.mjs`: run by hand against the real feed. Last run 2026-12-13: status 200, `text/plain`, CORS `*`, `max-age=300`, catalog 2026.12.11, 1,826 valid, 0 dropped.
6. The app's own data layer is `public/js/kev.mjs` (tests: `test/kev.test.mjs`). It grew out of `examples/kev-validate.mjs`; change the app module, not the example, when the rules change.
