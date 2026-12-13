import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseCatalog, safeLinks, cveLink, matches, newestFirst } from "./kev-validate.mjs";

const fixture = JSON.parse(fs.readFileSync(new URL("./fixtures/kev-sample.json", import.meta.url), "utf8"));

test("keeps valid entries and counts the malformed ones", () => {
  const { entries, dropped } = parseCatalog(fixture);
  assert.deepEqual(dropped.map((d) => d.reason).sort(),
    ["bad cveID", "bad date", "missing requiredAction"]);
  assert.equal(entries.length, fixture.vulnerabilities.length - 3);
});

test("odd optional values are normalised", () => {
  const { entries } = parseCatalog(fixture);
  const odd = entries.find((e) => e.cveID === "CVE-2099-0005");
  assert.equal(odd.knownRansomwareCampaignUse, "Unknown");
  assert.equal(odd.forensicTriage, "No");
});

test("HTML in fields is kept as plain text, to be rendered with textContent", () => {
  const { entries } = parseCatalog(fixture);
  const html = entries.find((e) => e.cveID === "CVE-2099-0001");
  assert.equal(html.shortDescription, "<img src=x onerror=alert(1)>");
});

test("only https links survive from notes", () => {
  assert.deepEqual(safeLinks("javascript:alert(1) ; https://example.com/advisory"),
    ["https://example.com/advisory"]);
  assert.deepEqual(safeLinks(undefined), []);
});

test("CVE links are built from validated ids only", () => {
  assert.equal(cveLink("CVE-2024-21762"), "https://www.cve.org/CVERecord?id=CVE-2024-21762");
  assert.throws(() => cveLink("CVE-2024-1\"><script>"));
});

test("'Google Chrome' alias matches Chromium products, not other Google products", () => {
  const { entries } = parseCatalog(fixture);
  const chrome = entries.filter((e) => matches(e, "Google Chrome"));
  assert.ok(chrome.length >= 1);
  assert.ok(chrome.every((e) => e.vendorProject === "Google" && e.product.includes("Chrom")));
  assert.ok(entries.filter((e) => matches(e, "Fortinet")).length === 3);
});

test("newest added first", () => {
  const { entries } = parseCatalog(fixture);
  const sorted = [...entries].sort(newestFirst);
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i - 1].dateAdded >= sorted[i].dateAdded);
  }
});
