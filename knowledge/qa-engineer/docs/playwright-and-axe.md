# Playwright route mocks and axe

Sources (retrieved 2026-12-13): Playwright Mock APIs https://playwright.dev/docs/mock (cached 2026-12-13);
Playwright accessibility testing https://playwright.dev/docs/accessibility-testing (cached 2026-12-12).

- `page.route(glob, (route) => route.fulfill({ status, contentType, body | json }))` answers requests locally. Register before `page.goto()`.
- Route every external host the page uses (KEV feed on raw.githubusercontent.com, Supabase, `/api/*`); `route.abort()` anything unexpected so a test can never reach the network by accident.
- In these sessions Chromium and Playwright are preinstalled globally: `createRequire(import.meta.url)("playwright")` works without a dependency. For CI the project needs `@playwright/test` pinned (D47, step 12).
- axe: `new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze()` then expect `violations` to equal `[]`. Needs `@axe-core/playwright` (not installed yet; added in step 12 per D47), so there is no runnable axe example yet. axe finds roughly a third to a half of WCAG issues; keyboard and screen-reader checks stay manual.
