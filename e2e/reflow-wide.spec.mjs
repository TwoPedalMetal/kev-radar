// Reflow with a wide font (WCAG 1.4.10, D49). Linux CI fonts are wider than
// Windows ones, so a layout that fits locally can still overflow there. This
// forces a wide font at 200% text on every public page, and also checks that
// nothing in the Radar's hero is cut off (the hero clips its overflow).
import { test, expect, searchBox, pickVendor } from "./fixtures.mjs";

const scan = (page) => page.evaluate(() => {
  const width = document.documentElement.clientWidth;
  const out = [];
  for (const e of document.querySelectorAll("main *, header *, footer *")) {
    const r = e.getBoundingClientRect();
    if (r.width > 1 && r.right > width + 0.5) out.push(`${e.tagName}.${e.className} ends at ${Math.round(r.right)}`);
  }
  const hero = document.querySelector(".hero");
  if (hero) {
    const edge = hero.getBoundingClientRect().right;
    for (const e of hero.querySelectorAll(".hero__text *")) {
      if (e.getBoundingClientRect().right > edge + 0.5) out.push(`cut off in the hero: ${e.tagName}.${e.className}`);
    }
  }
  return { scrollWidth: document.scrollingElement.scrollWidth, width, out: out.slice(0, 10) };
});

for (const path of ["/", "/how-it-works/", "/resources/", "/account/"]) {
  test(`${path}: no horizontal scroll or clipped text with a wide font at 200% text`, async ({ page }) => {
    await page.goto(path);
    // CSSOM changes are allowed by the CSP (a <style> tag would not be).
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
      document.documentElement.style.setProperty("--font-sans", "Verdana, 'DejaVu Sans', sans-serif");
    });
    if (path === "/") {
      await expect(searchBox(page)).toBeEnabled({ timeout: 15_000 });
      await pickVendor(page, "Fortinet");
    } else {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    const r = await scan(page);
    expect(r.out, "elements past the right edge").toEqual([]);
    expect(r.scrollWidth).toBeLessThanOrEqual(r.width);
  });
}
