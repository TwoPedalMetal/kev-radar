// Worked example (run by hand: `node knowledge/qa-engineer/examples/route-mock.manual.mjs`).
// Serves a tiny page and a fixture KEV feed entirely from route mocks, then checks that
// hostile text from the feed renders as text. Uses the session's preinstalled Playwright.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");

const fixture = await readFile(new URL("../../kev-data-integrator/examples/fixtures/kev-sample.json", import.meta.url), "utf8");
const page_html = `<!doctype html><title>t</title><ul id=list></ul><script type=module>
const r = await fetch("https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json");
const data = await r.json();
for (const v of data.vulnerabilities) {
  const li = document.createElement("li");
  li.textContent = v.cveID + " " + v.shortDescription;
  document.getElementById("list").append(li);
}
document.body.dataset.done = "1";
</script>`;

const browser = await chromium.launch();
const page = await browser.newPage();
const seen = [];
await page.route("**/*", (route) => {
  const url = route.request().url();
  seen.push(url);
  if (url === "https://kev.test/") return route.fulfill({ contentType: "text/html", body: page_html });
  if (url.startsWith("https://raw.githubusercontent.com/cisagov/kev-data/")) {
    return route.fulfill({ contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: fixture });
  }
  return route.abort(); // nothing else may leave the browser
});
await page.goto("https://kev.test/");
await page.waitForSelector("body[data-done]");
const items = await page.locator("#list li").count();
const injected = await page.locator("#list img, #list script").count();
await browser.close();

const expected = JSON.parse(fixture).vulnerabilities.length;
if (items !== expected || injected !== 0) throw new Error(`items ${items}/${expected}, injected elements ${injected}`);
console.log(`ok: ${items} entries rendered as text, 0 injected elements, ${seen.length} requests all mocked`);
