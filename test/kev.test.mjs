// Unit tests for the KEV data layer (public/js/kev.mjs). No network: the
// feed is the kev-data-integrator fixture (real CC0 entries plus crafted
// CVE-2099-* edge cases) and fetch is a fake. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as kev from "../public/js/kev.mjs";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const fixture = load("../knowledge/kev-data-integrator/examples/fixtures/kev-sample.json");
const tier2File = load("./fixtures/exposure-example.json");
const { entries } = kev.parseCatalog(fixture);
const TODAY = "2026-12-13";

// ---------------------------------------------------------------- dates

test("isIsoDate accepts real dates only", () => {
  assert.ok(kev.isIsoDate("2024-02-29"));
  assert.ok(!kev.isIsoDate("2026-02-30"));
  assert.ok(!kev.isIsoDate("2026-13-01"));
  assert.ok(!kev.isIsoDate("01/01/2026"));
  assert.ok(!kev.isIsoDate(20260101));
});

test("daysBetween counts whole days across DST and month ends", () => {
  assert.equal(kev.daysBetween("2026-12-13", "2026-12-14"), 1);
  assert.equal(kev.daysBetween("2026-03-01", "2026-02-28"), -1);
  assert.equal(kev.daysBetween("2026-03-07", "2026-03-09"), 2);
});

test("localToday formats the local date", () => {
  assert.equal(kev.localToday(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

// ---------------------------------------------------------------- parsing

test("keeps valid entries and lists the malformed ones", () => {
  const { dropped, catalogVersion } = kev.parseCatalog(fixture);
  assert.equal(catalogVersion, "2026.12.11");
  assert.deepEqual(dropped.map((d) => d.reason).sort(), ["bad cveID", "bad date", "missing requiredAction"]);
  assert.equal(entries.length, fixture.vulnerabilities.length - 3);
});

test("rejects impossible calendar dates and duplicate CVE ids", () => {
  const good = fixture.vulnerabilities[0];
  const { entries: kept, dropped } = kev.parseCatalog({ vulnerabilities: [
    good, { ...good }, { ...good, cveID: "CVE-2099-1111", dueDate: "2026-02-30" }, null, [],
  ] });
  assert.equal(kept.length, 1);
  assert.deepEqual(dropped.map((d) => d.reason), ["duplicate cveID", "bad date", "not an object", "not an object"]);
});

test("throws when the document is not a catalog", () => {
  for (const bad of [null, {}, { vulnerabilities: "x" }, []]) {
    assert.throws(() => kev.parseCatalog(bad), /not a KEV catalog/);
  }
  assert.throws(() => kev.parseCatalog({ vulnerabilities: new Array(kev.MAX_ENTRIES + 1).fill(0) }), /too large/);
});

test("odd optional values are normalised and unknown fields are not copied", () => {
  const odd = entries.find((e) => e.cveID === "CVE-2099-0005");
  assert.equal(odd.knownRansomwareCampaignUse, "Unknown");
  assert.equal(odd.forensicTriage, "No");
  const extra = kev.parseCatalog({ vulnerabilities: [{ ...fixture.vulnerabilities[0], evil: "x", cwes: ["CWE-79", "<b>"] }] });
  assert.equal(extra.entries[0].evil, undefined);
  assert.deepEqual(extra.entries[0].cwes, ["CWE-79"]);
});

test("HTML in fields stays plain text, to be rendered with textContent", () => {
  const html = entries.find((e) => e.cveID === "CVE-2099-0001");
  assert.equal(html.shortDescription, "<img src=x onerror=alert(1)>");
});

// ---------------------------------------------------------------- fetching

const fakeResponse = (body, { status = 200, headers = {} } = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers(headers),
  text: async () => body,
});

test("fetchCatalog parses a text/plain response and sends no credentials", async () => {
  let seen;
  const fetchImpl = async (url, opts) => {
    seen = { url, opts };
    return fakeResponse(JSON.stringify(fixture), { headers: { "content-type": "text/plain; charset=utf-8" } });
  };
  const cat = await kev.fetchCatalog({ fetchImpl });
  assert.equal(seen.url, kev.FEED_URL);
  assert.equal(seen.opts.credentials, "omit");
  assert.equal(cat.entries.length, entries.length);
});

test("fetchCatalog reports each failure with a kind", async () => {
  const cases = [
    [async () => { throw new TypeError("Failed to fetch"); }, "network"],
    [async () => fakeResponse("", { status: 503 }), "http"],
    [async () => fakeResponse("{", {}), "invalid"],
    [async () => fakeResponse("{\"a\":1}", {}), "invalid"],
    [async () => fakeResponse("{}", { headers: { "content-length": String(kev.MAX_FEED_BYTES + 1) } }), "too-large"],
  ];
  for (const [fetchImpl, kind] of cases) {
    await assert.rejects(kev.fetchCatalog({ fetchImpl }), (e) => e.kind === kind);
  }
});

test("fetchCatalog times out with our own deadline", async () => {
  const hang = (url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  });
  await assert.rejects(kev.fetchCatalog({ fetchImpl: hang, timeoutMs: 10 }), (e) => e.kind === "timeout");
});

test("fetchCatalog stops when the caller aborts, without calling it a timeout", async () => {
  const hang = (url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  });
  const ctrl = new AbortController();
  const p = kev.fetchCatalog({ fetchImpl: hang, signal: ctrl.signal, timeoutMs: 5_000 });
  ctrl.abort();
  await assert.rejects(p, (e) => e.kind === "network");
});

// ---------------------------------------------------------------- links

test("CVE and NVD links are built from validated ids only", () => {
  assert.equal(kev.cveLink("CVE-2024-21762"), "https://www.cve.org/CVERecord?id=CVE-2024-21762");
  assert.equal(kev.nvdLink("CVE-2024-21762"), "https://nvd.nist.gov/vuln/detail/CVE-2024-21762");
  assert.throws(() => kev.cveLink("CVE-2024-1\"><script>"));
  assert.throws(() => kev.nvdLink("CVE-2024-1/../x"));
});

test("only clean https links survive from notes", () => {
  assert.deepEqual(
    kev.safeLinks("javascript:alert(1) ; https://example.com/a ; http://x.test ; https://u:p@evil.test/ ; https://example.com/a"),
    ["https://example.com/a"]);
  assert.deepEqual(kev.safeLinks(undefined), []);
});

// ---------------------------------------------------------------- picking

test("vendorIndex lists vendors and present aliases with counts, sorted", () => {
  const idx = kev.vendorIndex(entries);
  const names = idx.map((v) => v.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
  assert.deepEqual(idx.find((v) => v.name === "Fortinet"), { name: "Fortinet", count: 3, alias: false });
  assert.deepEqual(idx.find((v) => v.name === "Google Chrome"), { name: "Google Chrome", count: 2, alias: true });
  assert.equal(kev.vendorIndex([]).length, 0, "no alias without its vendor");
});

test("searchVendors is case-insensitive", () => {
  const idx = kev.vendorIndex(entries);
  assert.deepEqual(kev.searchVendors(idx, "  chrome ").map((v) => v.name), ["Google Chrome"]);
  assert.equal(kev.searchVendors(idx, "").length, idx.length);
});

test("'Google Chrome' alias matches Chromium products only", () => {
  const chrome = kev.selectEntries(entries, ["Google Chrome"]);
  assert.equal(chrome.length, 2);
  assert.ok(chrome.every((e) => e.vendorProject === "Google" && e.product.includes("Chrom")));
});

test("selectEntries unions picks without duplicates; no picks means nothing", () => {
  assert.equal(kev.selectEntries(entries, ["Google", "Google Chrome"]).length, 2);
  assert.equal(kev.selectEntries(entries, ["Fortinet", "Vite"]).length, 4);
  assert.equal(kev.selectEntries(entries, []).length, 0);
  assert.equal(kev.selectEntries(entries, ["__proto__", "constructor"]).length, 0);
});

// ---------------------------------------------------------------- filters and sorts

test("filters: ransomware, forensic triage, added within N days, products", () => {
  assert.equal(kev.filterEntries(entries, { ransomwareOnly: true }, TODAY).length, 3);
  assert.deepEqual(kev.filterEntries(entries, { forensicTriageOnly: true }, TODAY).map((e) => e.cveID).sort(),
    ["CVE-2026-105519", "CVE-2026-140097"]);
  assert.deepEqual(kev.filterEntries(entries, { addedWithinDays: 3 }, TODAY).map((e) => e.cveID).sort(),
    ["CVE-2026-105519", "CVE-2026-140097"]);
  assert.equal(kev.filterEntries(entries, { products: ["FortiOS"] }, TODAY).length, 1);
  assert.equal(kev.filterEntries(entries, {}, TODAY).length, entries.length);
});

test("sorts: newest added first by default, due date as an option", () => {
  const newest = kev.sortEntries(entries);
  for (let i = 1; i < newest.length; i++) assert.ok(newest[i - 1].dateAdded >= newest[i].dateAdded);
  const due = kev.sortEntries(entries, "dueDate");
  assert.equal(due[0].cveID, "CVE-2026-140097");
  assert.deepEqual(kev.sortEntries(entries, "nope"), newest);
  assert.notEqual(kev.sortEntries(entries), entries, "returns a copy");
});

// ---------------------------------------------------------------- wording

test("due dates are worded as CISA federal due dates, never 'overdue'", () => {
  const past = kev.dueDateText({ dueDate: "2025-04-08" }, TODAY);
  const today = kev.dueDateText({ dueDate: TODAY }, TODAY);
  const one = kev.dueDateText({ dueDate: "2026-12-14" }, TODAY);
  const many = kev.dueDateText({ dueDate: "2026-12-27" }, TODAY);
  assert.deepEqual(past, { past: true, text: "Past the CISA federal due date (2025-04-08)" });
  assert.equal(today.text, "CISA federal due date: today (2026-12-13)");
  assert.equal(one.text, "CISA federal due date: 2026-12-14 (in 1 day)");
  assert.equal(many.text, "CISA federal due date: 2026-12-27 (in 14 days)");
  for (const t of [past, today, one, many, { text: kev.MAY_AFFECT_TEXT }]) {
    assert.doesNotMatch(t.text, /overdue|your deadline|not affected/i);
  }
});

test("ransomware 'Unknown' is never shown as 'no'", () => {
  assert.equal(kev.ransomwareText({ knownRansomwareCampaignUse: "Known" }), "Used in ransomware campaigns (CISA confirmed)");
  assert.equal(kev.ransomwareText({ knownRansomwareCampaignUse: "Unknown" }), null);
  assert.equal(kev.forensicTriageText({ forensicTriage: "Yes" }), "CISA requires federal agencies to check for compromise");
  assert.equal(kev.forensicTriageText({ forensicTriage: "No" }), null);
});

test("newSince lists entries added after the last review", () => {
  assert.deepEqual(kev.newSince(entries, "2026-12-10").map((e) => e.cveID), ["CVE-2026-140097"]);
  assert.deepEqual(kev.newSince(entries, "not a date"), []);
});

// ---------------------------------------------------------------- exposure checklist

test("Tier 1: one question per product, Chromium products folded into the alias question", () => {
  const qs = kev.tier1Questions(entries, ["Fortinet", "Google"]);
  const byId = Object.fromEntries(qs.map((q) => [q.id, q]));
  assert.deepEqual(Object.keys(byId).sort(), [
    "t1-fortinet--fortios", "t1-fortinet--fortios-and-fortiproxy", "t1-google-chrome",
  ]);
  assert.deepEqual(byId["t1-fortinet--fortios-and-fortiproxy"].setsAsideWhenNo.sort(), ["CVE-2024-55591", "CVE-2025-24472"]);
  assert.equal(byId["t1-google-chrome"].setsAsideWhenNo.length, 2);
  assert.equal(byId["t1-fortinet--fortios"].text, "Do you use Fortinet FortiOS?");
});

test("Tier 2: valid questions kept, every bad one dropped with a reason", () => {
  const t2 = kev.parseTier2(tier2File);
  assert.equal(t2.vendor, "Fortinet");
  assert.equal(t2.reviewed, "2026-12-13");
  assert.deepEqual(t2.questions.map((q) => q.id), ["fortinet-fortios-sslvpn"]);
  assert.deepEqual(t2.errors, [
    "fortinet-fortios-sslvpn: duplicate id",
    "Bad ID!: bad id",
    "no-https-source: needs at least one https source",
    "bad-cve: bad setsAsideWhenNo",
    "t1-fortinet--fortios: bad id",
  ]);
  assert.deepEqual(kev.parseTier2({}).errors, ["not an exposure file"]);
});

test("only 'no' sets entries aside; the reason is kept and nothing disappears", () => {
  const fortinet = kev.selectEntries(entries, ["Fortinet"]);
  const qs = [...kev.tier1Questions(entries, ["Fortinet"]), ...kev.parseTier2(tier2File).questions];
  const none = kev.applyAnswers(fortinet, qs, {});
  assert.equal(none.review.length, 3);

  for (const keep of ["yes", "unsure", "NO", "maybe"]) {
    assert.equal(kev.applyAnswers(fortinet, qs, { "fortinet-fortios-sslvpn": keep }).setAside.length, 0, keep);
  }

  const r = kev.applyAnswers(fortinet, qs, { "fortinet-fortios-sslvpn": "no", "t1-fortinet--fortios": "no" });
  assert.equal(r.review.length + r.setAside.length, fortinet.length);
  assert.equal(r.setAside.length, 1);
  assert.equal(r.setAside[0].entry.cveID, "CVE-2024-21762");
  assert.equal(r.setAside[0].because.length, 2, "both questions are shown as reasons");
});

test("saved answers are cleaned to known ids and answer codes", () => {
  const qs = kev.tier1Questions(entries, ["Fortinet"]);
  const raw = { "t1-fortinet--fortios": "no", "t1-fortinet--fortios-and-fortiproxy": "<b>", unknown: "yes", __proto__: { x: 1 } };
  assert.deepEqual(kev.sanitiseAnswers(raw, qs), { "t1-fortinet--fortios": "no" });
  assert.deepEqual(kev.sanitiseAnswers("nope", qs), {});
  assert.deepEqual(kev.sanitiseAnswers([], qs), {});
});
