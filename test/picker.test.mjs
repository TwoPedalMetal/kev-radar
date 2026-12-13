// Unit tests for the vendor picker logic (public/js/picker.mjs). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as kev from "../public/js/kev.mjs";
import * as picker from "../public/js/picker.mjs";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const sample = load("../knowledge/kev-data-integrator/examples/fixtures/kev-sample.json");
const extra = load("./fixtures/kev-extra.json");
const { entries } = kev.parseCatalog({ ...sample, vulnerabilities: [...sample.vulnerabilities, ...extra.vulnerabilities] });
const index = kev.vendorIndex(entries);

// A synthetic index with many vendors, for the 30-match cap.
const many = Array.from({ length: 45 }, (_, i) => ({ name: `Acme ${String(i).padStart(2, "0")}`, count: i + 1, alias: false }));

test("empty query shows no list (search-first)", () => {
  for (const q of ["", "   ", null, undefined]) {
    assert.deepEqual(picker.matchVendors(index, q), { matches: [], more: 0, total: 0, query: "" });
  }
});

test("matches are capped at 30 with a count of the rest", () => {
  const r = picker.matchVendors(many, "acme");
  assert.equal(r.matches.length, picker.MAX_MATCHES);
  assert.equal(r.more, 15);
  assert.equal(r.total, 45);
  const narrow = picker.matchVendors(many, "acme 4");
  assert.equal(narrow.more, 0);
  assert.equal(narrow.matches.length, 5);
});

test("prefix matches rank before other substring matches; case-insensitive", () => {
  const idx = [{ name: "Xmicro", count: 1 }, { name: "Microsoft", count: 2 }, { name: "Amicroe", count: 1 }];
  const r = picker.matchVendors(idx, "MICRO");
  assert.deepEqual(r.matches.map((m) => m.name), ["Microsoft", "Xmicro", "Amicroe"]);
});

test("picked vendors are flagged, not hidden", () => {
  const r = picker.matchVendors(index, "google", ["Google"]);
  assert.ok(r.matches.find((m) => m.name === "Google")?.picked);
});

test("alias options are searchable by their own name", () => {
  const r = picker.matchVendors(index, "chrome");
  assert.ok(r.matches.some((m) => m.name === "Google Chrome" && m.alias));
});

test("mostCommonVendors orders by entry count then name", () => {
  const top = picker.mostCommonVendors(index, 3);
  assert.ok(top.length <= 3);
  for (let i = 1; i < top.length; i++) assert.ok(top[i - 1].count >= top[i].count);
  const tie = picker.mostCommonVendors([{ name: "B", count: 2 }, { name: "A", count: 2 }, { name: "C", count: 9 }], 10);
  assert.deepEqual(tie.map((v) => v.name), ["C", "A", "B"]);
  assert.ok(picker.mostCommonVendors(index, 100, { includeAliases: false }).every((v) => !v.alias));
  assert.deepEqual(picker.mostCommonVendors(index, 0), []);
});

test("newestEntries returns the newest first, at most n", () => {
  const r = picker.newestEntries(entries, 10);
  assert.ok(r.length <= 10);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].dateAdded >= r[i].dateAdded);
  assert.equal(picker.newestEntries(entries, 2).length, 2);
});

test("addPick adds, dedupes, trims and never mutates", () => {
  const start = ["Google"];
  const a = picker.addPick(start, " Fortinet ");
  assert.deepEqual(a, ["Google", "Fortinet"]);
  assert.deepEqual(start, ["Google"]);
  assert.deepEqual(picker.addPick(a, "Fortinet"), a);
  assert.deepEqual(picker.addPick(a, ""), a);
  assert.deepEqual(picker.addPick(a, 5), a);
  assert.deepEqual(picker.addPick(a, "x".repeat(121)), a);
  assert.deepEqual(picker.addPick(undefined, "A"), ["A"]);
});

test("addPick with an index only accepts real options (aliases included)", () => {
  assert.deepEqual(picker.addPick([], "Google Chrome", index), ["Google Chrome"]);
  assert.deepEqual(picker.addPick([], "Not A Vendor", index), []);
});

test("addPick stops at the 200 pick cap", () => {
  const full = Array.from({ length: picker.MAX_PICKS }, (_, i) => `V${i}`);
  assert.equal(picker.addPick(full, "One more").length, picker.MAX_PICKS);
});

test("removePick removes one name and ignores unknown ones", () => {
  assert.deepEqual(picker.removePick(["A", "B"], "A"), ["B"]);
  assert.deepEqual(picker.removePick(["A"], "Z"), ["A"]);
  assert.deepEqual(picker.removePick(null, "Z"), []);
});

test("serialisePicks is stable: same set, same output, whatever the order", () => {
  const a = picker.serialisePicks(["microsoft", "Apple", " Apple ", "Cisco", "", null, 7]);
  const b = picker.serialisePicks(["Cisco", "microsoft", "Apple"]);
  assert.deepEqual(a, ["Apple", "Cisco", "microsoft"]);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.deepEqual(picker.serialisePicks("nope"), []);
});

test("parsePicks cleans stored picks and drops vendors gone from the feed", () => {
  const r = picker.parsePicks(["Google", "Gone Inc", "Google"], index);
  assert.deepEqual(r, { picks: ["Google"], dropped: 1 });
  assert.deepEqual(picker.parsePicks(["B", "A"]), { picks: ["A", "B"], dropped: 0 });
});

test("samePicks ignores order and duplicates", () => {
  assert.ok(picker.samePicks(["A", "B"], ["B", "A", "A"]));
  assert.ok(!picker.samePicks(["A"], ["A", "B"]));
});
