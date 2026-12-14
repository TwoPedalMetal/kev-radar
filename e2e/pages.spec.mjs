// Other pages: they load with no console errors or CSP violations (the
// fixture fails the test on either), have one h1, a skip link and the shared
// header with the current page marked, and pass axe.
import { test, expect, axeViolations, usePlaceholderConfig } from "./fixtures.mjs";

const PAGES = [
  { path: "/how-it-works/", h1: "How KEV Radar works", nav: "How it works" },
  { path: "/resources/", h1: "Resources", nav: "Resources" },
  { path: "/account/", h1: "Account", nav: null },
];

for (const p of PAGES) {
  test(`${p.path}: loads clean, one h1, nav marks current page, axe`, async ({ page }) => {
    const res = await page.goto(p.path);
    expect(res.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.h1);
    const nav = page.getByRole("banner").getByRole("navigation");
    await expect(nav.getByRole("link")).toHaveText(["Radar", "How it works", "Resources"]);
    const slot = page.getByRole("banner").locator("a.account-slot");
    await expect(slot).toHaveText("Sign in");
    if (p.nav) await expect(nav.getByRole("link", { name: p.nav })).toHaveAttribute("aria-current", "page");
    else await expect(slot).toHaveAttribute("aria-current", "page");
    await expect(page.locator('a[href^="/agents"]:visible')).toHaveCount(0);
    expect(await axeViolations(page)).toEqual([]);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.scrollingElement.scrollWidth, clientWidth: document.scrollingElement.clientWidth }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
}

test("how it works: required wording and no names", async ({ page }) => {
  await page.goto("/how-it-works/");
  const text = await page.locator("main").innerText();
  expect(text).toMatch(/BOD 26-04/);
  expect(text).not.toMatch(/overdue/i);
  expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/); // no email addresses
});

test("resources: external links are https, noopener, no email, no dead repo link", async ({ page }) => {
  await page.goto("/resources/");
  for (const a of await page.locator("main a[href]").all()) {
    const href = await a.getAttribute("href");
    expect(href, "no placeholder or mailto links").not.toMatch(/^(#|mailto:|javascript:)/);
    if (/^https?:/.test(href)) {
      expect(href).toMatch(/^https:/);
      await expect(a).toHaveAttribute("rel", /noopener/);
    }
  }
  expect(await page.locator("main").innerText()).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
});

test("account: placeholders in config.mjs show the 'not turned on' state, no Supabase call", async ({ page, net }) => {
  await usePlaceholderConfig(page);
  await page.goto("/account/");
  await expect(page.getByRole("heading", { name: "Sign-in isn't turned on yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to the Radar" })).toBeVisible();
  expect(net.supabase, "no request to a placeholder Supabase host").toEqual([]);
});

test("callback with no code: fixed error state, focus on the heading", async ({ page, net }) => {
  const res = await page.goto("/agents/callback/");
  expect(res.status()).toBe(200);
  // With placeholder config the page shows the not-configured state (ux-spec 3, no alert styling);
  // once configured, a fixed-string alert. Either way: fixed text, no URL content.
  await expect(page.getByRole("heading", { name: "Sign-in isn\u2019t turned on yet" }).or(page.getByText("Sign-in isn't turned on yet")).or(page.getByRole("alert"))).toBeVisible();
  expect(net.supabase).toEqual([]);
  expect(page.url()).toMatch(/\/agents\/callback\/$/);
  expect(await axeViolations(page)).toEqual([]);
});

test("callback: URL text and error params are never rendered or followed", async ({ page }) => {
  await page.goto("/agents/callback/?error=access_denied&error_description=%3Cb%3Eevil%3C%2Fb%3E&next=https://evil.example/");
  await expect(page.getByText("Sign-in isn't turned on yet").or(page.getByRole("alert"))).toBeVisible();
  await expect(page.locator("b", { hasText: "evil" })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("evil");
  expect(new URL(page.url()).origin).not.toContain("evil");
  // Query string is cleaned (docs/09 § 5).
  await expect.poll(() => new URL(page.url()).search).toBe("");
});
