# Node's built-in test runner

Source: Node.js `node:test` docs https://nodejs.org/api/test.html (page last modified 2026-12-09; retrieved 2026-12-13).

- `npm test` runs `node --test`, which finds `**/*.test.mjs` (and other test patterns) everywhere except `node_modules`, including `knowledge/**/examples/`.
- `import { test, mock } from "node:test"` and `import assert from "node:assert/strict"`.
- `mock.fn()`, `mock.method(obj, "name", impl)` (restored after the test), `mock.timers.enable({ apis: ["setTimeout", "Date"] })` then `mock.timers.tick(ms)`.
- Fake timers make the 25 s deadline and 2–3 s polling testable in milliseconds.
- Inject dependencies (`fetchImpl`, `getEnv`) rather than patching globals; see agent-console-engineer and netlify-engineer examples.
- No real network in unit tests: fake GitHub, fake Anthropic (local SSE server via `ANTHROPIC_BASE_URL`, AuditSwarm pattern), fixture KEV data.
