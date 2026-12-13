// Checks the house style from docs/hig-writing.md and the analyst's wording rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const copy = JSON.parse(await readFile(new URL("microcopy.json", import.meta.url), "utf8"));
const entries = Object.entries(copy);

test("no banned or alarming phrases", () => {
  const banned = [/not affected/i, /you are safe/i, /no risk/i, /\bwe\b/i, /\bwe're\b/i, /oops/i, /click/i,
    /\btap\b/i, /overdue/i, /your deadline/i, /hacked/i];
  for (const [k, v] of entries) for (const re of banned) assert.ok(!re.test(v), `${k}: "${v}" matches ${re}`);
});

test("sentence case: only the first word of each sentence capitalised, apart from names", () => {
  const names = new Set(["CISA", "No", "Yes", "Retry"]);
  for (const [k, v] of entries) {
    for (const sentence of v.split(/[.?:] +/)) {
      const words = sentence.replace(/[{}….,?()]/g, " ").split(/\s+/).filter(Boolean).slice(1);
      for (const w of words) assert.ok(!/^[A-Z][a-z]/.test(w) || names.has(w), `${k}: "${w}" in "${v}"`);
    }
  }
});

test("buttons are short; messages are complete sentences", () => {
  for (const k of ["retry", "chooseVendors", "saveList", "startChecklist", "next", "done", "approve"]) {
    assert.ok(copy[k].split(" ").length <= 4, k);
  }
  for (const k of ["loadFailed", "emptyNoVendors", "emptyNoMatches", "approveConfirm"]) assert.match(copy[k], /[.?]$/, k);
});
