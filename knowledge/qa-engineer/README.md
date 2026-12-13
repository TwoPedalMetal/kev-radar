# Knowledge: qa-engineer

1. `docs/node-test-runner.md`: `node --test`, mocks, fake timers, dependency injection.
2. `docs/playwright-and-axe.md`: route mocks, blocking the network, axe (not installed yet; added in step 12 per D47).
3. `examples/deadline.mjs` + test: the 25 s deadline tested in milliseconds with `mock.timers`.
4. `examples/route-mock.manual.mjs`: a browser test with every request mocked, checking feed text renders as text.
   Run by hand (needs the session's global Playwright). Last run 2026-12-13: `ok: 12 entries rendered as text, 0 injected elements, 2 requests all mocked`.
5. Fixture KEV data: `knowledge/kev-data-integrator/examples/fixtures/kev-sample.json`.
Not runnable yet: an axe example (needs `@axe-core/playwright`, added in step 12 per D47).
