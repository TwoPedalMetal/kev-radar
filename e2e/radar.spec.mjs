// Radar behaviour (D47, D50-D52, D54). Strings from docs/design/ux-spec.md.
import { test, expect, openRadar, pickVendor, searchBox, cards, loadingStatus, horizontalOverflow } from "./fixtures.mjs";
import { BIG_COUNT, FIXED, LONG_VENDOR, generateFeed, smallFeed } from "./feed.mjs";

const resultsHeading = (page) => page.getByRole("heading", { level: 2, name: /vulnerabilit(y|ies) for \d+ vendors?/ });

test.describe("loading and errors (D54)", () => {
  test("static loading text, search disabled until the catalog is in", async ({ page, net }) => {
    let release;
    net.setFeed({ gate: new Promise((r) => { release = r; }) });
    await page.goto("/");
    await expect(loadingStatus(page)).toBeVisible();
    await expect(searchBox(page)).toBeDisabled();
    await expect(page.getByText("Waiting for the catalog.")).toBeVisible();
    release();
    await expect(searchBox(page)).toBeEnabled();
    await expect(page.getByText(/Catalog loaded: \d[\d,]* entries/)).toBeVisible();
    expect(net.feedRequests, "one fetch per visit").toBe(1);
  });

  test("stat tiles: catalog numbers after loading, list numbers after a pick", async ({ page }) => {
    await page.goto("/");
    // Hidden until the feed is read, so no empty boxes while loading.
    const catalog = page.locator("#catalog-stats");
    await expect(catalog.locator(".stat")).toHaveCount(4);
    await expect(catalog.locator(".stat").first()).toContainText("1,826");
    await expect(catalog).toContainText("with ransomware use confirmed");
    await expect(page.locator("#result-stats")).toBeHidden();
    await pickVendor(page, "Fortinet");
    const results = page.locator("#result-stats .stat");
    await expect(results).toHaveCount(3);
    // The first tile and the heading count the same list.
    const n = (await page.locator("#results-heading").textContent()).match(/^(\d+)/)[1];
    await expect(results.first().locator("dd")).toHaveText(n);
  });

  test("failed load shows the alert and Retry recovers; focus moves to the status", async ({ page, net }) => {
    net.allowConsoleErrors(); // the 503 is logged by the browser
    net.setFeed({ mode: "fail" });
    await page.goto("/");
    const alert = page.getByRole("alert").filter({ hasText: "Unable to load the CISA catalog. Check your connection, then select Retry." });
    await expect(alert).toBeVisible();
    const retry = page.getByRole("button", { name: "Retry" });
    const box = await retry.boundingBox();
    expect(box.height, "Retry is at least 44 px high").toBeGreaterThanOrEqual(44);
    net.setFeed({}); // feed healthy again
    await retry.click();
    await expect(searchBox(page)).toBeEnabled();
    await expect(alert).toBeHidden();
  });

  test("a network failure and a bad payload give the same error state", async ({ page, net }) => {
    net.allowConsoleErrors();
    for (const mode of ["abort", "garbage"]) {
      net.setFeed({ mode });
      await page.goto("/");
      await expect(page.getByRole("alert").filter({ hasText: "Unable to load the CISA catalog." })).toBeVisible();
    }
  });

  test("malformed entries are skipped and counted, not fatal", async ({ page, net }) => {
    net.setFeed({ body: JSON.stringify(smallFeed()) });
    await openRadar(page);
    await expect(page.getByText("1 entry could not be read and was skipped.")).toBeVisible();
  });
});

test.describe("empty state and picker (D50, D51)", () => {
  test("nothing is rendered until a vendor is picked", async ({ page }) => {
    await openRadar(page);
    await expect(page.getByText("Choose the vendors you use to see their known exploited vulnerabilities.")).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^CVE-\d{4}-\d+/ })).toHaveCount(0);
    await expect(page.getByText("Most common")).toBeVisible();
  });

  test("no Agents link for visitors, nav order and aria-current", async ({ page }) => {
    await openRadar(page);
    await expect(page.locator('a[href^="/agents"]:visible')).toHaveCount(0);
    const nav = page.getByRole("banner").getByRole("navigation");
    await expect(nav.getByRole("link")).toHaveText(["Radar", "How it works", "Resources"]);
    await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/account/");
    await expect(nav.getByRole("link", { name: "Radar" })).toHaveAttribute("aria-current", "page");
  });

  test("at most 30 matches plus an 'N more' line", async ({ page }) => {
    await openRadar(page);
    await searchBox(page).fill("a");
    const more = page.getByText(/^\d+ more\. Keep typing to narrow the list\.$/);
    await expect(more).toBeVisible();
    const n = Number((await more.textContent()).match(/^(\d+)/)[1]);
    expect(n).toBeGreaterThan(0);
    // Match buttons look like "Name (count)".
    const matches = page.getByRole("button", { name: /\(\d[\d,]*\)$/ });
    expect(await matches.count()).toBeLessThanOrEqual(30);
    expect(await matches.count()).toBeGreaterThan(0);
  });

  test("no match message uses the query as text", async ({ page }) => {
    await openRadar(page);
    await searchBox(page).fill("<b>zzzz</b>");
    await expect(page.getByText('No vendor matches "<b>zzzz</b>". Try a shorter name, or check the spelling.')).toBeVisible();
    await expect(page.locator("b", { hasText: "zzzz" })).toHaveCount(0);
  });

  test("chips are removable and Clear all appears at two", async ({ page }) => {
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    await expect(page.getByRole("heading", { name: "Your vendors (1)" })).toBeVisible();
    await pickVendor(page, "Tinyvendor");
    await expect(page.getByRole("heading", { name: "Your vendors (2)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Clear all" })).toBeVisible();
    await page.getByRole("button", { name: "Remove Fortinet" }).click();
    await expect(page.getByRole("heading", { name: "Your vendors (1)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove Fortinet" })).toHaveCount(0);
    await page.getByRole("button", { name: "Remove Tinyvendor" }).click();
    await expect(page.locator("article.card:visible")).toHaveCount(0); // results container is hidden
    await expect(page.getByText("Choose the vendors you use to see their known exploited vulnerabilities.")).toBeVisible();
  });

  test("removing a chip keeps focus inside the page (next chip, else search)", async ({ page }) => {
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    await pickVendor(page, "Tinyvendor");
    await page.getByRole("button", { name: "Remove Fortinet" }).click();
    await expect(page.getByRole("button", { name: "Remove Tinyvendor" })).toBeFocused();
    await page.getByRole("button", { name: "Remove Tinyvendor" }).click();
    await expect(searchBox(page)).toBeFocused();
  });
});

test.describe("render cap (D50)", () => {
  test("25 cards, Show 25 more, counts, focus on the first new card", async ({ page }) => {
    await openRadar(page);
    await pickVendor(page, "Microsoft");
    const total = FIXED.Microsoft.count;
    await expect(cards(page)).toHaveCount(25);
    await expect(page.getByText(`Showing 25 of ${total}`)).toBeVisible();
    await expect(resultsHeading(page)).toContainText(`${total} vulnerabilities for 1 vendor`);
    const more = page.getByRole("button", { name: "Show 25 more" });
    expect((await more.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await more.click();
    await expect(cards(page)).toHaveCount(50);
    await expect(page.getByText(`Showing 50 of ${total}`)).toBeVisible();
    // Focus lands on the CVE link of the first new card (the 26th).
    const firstNew = cards(page).nth(25).getByRole("link").first();
    await expect(firstNew).toBeFocused();
  });

  test("last page: button removed, 'Showing N of N' takes focus", async ({ page }) => {
    await openRadar(page);
    await pickVendor(page, "Fortinet"); // 95 entries
    // The last step reads "Show 20 more" in the page (spec says "Show 25 more"): any count.
    const more = page.getByRole("button", { name: /^Show \d+ more$/ });
    for (let i = 0; i < 3; i++) await more.click();
    await expect(cards(page)).toHaveCount(FIXED.Fortinet.count);
    await expect(page.getByRole("button", { name: /^Show \d+ more$/ })).toHaveCount(0);
    const t = page.getByText(`Showing ${FIXED.Fortinet.count} of ${FIXED.Fortinet.count}`);
    await expect(t).toBeVisible();
    await expect(t).toBeFocused();
  });

  test("a vendor with fewer than 25 entries shows no Show-more button", async ({ page }) => {
    await openRadar(page);
    await pickVendor(page, "Tinyvendor");
    await expect(cards(page)).toHaveCount(FIXED.Tinyvendor.count);
    await expect(page.getByRole("button", { name: "Show 25 more" })).toHaveCount(0);
  });

  test("a filter change resets to 25 and focus stays on the control", async ({ page }) => {
    await openRadar(page);
    await pickVendor(page, "Microsoft");
    await page.getByRole("button", { name: "Show 25 more" }).click();
    await expect(cards(page)).toHaveCount(50);
    const sort = page.getByLabel("Sort");
    await sort.focus(); // selectOption alone does not focus the control
    await sort.selectOption({ index: 1 });
    await expect(cards(page)).toHaveCount(25);
    await expect(sort).toBeFocused();
  });

  test("the whole catalog is never rendered", async ({ page }) => {
    await openRadar(page);
    for (const v of ["Microsoft", "Fortinet", "Google"]) await pickVendor(page, v);
    expect(await cards(page).count()).toBeLessThanOrEqual(25);
    expect(BIG_COUNT).toBe(JSON.parse(JSON.stringify(generateFeed())).vulnerabilities.length);
  });
});

test.describe("card content and safety", () => {
  test("feed text renders as text, links are safe, wording rules hold", async ({ page, net }) => {
    net.setFeed({ body: JSON.stringify(smallFeed()) });
    await openRadar(page);
    await searchBox(page).fill("img");
    await page.getByRole("button", { name: /^<img/ }).first().click();
    await expect(page.locator("main img")).toHaveCount(0);
    await expect(page.locator("main script, main b")).toHaveCount(0);

    await page.getByRole("button", { name: "Remove <img src=x onerror=alert(1)>" }).click();
    await pickVendor(page, "Tinyvendor");
    const body = page.locator("main");
    await expect(body.locator('a[href^="javascript:"]')).toHaveCount(0);
    for (const a of await body.locator('a[target="_blank"]').all()) {
      await expect(a).toHaveAttribute("rel", /noopener/);
      await expect(a).toHaveAttribute("rel", /noreferrer/);
    }
    await expect(page.getByText(/overdue|not affected|you're safe|no risk/i)).toHaveCount(0);
  });

  test("past due date badge and ransomware badge carry text", async ({ page, net }) => {
    net.setFeed({ body: JSON.stringify(smallFeed()) });
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    await expect(page.getByText("Past the CISA federal due date").first()).toBeVisible();
    await expect(page.getByText("Used in ransomware campaigns (CISA confirmed)").first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^CVE-2098-/ }).first()).toHaveAttribute("href", /^https:\/\//);
  });
});

test.describe("header (D52)", () => {
  test("static on phones, sticky from 48rem, never covers focus", async ({ page }, testInfo) => {
    await openRadar(page);
    await pickVendor(page, "Microsoft");
    await page.getByRole("button", { name: "Show 25 more" }).click();
    const position = await page.locator("body > header, header").first().evaluate((h) => getComputedStyle(h).position);
    const wide = (page.viewportSize()?.width ?? 0) >= 768;
    if (wide) expect(position).toBe("sticky"); else expect(position).not.toMatch(/sticky|fixed/);

    // Scroll far down, then focus a card link: the header must not cover it.
    await page.evaluate(() => window.scrollTo(0, 3000));
    const link = cards(page).nth(10).getByRole("link").first();
    await link.focus();
    const headerBottom = await page.locator("header").first().evaluate((h) => Math.max(0, h.getBoundingClientRect().bottom));
    const top = (await link.boundingBox()).y;
    const hdrPos = wide ? headerBottom : 0;
    expect(top, `focused link top ${top} vs header bottom ${hdrPos} (${testInfo.project.name})`).toBeGreaterThanOrEqual(hdrPos);
    // Keyboard path: Tab from the link keeps the next focus uncovered too.
    await page.keyboard.press("Tab");
    const next = await page.evaluate(() => document.activeElement.getBoundingClientRect().top);
    const hb2 = await page.locator("header").first().evaluate((h) => Math.max(0, h.getBoundingClientRect().bottom));
    if (wide) expect(next).toBeGreaterThanOrEqual(hb2);
  });

  test("skip link is the first focusable element", async ({ page }) => {
    await openRadar(page);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  });
});

test.describe("reflow (WCAG 1.4.10, D49)", () => {
  for (const zoom of [100, 200]) {
    test(`no horizontal scroll at ${zoom}% text: empty, results, long names`, async ({ page }) => {
      await page.goto("/");
      if (zoom !== 100) await page.evaluate((z) => { document.documentElement.style.fontSize = `${z}%`; }, zoom);
      await expect(searchBox(page)).toBeEnabled({ timeout: 15_000 });
      const check = async (label) => {
        const { scrollWidth, clientWidth } = await horizontalOverflow(page);
        expect(scrollWidth, `${label}: scrollWidth ${scrollWidth} > clientWidth ${clientWidth}`).toBeLessThanOrEqual(clientWidth);
      };
      await check("empty state");
      await searchBox(page).fill("a");
      await check("picker with 30 matches");
      await pickVendor(page, "Fortinet");
      await check("results");
      await pickVendor(page, LONG_VENDOR);
      await check("results with 90-character product name");
      // Open every <details> in the first cards, which holds the longest text.
      for (const d of await cards(page).first().locator("details").all()) await d.locator("summary").click();
      await check("card details open");
    });
  }
});
