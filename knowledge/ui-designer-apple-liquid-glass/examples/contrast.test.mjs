import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseColor as c, over, ratio, tokens } from "./contrast.mjs";

const t = tokens(await readFile(new URL("tokens.css", import.meta.url), "utf8"));

test("formula matches known values", () => {
  assert.equal(ratio(c("#000000"), c("#ffffff")).toFixed(0), "21");
  assert.equal(ratio(c("#777777"), c("#ffffff")).toFixed(2), "4.48"); // the classic just-fails grey
});

test("text tokens meet 4.5:1 on their backgrounds", () => {
  for (const [fg, bg] of [["color-text", "color-surface"], ["color-text", "color-bg"], ["color-text-muted", "color-surface"],
    ["color-text-muted", "color-bg"], ["color-link", "color-surface"], ["color-ransom-text", "color-ransom-bg"]]) {
    assert.ok(ratio(c(t[fg]), c(t[bg])) >= 4.5, `${fg} on ${bg}: ${ratio(c(t[fg]), c(t[bg])).toFixed(2)}`);
  }
});

test("component edges and focus meet 3:1", () => {
  assert.ok(ratio(c(t["color-border"]), c(t["color-surface"])) >= 3);
  assert.ok(ratio(c(t["color-focus"]), c(t["color-bg"])) >= 3);
});

test("text on glass stays legible over the darkest content underneath", () => {
  const glass = c(t["glass-bg"]);
  for (const under of ["#000000", "#8a1c1c", "#0a58ca", "#ffffff"]) {
    const bg = over(glass, c(under));
    assert.ok(ratio(c(t["color-text"]), bg) >= 4.5, `text on glass over ${under}: ${ratio(c(t["color-text"]), bg).toFixed(2)}`);
  }
});
