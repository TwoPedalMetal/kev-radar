// Header account slot (docs/design/ux-spec.md § 6.1): "Sign in" for anonymous
// visitors, the stored email for a stored session, no horizontal overflow at
// 320/390/1280 (the three projects), axe clean. No real Supabase: the fixture
// answers its hosts with a 401.
import { test, expect, axeViolations, openRadar } from "./fixtures.mjs";
import { SUPABASE_URL } from "../public/js/config.mjs";

const KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const EMAIL = "someone.with.a.fairly.long.address@subdomain.example.com";
const session = (email) => JSON.stringify({
  access_token: "x.y.z", refresh_token: "r", expires_at: 1, token_type: "bearer", user: { id: "u", email },
});

async function storeSession(page, value) {
  await page.addInitScript(([k, v]) => { localStorage.setItem(k, v); }, [KEY, value]);
}
const slot = (page) => page.getByRole("banner").locator("a.account-slot");
const noOverflow = async (page) => {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, cw: document.scrollingElement.clientWidth }));
  expect(sw).toBeLessThanOrEqual(cw);
};

for (const path of ["/", "/how-it-works/", "/resources/"]) {
  test(`${path}: signed out shows "Sign in", linking to /account/`, async ({ page, net }) => {
    await page.goto(path);
    await expect(slot(page)).toHaveText("Sign in");
    await expect(slot(page)).toHaveAttribute("href", "/account/");
    await expect(page.locator("html")).not.toHaveAttribute("data-account", /.*/);
    expect(net.supabase, "anonymous visitors never touch Supabase").toEqual([]);
    expect(await page.locator('script[src*="supabase"]').count()).toBe(0);
    expect(await axeViolations(page)).toEqual([]);
    await noOverflow(page);
  });
}

for (const path of ["/how-it-works/", "/resources/"]) {
  test(`${path}: a stored session shows the email, name "Account: ...", no overflow, axe clean`, async ({ page, net }) => {
    await storeSession(page, session(EMAIL));
    await page.goto(path);
    await expect(slot(page)).toContainText(EMAIL);
    await expect(page.locator("html")).not.toHaveAttribute("data-account", /.*/);
    await expect(page.getByRole("banner").getByRole("link", { name: `Account: ${EMAIL}` })).toHaveAttribute("href", "/account/");
    const box = await slot(page).boundingBox();
    const vw = page.viewportSize().width;
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
    expect(box.width).toBeLessThanOrEqual(vw < 768 ? 144.5 : 320.5); // 9rem / 20rem
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await slot(page).locator(".account-slot__text").evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true); // CSS ellipsis, whole email in the DOM
    await noOverflow(page);
    expect(await axeViolations(page)).toEqual([]);
    expect(net.supabase, "pages that don't verify make no Supabase call").toEqual([]);
  });
}

test("a stored value without an email shows 'Account'", async ({ page }) => {
  await storeSession(page, "not json");
  await page.goto("/resources/");
  await expect(slot(page)).toHaveText("Account");
  await expect(page.locator("html")).not.toHaveAttribute("data-account", /.*/);
});

test("the slot text is hidden until the module fills it (no 'Sign in' flash)", async ({ page }) => {
  await storeSession(page, session("a@example.com"));
  await page.addInitScript(() => {
    window.__flag = [];
    const set = Element.prototype.setAttribute, rem = Element.prototype.removeAttribute;
    Element.prototype.setAttribute = function (n, v) { if (n === "data-account") window.__flag.push(v); return set.call(this, n, v); };
    Element.prototype.removeAttribute = function (n) { if (n === "data-account") window.__flag.push(null); return rem.call(this, n); };
  });
  await page.goto("/resources/");
  await expect(slot(page)).toContainText("a@example.com");
  const seen = await page.evaluate(() => window.__flag);
  expect(seen[0]).toBe("pending");
  expect(seen.at(-1)).toBeNull();
});

test("Radar: an expired stored session is quietly swapped to 'Sign in' after verification", async ({ page, net }) => {
  net.allowConsoleErrors(); // the mocked Supabase 401 shows as a browser console line
  await storeSession(page, session("gone@example.com"));
  await openRadar(page);
  await expect(slot(page)).toHaveText("Sign in", { timeout: 15_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(net.supabase.length, "verification did reach the (mocked) Supabase host").toBeGreaterThan(0);
  await noOverflow(page);
});

test("callback page: brand only, no nav, no slot", async ({ page }) => {
  await page.goto("/agents/callback/");
  await expect(page.getByText("KEV Radar", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.locator("a.account-slot")).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
});
