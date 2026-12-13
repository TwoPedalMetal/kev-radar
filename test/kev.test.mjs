// Unit tests for the KEV data layer (public/js/kev.mjs). No network: the
// feed is the kev-data-integrator fixture (real CC0 entries plus crafted
// CVE-2099-* edge cases) and fetch is a fake. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as kev from "../public/js/kev.mjs";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
// The shared sample (real CC0 entries plus crafted edge cases) plus our own
// synthetic extras (test/fixtures/kev-extra.json: Chromium with ransomware
// Known, Dawn, Edge, labelled notes). The sample file itself stays untouched
// because the kev-data-integrator example tests count its entries.
const sample = load("../knowledge/kev-data-integrator/examples/fixtures/kev-sample.json");
const extra = load("./fixtures/kev-extra.json");
const fixture = { ...sample, vulnerabilities: [...sample.vulnerabilities, ...extra.vulnerabilities] };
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

const BOD = "https://www.cisa.gov/news-events/directives/bod-26-04-prioritizing-security-updates-based-risk";
const FT = "https://www.cisa.gov/news-events/directives/bod-26-04-implementation-guidance-prioritizing-security-updates-based-risk";

test("labelled notes keep their label; bare links get none", () => {
  const e = entries.find((x) => x.cveID === "CVE-2099-0104");
  assert.deepEqual(kev.safeNoteLinks(e.notes), [
    { url: "https://example.com/vendor-advisory", host: "example.com", label: null },
    { url: BOD, host: "www.cisa.gov", label: "BOD 26-04" },
    { url: FT, host: "www.cisa.gov", label: "Forensics Triage Requirements" },
    { url: "https://nvd.nist.gov/vuln/detail/CVE-2099-0104", host: "nvd.nist.gov", label: null },
  ]);
  assert.deepEqual(kev.safeLinks(e.notes), kev.safeNoteLinks(e.notes).map((l) => l.url), "safeLinks stays URL-only");
  // Real entry: a prose part ending in ':' before a ';' is not a link and is skipped.
  const vite = entries.find((x) => x.cveID === "CVE-2026-140097");
  assert.deepEqual(kev.safeNoteLinks(vite.notes).map((l) => l.label), [null, "BOD 26-04", "Forensics Triage Requirements", null]);
});

test("labelled parts are still https-only, credential-free and URL()-validated", () => {
  const bad = [
    "BOD: javascript:alert(1)", "BOD: http://example.com/a", "BOD: data:text/html,<b>x</b>",
    "BOD: https://u:p@evil.test/", "BOD: https://user@evil.test/", "BOD: https://", "BOD: https://exa mple.com/",
  ];
  assert.deepEqual(kev.safeNoteLinks(bad.join(" ; ")), []);
  assert.deepEqual(kev.safeNoteLinks("Label only ; : https://example.com/nolabel"), []);
  // Duplicate URL: first kept, a later label fills a missing one.
  assert.deepEqual(kev.safeNoteLinks("https://a.test/x ; Advisory: https://a.test/x ; Other: https://a.test/x"),
    [{ url: "https://a.test/x", host: "a.test", label: "Advisory" }]);
});

test("labels are cleaned: control characters, length, URL look-alikes", () => {
  const one = (n) => kev.safeNoteLinks(n)[0];
  assert.equal(one("Fo\u0000o\u202E bar\u200B: https://a.test/").label, "Fo o bar");
  assert.equal(one("<img src=x onerror=alert(1)>: https://a.test/").label, "<img src=x onerror=alert(1)>", "kept as text for textContent");
  const long = one(`${"x".repeat(500)}: https://a.test/`).label;
  assert.ok(Array.from(long).length <= 80 && long.endsWith("\u2026"));
  assert.deepEqual(one("https://evil.test/a: https://a.test/b"),
    { url: "https://evil.test/a:%20https://a.test/b", host: "evil.test", label: null }, "starts with https://: one bare URL, no label split");
  assert.equal(one("see https://evil.test/ now: https://a.test/").label, null, "label containing a URL is dropped");
  assert.equal(one("javascript:alert(1): https://a.test/").label, null, "scheme-like label is dropped");
  assert.equal(one("a.test: https://a.test/").label, null, "domain-like label is dropped");
  assert.equal(one("www.microsoft.com: https://evil.test/").label, null);
  assert.equal(one("BOD 26-04: https://www.cisa.gov/x").label, "BOD 26-04");
  assert.equal(one("Forensics Triage Requirements: https://www.cisa.gov/x").label, "Forensics Triage Requirements");
});

test("hosts: punycode shown, URL parser quirks normalised, IP literals and single labels rejected", () => {
  const one = (n) => kev.safeNoteLinks(n)[0];
  const apple = "\u0430\u0440\u0440\u04CF\u0435.com";
  assert.equal(one(`Microsoft: https://${apple}/`).host, "xn--80ak6aa92e.com");
  assert.equal(one("https:\\x.test\\a").url, "https://x.test/a");
  assert.equal(one("https:/x.test/a").url, "https://x.test/a");
  for (const bad of ["https://localhost/", "https://127.0.0.1/", "https://[::1]/", "https://10.0.0.5/x",
    "https://2130706433/", "Label: https://localhost:8443/", "https://intranet/"]) {
    assert.deepEqual(kev.safeNoteLinks(bad), [], bad);
    assert.deepEqual(kev.safeLinks(bad), [], bad);
  }
});

test("notes parsing is bounded", () => {
  const big = Array.from({ length: 200_000 }, (_, i) => `L${i}: https://h${i}.test/p`).join(" ; ");
  const t0 = performance.now();
  const links = kev.safeNoteLinks(big);
  assert.ok(performance.now() - t0 < 200, "fast");
  assert.equal(links.length, 20);
  assert.equal(kev.safeLinks(big).length, 20);
  // The 64-part cap and the 8 KiB cap apply even when no link is valid.
  assert.deepEqual(kev.safeNoteLinks(`${"x ; ".repeat(100_000)}https://a.test/`), []);
  assert.deepEqual(kev.safeNoteLinks(`${" ".repeat(9000)}https://a.test/`), []);
});

// ---------------------------------------------------------------- picking

test("vendorIndex lists vendors and present aliases with counts, sorted", () => {
  const idx = kev.vendorIndex(entries);
  const names = idx.map((v) => v.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
  assert.deepEqual(idx.find((v) => v.name === "Fortinet"), { name: "Fortinet", count: 3, alias: false });
  assert.deepEqual(idx.find((v) => v.name === "Google Chrome"), { name: "Google Chrome", count: 4, alias: true });
  assert.equal(kev.vendorIndex([]).length, 0, "no alias without its vendor");
});

test("searchVendors is case-insensitive", () => {
  const idx = kev.vendorIndex(entries);
  assert.deepEqual(kev.searchVendors(idx, "  chrome ").map((v) => v.name), ["Google Chrome"]);
  assert.equal(kev.searchVendors(idx, "").length, idx.length);
});

test("'Google Chrome' alias matches Google's Chrom* products plus Dawn and Skia, not Edge", () => {
  const chrome = kev.selectEntries(entries, ["Google Chrome"]);
  assert.deepEqual(chrome.map((e) => e.cveID).sort(),
    ["CVE-2026-125350", "CVE-2026-87491", "CVE-2099-0101", "CVE-2099-0102"]);
  assert.ok(chrome.every((e) => e.vendorProject === "Google"));
  const edge = entries.find((e) => e.cveID === "CVE-2099-0103");
  assert.ok(edge.product.includes("Chrom"), "Edge's name contains Chrom but the vendor is Microsoft");
  assert.ok(!kev.matchesPick(edge, "Google Chrome"));
  assert.ok(kev.matchesPick(edge, "Microsoft"));
  const liveEdge = entries.find((e) => e.cveID === "CVE-2099-0105");
  assert.equal(liveEdge.product, "Edge and Internet Explorer");
  assert.ok(!kev.matchesPick(liveEdge, "Google Chrome"));
});

// The product names seen in the live feed (catalog 2026.12.11, vendor Google,
// 25 products). Any change to the alias shows up here on purpose.
const LIVE_MATCHED = ["Chrome", "Chrome Blink", "Chrome FreeType", "Chrome Media", "Chrome WebAudio",
  "Chrome for Android UI", "Chromium", "Chromium Animation", "Chromium Blink", "Chromium GPU",
  "Chromium Indexed DB API", "Chromium Intents", "Chromium Mojo", "Chromium Network Service",
  "Chromium PopupBlocker", "Chromium Portals", "Chromium Skia", "Chromium V8", "Chromium WebGL",
  "Chromium WebP", "Chromium WebRTC", "Chromium libvpx"];

test("Chrome alias over the exact live product list", () => {
  assert.equal(LIVE_MATCHED.length, 22);
  const asEntry = (vendorProject, product) => ({ vendorProject, product });
  for (const p of [...LIVE_MATCHED, "Dawn", "Skia"]) {
    assert.ok(kev.matchesPick(asEntry("Google", p), "Google Chrome"), `Google ${p} should match`);
  }
  for (const p of ["Brotli", "Pixel"]) {
    assert.ok(!kev.matchesPick(asEntry("Google", p), "Google Chrome"), `Google ${p} should not match`);
  }
  for (const [v, p] of [["Microsoft", "Edge (Chromium-based)"], ["Microsoft", "Chromium"], ["Brave", "Chrome"],
    ["Opera", "Chromium V8"], ["Example", "Dawn"], ["Example", "Skia"], ["Google LLC", "Chromium"]]) {
    assert.ok(!kev.matchesPick(asEntry(v, p), "Google Chrome"), `${v} ${p} should not match`);
  }
  // Exact names only: near-misses of the exact list don't match.
  for (const p of ["dawn", "Skia Graphics", "Dawn Native"]) {
    assert.ok(!kev.matchesPick(asEntry("Google", p), "Google Chrome"), p);
  }
});

test("selectEntries unions picks without duplicates; no picks means nothing", () => {
  assert.equal(kev.selectEntries(entries, ["Google", "Google Chrome"]).length, 4);
  assert.equal(kev.selectEntries(entries, ["Fortinet", "Vite"]).length, 4);
  assert.equal(kev.selectEntries(entries, []).length, 0);
  assert.equal(kev.selectEntries(entries, ["__proto__", "constructor"]).length, 0);
});

// ---------------------------------------------------------------- filters and sorts

test("filters: ransomware, forensic triage, added within N days, products", () => {
  assert.equal(kev.filterEntries(entries, { ransomwareOnly: true }, TODAY).length, 4);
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

test("due dates are worded as CISA federal due dates, never 'overdue', with no countdown", () => {
  const past = kev.dueDateText({ dueDate: "2025-04-08" }, TODAY);
  const today = kev.dueDateText({ dueDate: TODAY }, TODAY);
  const one = kev.dueDateText({ dueDate: "2026-12-14" }, TODAY);
  const many = kev.dueDateText({ dueDate: "2026-12-27" }, TODAY);
  assert.deepEqual(past, { past: true, text: "Past the CISA federal due date: 2025-04-08 (for federal agencies)" });
  assert.deepEqual(today, { past: false, text: "CISA federal due date: today, 2026-12-13 (for federal agencies)" });
  assert.deepEqual(one, { past: false, text: "CISA federal due date: 2026-12-14 (for federal agencies)" });
  assert.equal(many.text, "CISA federal due date: 2026-12-27 (for federal agencies)");
  for (const t of [past, today, one, many]) {
    assert.match(t.text, /CISA federal due date/);
    assert.match(t.text, /for federal agencies/);
    assert.doesNotMatch(t.text, /\bin \d+ days?\b/i, "no countdown");
  }
});

test("wording constants carry the required phrases and none of the banned ones", () => {
  assert.match(kev.DUE_DATE_EXPLANATION, /federal due date/);
  assert.match(kev.DUE_DATE_EXPLANATION, /BOD\) 26-04/);
  assert.match(kev.DUE_DATE_EXPLANATION, /federal civilian agencies/);
  assert.match(kev.DUE_DATE_EXPLANATION, /not to private businesses/);
  assert.match(kev.DUE_DATE_EXPLANATION, /isn't a deadline for you/);
  assert.match(kev.DUE_DATE_EXPLANATION, /already being exploited/);
  assert.match(kev.PRIORITISE_TEXT, /every organisation/);
  assert.match(kev.PRIORITISE_TEXT, /a priority/);
  assert.match(kev.PRIORITISE_TEXT, /isn't the only list/);
  assert.match(kev.MAY_AFFECT_TEXT, /affected versions and settings\.$/);
  const all = [kev.DUE_DATE_EXPLANATION, kev.PRIORITISE_TEXT, kev.MAY_AFFECT_TEXT, kev.BOD_22_01_CAVEAT,
    kev.RANSOMWARE_UNKNOWN_TEXT, kev.FORENSIC_TRIAGE_HINT, kev.ransomwareText({ knownRansomwareCampaignUse: "Known" }),
    kev.forensicTriageText({ forensicTriage: "Yes" })];
  for (const t of all) {
    assert.equal(typeof t, "string");
    assert.doesNotMatch(t, /overdue|your deadline|not affected|you('ve| have) been hacked|you are affected/i, t);
  }
});

test("ransomware 'Unknown' is never shown as 'no'", () => {
  assert.equal(kev.ransomwareText({ knownRansomwareCampaignUse: "Known" }), "Used in ransomware campaigns (CISA confirmed)");
  const unknown = kev.ransomwareText({ knownRansomwareCampaignUse: "Unknown" });
  assert.equal(unknown, "CISA has not confirmed ransomware use. That doesn't rule it out.");
  assert.doesNotMatch(unknown, /\bno ransomware|not used in ransomware|ransomware: no/i);
  assert.equal(kev.ransomwareText({}), unknown);
  assert.match(unknown, /doesn't rule it out/);
  const synthetic = entries.find((e) => e.cveID === "CVE-2099-0101");
  assert.equal(synthetic.knownRansomwareCampaignUse, "Known");
  assert.match(kev.ransomwareText(synthetic), /CISA confirmed/);
});

test("forensic triage: federal requirement text, plus a small-business hint only for Yes", () => {
  assert.equal(kev.forensicTriageText({ forensicTriage: "Yes" }), "CISA requires federal agencies to check for signs of compromise");
  assert.equal(kev.forensicTriageText({ forensicTriage: "No" }), null);
  assert.equal(kev.forensicTriageHint({ forensicTriage: "Yes" }), kev.FORENSIC_TRIAGE_HINT);
  assert.equal(kev.forensicTriageHint({ forensicTriage: "No" }), null);
  assert.match(kev.FORENSIC_TRIAGE_HINT, /Updating doesn't remove an attacker/);
  assert.match(kev.FORENSIC_TRIAGE_HINT, /This doesn't mean you've been attacked\./, "negated form only");
});

test("requiredAction keeps CISA's text; the BOD 22-01 caveat shows only when it is cited", () => {
  const old = entries.find((e) => e.cveID === "CVE-2025-24472");
  const current = entries.find((e) => e.cveID === "CVE-2026-125350");
  assert.match(old.requiredAction, /BOD 22-01/);
  assert.equal(kev.requiredActionNote(old), kev.BOD_22_01_CAVEAT);
  assert.equal(kev.requiredActionNote(current), null);
  assert.equal(kev.requiredActionNote({ requiredAction: "See BOD 22-011 x" }), null);
  assert.equal(kev.requiredActionNote({}), null);
  assert.match(kev.BOD_22_01_CAVEAT, /replaced it with BOD 26-04 on 2026-06-10/);
  assert.match(kev.BOD_22_01_CAVEAT, /BOD 26-04/);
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
  assert.equal(byId["t1-google-chrome"].setsAsideWhenNo.length, 4, "Chromium, V8, synthetic Chromium and Dawn");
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
