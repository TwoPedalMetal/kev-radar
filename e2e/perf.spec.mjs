// CPU-throttled run with the 1,826-entry fixture (D54, D57). Prints the
// measured numbers and enforces the budget below. Opt out: E2E_PERF_ENFORCE=0.
import { test, expect, openRadar, pickVendor, cards } from "./fixtures.mjs";
import { BIG_COUNT } from "./feed.mjs";

const RATES = (process.env.E2E_THROTTLE ?? "4,6").split(",").map(Number);
// D57 budget at 4x and 6x CPU throttle. Longest task is loose on purpose: worst
// seen was ~497 ms (6x, phone-small, loaded PC); 800 ms leaves headroom so a
// busy machine does not make it flaky, yet still catches a real regression.
const BUDGET = { catalogLoadedMs: 4000, pickToCardsMs: 1500, longestTaskMs: 800 };

for (const rate of RATES) {
  test(`throttled ${rate}x: time to first results and long tasks`, async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      window.__perf = { longtasks: [], catalogAt: null, cardsAt: null };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.longtasks.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) }); })
        .observe({ type: "longtask", buffered: true });
      const mo = new MutationObserver(() => {
        const p = window.__perf;
        if (p.catalogAt === null && /Catalog loaded:/.test(document.body?.innerText ?? "")) p.catalogAt = Math.round(performance.now());
        if (p.cardsAt === null && document.querySelector("article.card")) p.cardsAt = Math.round(performance.now());
      });
      document.addEventListener("DOMContentLoaded", () => mo.observe(document.body, { childList: true, subtree: true, characterData: true }));
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate });

    await page.goto("/");
    await expect(page.getByLabel("Search vendors")).toBeEnabled({ timeout: 60_000 });
    const afterLoad = await page.evaluate(() => ({ ...window.__perf, longtasks: [...window.__perf.longtasks] }));
    const t0 = await page.evaluate(() => performance.now());
    await pickVendor(page, "Microsoft");
    await expect(cards(page).first()).toBeVisible({ timeout: 30_000 });
    const t1 = await page.evaluate(() => performance.now());
    const end = await page.evaluate(() => window.__perf);
    const dur = (a) => a.map((t) => t.dur);
    const result = {
      project: testInfo.project.name, cpuThrottle: `${rate}x`, entries: BIG_COUNT,
      catalogLoadedMs: afterLoad.catalogAt,
      pickToFirstCardsMs: Math.round(t1 - t0),
      cardsRendered: await cards(page).count(),
      longTasksDuringLoad: { count: afterLoad.longtasks.length, maxMs: Math.max(0, ...dur(afterLoad.longtasks)), totalMs: dur(afterLoad.longtasks).reduce((a, b) => a + b, 0) },
      longTasksTotal: { count: end.longtasks.length, maxMs: Math.max(0, ...dur(end.longtasks)) },
    };
    console.log("PERF " + JSON.stringify(result));
    await testInfo.attach("perf.json", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
    expect(result.cardsRendered).toBe(25);
    if (process.env.E2E_PERF_ENFORCE !== "0") {
      expect(result.catalogLoadedMs).toBeLessThan(BUDGET.catalogLoadedMs);
      expect(result.pickToFirstCardsMs).toBeLessThan(BUDGET.pickToCardsMs);
      expect(result.longTasksTotal.maxMs).toBeLessThan(BUDGET.longestTaskMs);
    }
  });
}
