// Unit tests for the render cap (public/js/paging.mjs, D50). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as p from "../public/js/paging.mjs";

const items = Array.from({ length: 60 }, (_, i) => i);

test("first page shows 25 of N", () => {
  const s = p.createPaging(60, "a");
  assert.equal(s.shown, 25);
  assert.equal(p.showingText(s), "Showing 25 of 60");
  assert.equal(p.moreLabel(s), "Show 25 more");
  assert.equal(p.visibleItems(items, s).length, 25);
  assert.equal(s.firstNewIndex, null);
});

test("never renders more than the cap before 'Show 25 more'", () => {
  assert.equal(p.visibleItems(Array.from({ length: 1826 }), p.createPaging(1826)).length, 25);
});

test("showMore adds 25 and reports the first new index for focus", () => {
  const s2 = p.showMore(p.createPaging(60, "a"));
  assert.equal(s2.shown, 50);
  assert.equal(s2.firstNewIndex, 25);
  assert.equal(p.visibleItems(items, s2)[s2.firstNewIndex], 25);
});

test("the last step says how many are left and then stops", () => {
  const s3 = p.showMore(p.showMore(p.createPaging(60, "a")));
  assert.equal(s3.shown, 60);
  assert.equal(s3.firstNewIndex, 50);
  assert.equal(p.hasMore(s3), false);
  assert.equal(p.moreLabel(s3), null);
  assert.equal(p.showingText(s3), "Showing 60 of 60");
  const again = p.showMore(s3);
  assert.equal(again.shown, 60);
  assert.equal(again.firstNewIndex, null);
  assert.equal(p.moreLabel(p.showMore(p.createPaging(60, "a"))), "Show 10 more");
});

test("a different filter key resets to 25; the same key keeps the position", () => {
  const grown = p.showMore(p.createPaging(60, "a"));
  assert.equal(p.syncPaging(grown, 40, "b").shown, 25);
  const same = p.syncPaging(grown, 55, "a");
  assert.equal(same.shown, 50);
  assert.equal(same.total, 55);
  assert.equal(same.firstNewIndex, null);
  assert.equal(p.syncPaging(grown, 30, "a").shown, 30);
  assert.equal(p.syncPaging(null, 10, "x").shown, 10);
});

test("small and empty lists", () => {
  const few = p.createPaging(3);
  assert.equal(few.shown, 3);
  assert.equal(p.hasMore(few), false);
  assert.equal(p.moreLabel(few), null);
  const none = p.createPaging(0);
  assert.equal(none.shown, 0);
  assert.equal(p.showingText(none), "No matching entries");
  assert.equal(p.createPaging(-5).total, 0);
  assert.equal(p.createPaging("x").total, 0);
});
