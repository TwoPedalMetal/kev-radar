// Unit tests for the Radar's stat tiles (public/js/stats.mjs). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDay, formatCount, countStats, catalogTiles, resultTiles } from "../public/js/stats.mjs";

const TODAY = "2026-12-14";
const entry = (dateAdded, ransomware = "Unknown") => ({ dateAdded, knownRansomwareCampaignUse: ransomware });
const entries = [
  entry("2026-12-10", "Known"),
  entry("2026-11-14"), // exactly 30 days back: still counted
  entry("2026-11-13"), // 31 days back: not counted
  entry("2021-11-03", "Known"),
];

test("formatDay reads the date part only and never shifts with the time zone", () => {
  assert.equal(formatDay("2026-12-11T20:18:40.5654Z"), "11 Dec 2026");
  assert.equal(formatDay("2026-01-01T00:00:00Z"), "1 Jan 2026");
  assert.equal(formatDay("2026-12-11"), "11 Dec 2026");
});

test("formatDay gives an empty string for anything that isn't a real date", () => {
  for (const bad of ["", "soon", "2026-02-30", "2026-13-01T00:00:00Z", null, undefined, 20261211]) {
    assert.equal(formatDay(bad), "");
  }
});

test("formatCount groups thousands the same way in every locale", () => {
  assert.equal(formatCount(0), "0");
  assert.equal(formatCount(999), "999");
  assert.equal(formatCount(1826), "1,826");
  assert.equal(formatCount(1234567), "1,234,567");
  assert.equal(formatCount("x"), "0");
});

test("countStats counts confirmed ransomware use and the last 30 days", () => {
  assert.deepEqual(countStats(entries, TODAY), { total: 4, ransomware: 2, recent: 2 });
  assert.deepEqual(countStats([], TODAY), { total: 0, ransomware: 0, recent: 0 });
});

test("catalogTiles: four tiles, the date tile only when the feed has a date", () => {
  const tiles = catalogTiles({ entries, dateReleased: "2026-12-11T20:18:40.5654Z" }, TODAY);
  assert.deepEqual(tiles.map((t) => t.value), ["4", "2", "2", "11 Dec 2026"]);
  assert.equal(catalogTiles({ entries, dateReleased: "" }, TODAY).length, 3);
});

test("tile wording: 'confirmed' ransomware use only, and every tile has a label", () => {
  for (const t of [...catalogTiles({ entries, dateReleased: "2026-12-11" }, TODAY), ...resultTiles(entries, TODAY)]) {
    assert.ok(t.label.length > 0 && t.value.length > 0);
    if (/ransomware/i.test(t.label)) assert.match(t.label, /ransomware use confirmed/);
  }
});
