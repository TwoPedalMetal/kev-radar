// Wording and fallbacks for saved filters (ux-spec 6.3). Pure functions, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeFilters, savedWithSummary, restoreSummary, restoreStatus } from "../public/js/saved-filters.mjs";
import { DEFAULT_FILTERS } from "../public/js/saved-lists.mjs";

test("summary: defaults say no filters", () => {
  assert.equal(savedWithSummary(DEFAULT_FILTERS), "Saved with: no filters, sorted by newest added.");
});

test("summary: every part, in spec order", () => {
  assert.equal(
    savedWithSummary({ sort: "newest", addedDays: 30, ransomwareOnly: true }),
    "Saved with: ransomware use confirmed only, added in the last 30 days, sorted by newest added.");
  assert.equal(
    savedWithSummary({ sort: "dueDate", addedDays: 90, ransomwareOnly: false }),
    "Saved with: added in the last 90 days, sorted by CISA federal due date, latest first.");
  assert.equal(
    savedWithSummary({ sort: "dueDate", addedDays: 0, ransomwareOnly: false }),
    "Saved with: no filters, sorted by CISA federal due date, latest first.");
});

test("missing, null or invalid filters become the defaults, silently", () => {
  for (const bad of [undefined, null, "x", [], { sort: "oldest" }, { addedDays: 7 }, { ransomwareOnly: "yes" }, { extra: 1 }]) {
    assert.deepEqual(safeFilters(bad), DEFAULT_FILTERS);
    assert.equal(savedWithSummary(bad), "Saved with: no filters, sorted by newest added.");
  }
});

test("restore status: capitalised, singular and plural", () => {
  assert.equal(restoreSummary({ sort: "newest", addedDays: 30, ransomwareOnly: true }),
    "Ransomware use confirmed only, added in the last 30 days, sorted by newest added.");
  assert.equal(restoreStatus(3, { sort: "newest", addedDays: 30, ransomwareOnly: true }),
    "Saved list loaded: 3 vendors. Ransomware use confirmed only, added in the last 30 days, sorted by newest added.");
  assert.equal(restoreStatus(1, undefined), "Saved list loaded: 1 vendor. Sorted by newest added.");
});
