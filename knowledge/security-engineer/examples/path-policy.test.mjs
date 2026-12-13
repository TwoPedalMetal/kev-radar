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

test("D29: the Agents page, vendored library and config are refused", () => {
  for (const p of [
    "public/agents/index.html", "public/agents/console.mjs", "public/agents/sub/deep.mjs",
    "public/vendor/supabase.js", "public/js/config.mjs",
    // could shadow /agents/ (Netlify serving order [UNVERIFIED])
    "public/agents.html", "public/Agents.html", "PUBLIC/AGENTS.HTML",
    // case variants (would collide on a case-insensitive checkout)
    "public/Agents/x.mjs", "public/AGENTS/index.html", "public/Vendor/x.js", "public/js/CONFIG.mjs",
    // exact directory names: a blob or `sha: null` here replaces or deletes the subtree
    "public/agents", "public/Agents", "public/vendor",
    // ancestors of protected paths: same subtree-replacement risk. "public"
    // is now a direct parent of public/agents and public/vendor.
    "public", "PUBLIC", "Public", "public/js", "public/JS",
  ]) {
    assert.equal(checkPath(p), "denied path", p);
  }
});

test("D29 exclusions can't be reached by traversal, dot segments or encoding", () => {
  for (const p of [
    "PUBLIC/Agents/x.mjs", "PUBLIC/AGENTS/index.html",
    "public/agents/../agents/x", "public/agents/../agents/x.mjs", "public/x/../agents/index.html",
    "public/./agents/x.mjs", "public/./vendor/x.js", "public/js/./config.mjs",
    "public/x/../js/config.mjs", "public//agents/x.mjs", "public//vendor/x.js",
    "public/agents/", "public/vendor/", "public/",
    "public%2Fagents%2Fx.mjs", "public/agents%2Fx.mjs", "public%2Fvendor/x.js",
    "public/agents./index.html", "public/agents /index.html", "public/agents::$DATA/x",
    "public/AGENTS~1/x.mjs", "public\\agents\\x.mjs", "public/agents/x.mjs\0",
    "public/js/config.mjs.", "public/js/config.mjs ", "public/js/config.mjs::$DATA",
    "public/js/CONFIG~1.MJS", "public/js/config.mjs\0",
    "public/agents.html.", "public/./agents.html", "public/x/../agents.html", "public/AGENTS~1.HTM",
    "public/аgents/x.mjs", // Cyrillic "a"
  ]) {
    assert.notEqual(checkPath(p), null, p);
  }
});

test("files beside the protected set stay allowed (parent folder refused, not its files)", () => {
  for (const p of ["public/index.html", "public/how-it-works.html", "public/js/kev.mjs",
    "public/css/site.css", "public/data/exposure/fortinet.json"]) {
    assert.equal(checkPath(p), null, p);
  }
});

test("look-alike names outside the exclusions stay allowed (D29 excludes exact paths)", () => {
  // Distinct files the Agents page never loads (D29: it imports nothing else
  // from public/js/**, so the old public/js/agents/** is ordinary site code).
  for (const p of ["public/agentsX/x.mjs", "public/agents-old/x.mjs", "public/agentsX",
    "public/js/agents/x.mjs", "public/js/agents", "public/js/config.mjs.bak",
    "public/js/configX.mjs", "public/vendors/x.js", "public/vendor.js",
    "public/agents.html.bak", "public/agents.htm", "public/js/agents.html"]) {
    assert.equal(checkPath(p), null, p);
  }
});

test("traversal and odd paths are refused", () => {
  for (const p of ["public/../netlify.toml", "/public/index.html", "public//x", "public/./x",
    "public\\x", "public/x y.html", "public/x.html.", "", "a".repeat(201), null]) {
    assert.notEqual(checkPath(p), null, String(p));
  }
});

test("anything not allow-listed is refused", () => {
  assert.equal(checkPath("scripts/build.sh"), "not in allow-list");
  assert.equal(checkPath("Public/index.html"), "not in allow-list");
});
