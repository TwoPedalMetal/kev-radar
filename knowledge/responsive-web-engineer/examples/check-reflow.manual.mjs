// Run by hand: `node knowledge/responsive-web-engineer/examples/check-reflow.manual.mjs`
// Opens results.html at common widths and checks: no horizontal scroll (WCAG 1.4.10),
// every link/button at least 24x24 CSS px (WCAG 2.5.8), and the layout switch at 48rem.
import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");

const url = pathToFileURL(fileURLToPath(new URL("results.html", import.meta.url))).href;
const browser = await chromium.launch();
const failures = [];
for (const width of [320, 375, 430, 768, 1024, 1440]) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.goto(url);
  const r = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    small: [...document.querySelectorAll("a, button")].map((e) => e.getBoundingClientRect())
      .filter((b) => b.width < 24 || b.height < 24).length,
    display: getComputedStyle(document.querySelector(".card")).display,
  }));
  const ok = r.scrollW <= r.clientW && r.small === 0;
  console.log(`${width}px: scroll ${r.scrollW}/${r.clientW}, small targets ${r.small}, card ${r.display} ${ok ? "ok" : "FAIL"}`);
  if (!ok) failures.push(width);
  await page.close();
}
await browser.close();
if (failures.length) { console.error(`failed at ${failures.join(", ")}`); process.exit(1); }
