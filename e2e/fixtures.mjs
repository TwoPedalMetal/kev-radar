// Shared Playwright test fixture: no real network, ever.
//
// - Requests to the test server (127.0.0.1) pass through.
// - The KEV feed URL is answered from a fixture (or a failure mode).
// - Supabase hosts are answered with a 401 JSON error and counted.
// - Everything else is aborted and recorded; the test then FAILS.
// - Console errors, page errors and CSP violations fail the test too,
//   unless the test says it expects them (net.allowConsoleErrors()).
//
// Registered before page.goto(), as Playwright's route mocks require.
import { test as base, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { FEED_URL } from "../public/js/kev.mjs";
import { generateFeed } from "./feed.mjs";

export { expect, FEED_URL };

export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function axeViolations(page, { include } = {}) {
  let b = new AxeBuilder({ page }).withTags(AXE_TAGS);
  if (include) b = b.include(include);
  const { violations } = await b.analyze();
  // Short, readable form for failure messages.
  return violations.map((v) => ({
    id: v.id, impact: v.impact, help: v.help,
    nodes: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
  }));
}

const isLocal = (url) => /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url);

export const test = base.extend({
  net: [async ({ page }, use, testInfo) => {
    const state = {
      unmocked: [],
      supabase: [],
      feedRequests: 0,
      consoleErrors: [],
      expectErrors: false,
      // How the feed route answers. Replace with setFeed*/ for each test.
      feed: { mode: "ok", body: null, gate: null },
      allowConsoleErrors() { state.expectErrors = true; },
      setFeed(obj) { state.feed = { mode: "ok", body: globalThis.__bigFeed, gate: null, ...obj }; },
    };
    // Default feed: the big generated one, built once per worker.
    state.feed.body = (globalThis.__bigFeed ??= JSON.stringify(generateFeed()));

    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => {
        console.error(`CSP violation: ${e.violatedDirective} blocked ${e.blockedURI}`);
      });
    });
    page.on("console", (m) => { if (m.type() === "error") state.consoleErrors.push(m.text()); });
    page.on("pageerror", (e) => state.consoleErrors.push(`pageerror: ${e.message}`));

    await page.route("**/*", async (route) => {
      const url = route.request().url();
      if (isLocal(url)) return route.continue();
      if (url.startsWith(FEED_URL)) {
        state.feedRequests++;
        const f = state.feed;
        if (f.gate) await f.gate;
        if (f.mode === "fail") return route.fulfill({ status: 503, contentType: "text/plain", body: "unavailable" });
        if (f.mode === "abort") return route.abort("connectionreset");
        if (f.mode === "garbage") return route.fulfill({ status: 200, contentType: "text/plain", body: "<html>not json" });
        // Live feed is served as text/plain with CORS *; do the same.
        return route.fulfill({
          status: 200, contentType: "text/plain; charset=utf-8",
          headers: { "access-control-allow-origin": "*", "cache-control": "max-age=300" },
          body: f.body,
        });
      }
      if (/^https:\/\/[a-z0-9-]+\.supabase\.co\//i.test(url)) {
        state.supabase.push(url);
        return route.fulfill({ status: 401, contentType: "application/json",
          headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ message: "mocked: no live Supabase in tests" }) });
      }
      state.unmocked.push(`${route.request().method()} ${url}`);
      return route.abort("blockedbyclient");
    });

    await use(state);

    expect(state.unmocked, "requests that left the test server unmocked").toEqual([]);
    if (!state.expectErrors) {
      expect(state.consoleErrors, "console errors / CSP violations").toEqual([]);
    }
  }, { auto: true }],
});

// ---- page helpers (selectors follow docs/design/ux-spec.md) ----

// Serves config.mjs with the pre-step-13 placeholders, so the "sign-in isn't
// turned on" state stays tested now that the real config holds the project URL.
export async function usePlaceholderConfig(page) {
  await page.route("**/js/config.mjs", async (route) => {
    const res = await route.fetch();
    const body = (await res.text())
      .replace(/export const SUPABASE_URL = "[^"]*";/, "export const SUPABASE_URL = \"__SUPABASE_URL__\";")
      .replace(/export const SUPABASE_PUBLISHABLE_KEY = "[^"]*";/, "export const SUPABASE_PUBLISHABLE_KEY = \"__SUPABASE_PUBLISHABLE_KEY__\";");
    await route.fulfill({ response: res, body });
  });
}

export const loadingStatus = (page) => page.getByText("Loading the CISA catalog…");
export const searchBox = (page) => page.getByLabel("Search vendors");
export const cards = (page) => page.locator("article.card");

export async function openRadar(page) {
  await page.goto("/");
  await expect(searchBox(page)).toBeEnabled({ timeout: 15_000 });
}

// Type a query and pick the first match whose button label starts with `name`.
export async function pickVendor(page, name) {
  await searchBox(page).fill(name);
  await page.getByRole("button", { name: new RegExp(`^${name}\\b`) }).first().click();
}

export function horizontalOverflow(page) {
  return page.evaluate(() => {
    const el = document.scrollingElement;
    return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
  });
}
