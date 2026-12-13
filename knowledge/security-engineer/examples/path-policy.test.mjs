import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPath } from "./path-policy.mjs";

test("allowed paths", () => {
  for (const p of ["public/index.html", "public/data/exposure/fortinet.json", "docs/README.md",
    "test/x.test.mjs", "README.md", "public/js/kev.mjs", "public/app.js"]) {
    assert.equal(checkPath(p), null, p);
  }
});

test("denied paths, even when they sit under an allowed folder name", () => {
  for (const p of ["netlify/functions/chat.mjs", "netlify.toml", ".github/workflows/ci.yml",
    "package.json", "package-lock.json", ".npmrc", "CLAUDE.md", ".claude/agents/x.md",
    "knowledge/x/docs/a.md", "public/_headers", "public/_redirects", "public/.git/config"]) {
    assert.equal(checkPath(p), "denied path", p);
  }
});

test("deny-list is case-insensitive", () => {
  for (const p of ["Netlify.toml", "NETLIFY/functions/x.mjs", ".GitHub/workflows/x.yml",
    "Package.json", "claude.md", "public/_HEADERS", "public/sub/_Redirects"]) {
    assert.notEqual(checkPath(p), null, p);
  }
});

test("D23: the console's own code, vendored library and config are refused", () => {
  for (const p of [
    "public/js/agents/console.mjs", "public/js/agents/sub/deep.mjs", "public/vendor/supabase.js",
    "public/js/config.mjs",
    // case variants (would collide on a case-insensitive checkout)
    "public/JS/agents/x.mjs", "public/js/Agents/x.mjs", "public/Vendor/x.js", "public/js/CONFIG.mjs",
    // exact directory names: a blob or `sha: null` here replaces or deletes the subtree
    "public/js/agents", "public/vendor",
    // ancestors of protected paths: same subtree-replacement risk
    "public/js", "public/JS",
  ]) {
    assert.equal(checkPath(p), "denied path", p);
  }
});

test("D23 exclusions can't be reached by traversal, dot segments or encoding", () => {
  for (const p of [
    "PUBLIC/JS/AGENTS/x.mjs", // not in the case-sensitive allow-list either
    "public/js/agents/../agents/x.mjs", "public/./vendor/x.js", "public/js/./config.mjs",
    "public/x/../js/config.mjs", "public//vendor/x.js", "public/vendor/",
    "public/js%2Fagents%2Fx.mjs", "public/js/agents%2Fx.mjs", "public%2Fvendor/x.js",
    "public/js/config.mjs.", "public/js/config.mjs ", "public/js/config.mjs::$DATA",
    "public/js/CONFIG~1.MJS", "public/js/agents\\x.mjs", "public/js/config.mjs\0",
    "public/js/аgents/x.mjs", // Cyrillic "a"
  ]) {
    assert.notEqual(checkPath(p), null, p);
  }
});

test("look-alike names outside the exclusions stay allowed (D23 excludes exact paths)", () => {
  // Distinct files nothing imports; refusing them would go beyond D23.
  for (const p of ["public/js/config.mjs.bak", "public/js/configX.mjs", "public/js/agentsX/x.mjs",
    "public/js/agents-old.mjs", "public/vendors/x.js", "public/vendor.js"]) {
    assert.equal(checkPath(p), null, p);
  }
});

test("traversal and odd paths are refused", () => {
  for (const p of ["public/../netlify.toml", "/public/index.html", "public//x", "public/./x",
    "public\\x", "public/x y.html", "public/x.html.", "", "a".repeat(201), null, "public"]) {
    assert.notEqual(checkPath(p), null, String(p));
  }
});

test("anything not allow-listed is refused", () => {
  assert.equal(checkPath("scripts/build.sh"), "not in allow-list");
  assert.equal(checkPath("Public/index.html"), "not in allow-list");
});
