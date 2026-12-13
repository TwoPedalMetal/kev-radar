# 07 — Testing, accessibility and responsive layout

Researched 2026-12-13. Source IDs in [sources.md](sources.md).
**[UNVERIFIED]** marks anything not confirmed in an official source.

This covers topic (5) of the assignment's step 5 prompt [S44] ("testing and
accessibility") and replaces its topic (2) (PWA installability), since KEV
Radar is deliberately not a PWA.

## 1. Constraints from CLAUDE.md

- Unit and function tests use **Node's built-in runner** (`npm test` runs
  `node --test`); files go in `test/*.test.mjs`. Nothing to install.
- External APIs and the deployed site are usually unreachable from Claude
  Code sessions, so tests run against **mocked responses** and the PR says
  what couldn't be tested live.
- **Tests never run in the Netlify build**: the build can read every secret,
  and tests are agent-writable code.
- Chromium and Playwright are pre-installed in Claude Code cloud sessions
  (session environment), so browser tests can run here without downloading
  a browser.

## 2. Node's test runner [S46]

- `node:test` is **Stability 2 (Stable)** since Node v20.0.0; our
  `package.json` requires Node ≥ 22.12 [S46].
- Built-in mocking: `mock.fn()`, `mock.method()`, `mock.module()`, and
  `mock.timers` (fake `setTimeout`/`Date`, advanced with `tick()`) [S46].
  Fake timers let us test the 25 s deadline and the 2–3 s polling without
  waiting.
- Prior art in our own AuditSwarm repo (`test/functions.test.mjs`): runs the
  Netlify Functions end to end against a **local mock of the Anthropic
  streaming API**: an `http` server on `127.0.0.1` that replays
  `message_start` / `content_block_delta` / `message_stop` SSE events,
  including mid-stream `error` events, with the SDK pointed at it through
  `ANTHROPIC_BASE_URL`. Reuse that pattern; no real API calls in tests.

## 3. Browser tests: Playwright [S47]

- `page.route(pattern, route => route.fulfill({ json }))` intercepts any
  `fetch`/XHR the page makes and answers it locally; "No requests to the API
  will be made" [S47]. Register the route **before** `page.goto()`.
- `route.fetch()` + `route.fulfill({ response, json })` patches a real
  response; HAR files can record and replay traffic [S47]. We won't use
  live recording (the feed host is reachable, but tests must be
  deterministic).
- Fixtures for KEV Radar: a small hand-made KEV JSON (10–20 entries) that
  covers the edge cases in doc 01: `Known`/`Unknown` ransomware,
  `forensicTriage` Yes/No/missing, empty `cwes`, multi-URL `notes`, a
  malformed `cveID`, an HTML/script payload in `shortDescription` (must
  render as text), Google "Chromium V8" products for the alias test, past
  and future due dates.
- Agent Console tests mock three hosts: the Supabase Auth endpoints, our
  own `/api/*` functions (or run them locally against fakes), and GitHub.
  The Approve flow is tested against a fake GitHub that records the
  trees/commits/refs calls, as the Beach Day example did [S45].
- **Decided (D47, was Q19):** `@playwright/test` and `@axe-core/playwright`
  are added in step 12 as dev dependencies: exact versions at least 14 days
  old, `package-lock.json` committed (CLAUDE.md). Browser tests never run in
  the Netlify build. `.npmrc`
  `ignore-scripts=true` doesn't matter here because the browser is already
  installed in the session.

## 4. Accessibility

### Standard: WCAG 2.2 level AA [S48][S49]

WCAG 2.2 was published on 2023-10-05 and adds nine success criteria to 2.1
(and removes 4.1.1 Parsing) [S49]. The new ones most relevant to us:

| SC | What it means for KEV Radar |
|---|---|
| 2.4.11 Focus Not Obscured (Minimum) | A sticky header must not hide the focused row when tabbing through results |
| 2.5.8 Target Size (Minimum) | Vendor checkboxes, filter chips and "remove" buttons at least 24×24 CSS px (or enough spacing) [S48] |
| 3.3.8 Accessible Authentication (Minimum) | Sign-in must allow password managers and paste; no cognitive puzzles |
| 3.2.6 Consistent Help | Link to How it works in the same place on every page |

Long-standing criteria that matter most here: 1.4.3 contrast (4.5:1 for
body text) [S48], especially for colour-coded badges (ransomware, past
due), which must also carry text, not colour alone (1.4.1); 1.3.1 info and
relationships (results are a list of cards with headings, `ul`/`li`/`article`,
not a `<table>`, D49); 4.1.3 status messages (announce "42 vulnerabilities for 3
vendors" and "Loading catalog…" through a live region); 2.1.1 keyboard
access for the vendor picker and the Approve button.

### Automated checks: axe-core in Playwright [S50]

- `@axe-core/playwright`: `new AxeBuilder({ page }).withTags(['wcag2a',
  'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()` and expect
  `violations` to equal `[]` [S50].
- Scan after the UI reaches each state (picker open, results loaded, error
  state, diff view), because `analyze()` checks the page as it is now [S50].
- WCAG 2.2 rules: add the `wcag22aa` tag **[UNVERIFIED]** that axe-core
  ships rules under that tag for the criteria above. Playwright's own example
  only lists 2.0/2.1 tags [S50].
- Playwright's docs warn that automated tests catch only some problems and
  recommend manual assessment as well [S50]. Plan one manual keyboard and
  screen-reader pass (VoiceOver on iPhone, NVDA or Narrator on Windows)
  before hand-in.
- Second new dev dependency: pinned and justified like Playwright (D47).

## 5. Responsive layout (instead of PWA installability)

- No manifest, no service worker, no install prompt: nothing to test for
  installability, and no offline cache that could show a stale catalog.
- Layout decisions D48–D52 and D54 (Faith's step-12 plan, 2026-12-13): one
  card list, one column on phones, grid rows with a column-header row from
  48rem (no table-to-card swap); render cap of 25 with "Show 25 more";
  header static on phones, sticky from 48rem.
- Test at three viewports with Playwright and route mocks: **320×568**,
  **390×844** and **1280×800**. Assertions:
  - no horizontal scroll (`scrollWidth <= clientWidth`), also at 200% text,
    except code in the diff view;
  - nothing renders before a vendor is picked; then 25 cards and
    "Showing 25 of N"; "Show 25 more" adds 25; a filter change resets to 25;
    focus stays on the button or moves to the first new card;
  - header static below 48rem; from 48rem sticky and never covering the
    focused element (2.4.11);
  - targets ≥ 24 px, primary controls (Retry, Show more) ≥ 44 px;
  - the static `role="status"` loading text is present, and the error state
    has a Retry button;
  - axe finds no violations in the empty, results and error states.
- 1.9 MB feed on a phone: show a loading state, then parse once. Measure
  parse and render on a 4–6× throttled CPU with a generated 1,826-entry
  fixture; that run sets the performance budget (D57) and decides whether a
  Web Worker is needed (D54; none unless it shows a long task). Faith's
  desktop measurement: 212 KB gzip, ~17 ms cold parse; the phone figure is
  **[UNVERIFIED]** until the throttled run and the step-14 device check.

## 6. Proposed test layers

| Layer | Tool | Covers | Runs where |
|---|---|---|---|
| Unit | `node --test` | KEV validation, vendor aliases, sorting, date maths, path allow/deny list, diff builder, id format checks | Claude Code sessions, locally |
| Functions | `node --test` + local fakes (Anthropic SSE mock, fake Supabase JWKS, fake GitHub, in-memory Blobs) | Auth fail-closed paths (401/403/503), production-context check, deadlines, job idempotency, Approve checks | Same |
| Browser | Playwright + route mocks | Radar flows, sign-in UI, chat, diff, Approve; three viewports | Same |
| Accessibility | `@axe-core/playwright` + one manual pass | WCAG 2.2 AA | Same |
| Static checks (existing) | `node --test` | No inline scripts/styles; anonymity of `public/` | Same |

Not in the Netlify build. They also run in GitHub Actions on PRs and pushes
to `main` (decision D25): Actions doesn't see Netlify secrets, but a workflow
file is on the agents' deny list, so you add it by hand at step 12.
