// Checks that the site's HTML works with the CSP in netlify.toml.
// The CSP only allows scripts and styles loaded from files on this site,
// so inline <script>/<style> blocks and inline event handlers or style
// attributes would be silently blocked in production. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const pages = readdirSync("public").filter((f) => f.endsWith(".html"));

test("public/ has an index.html", () => {
  assert.ok(pages.includes("index.html"));
});

for (const page of pages) {
  const html = readFileSync(`public/${page}`, "utf8");

  test(`${page}: no inline scripts`, () => {
    // <script> tags must have a src; inline code is blocked by script-src 'self'.
    for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
      assert.match(tag, /\bsrc=/i, `inline script: ${tag}`);
    }
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "inline event handler (onclick= etc.)");
  });

  test(`${page}: no inline styles`, () => {
    assert.doesNotMatch(html, /<style\b/i, "inline <style> block");
    assert.doesNotMatch(html, /\sstyle\s*=/i, "inline style= attribute");
  });
}
