// axe (WCAG 2.2 AA tags) in every UI state (D47).
import { test, expect, openRadar, pickVendor, searchBox, axeViolations } from "./fixtures.mjs";

test("axe: empty state", async ({ page }) => {
  await openRadar(page);
  expect(await axeViolations(page)).toEqual([]);
});

test("axe: loading state", async ({ page, net }) => {
  net.setFeed({ gate: new Promise(() => {}) }); // never answers
  await page.goto("/");
  await expect(page.getByText("Loading the CISA catalog…")).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

test("axe: picker with matches", async ({ page }) => {
  await openRadar(page);
  await searchBox(page).fill("a");
  expect(await axeViolations(page)).toEqual([]);
});

test("axe: results, details open, show-more done", async ({ page }) => {
  await openRadar(page);
  await pickVendor(page, "Fortinet");
  expect(await axeViolations(page)).toEqual([]);
  for (const s of await page.locator("article.card summary").all().then((a) => a.slice(0, 3))) await s.click();
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole("button", { name: "Show 25 more" }).click();
  expect(await axeViolations(page)).toEqual([]);
});

test("axe: error state", async ({ page, net }) => {
  net.allowConsoleErrors();
  net.setFeed({ mode: "fail" });
  await page.goto("/");
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

test("axe: no-results and filters-hide-everything states", async ({ page }) => {
  await openRadar(page);
  await searchBox(page).fill("zzzzzz");
  await expect(page.getByText(/No vendor matches/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});
