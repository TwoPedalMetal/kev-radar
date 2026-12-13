import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPath } from "./path-policy.mjs";

test("allowed paths", () => {
  for (const p of ["public/index.html", "public/data/exposure/fortinet.json", "docs/README.md", "test/x.test.mjs", "README.md"]) {
    assert.equal(checkPath(p), null, p);
  }
});

test("denied paths, even when they sit under an allowed folder name", () => {
  for (const p of ["netlify/functions/chat.mjs", "netlify.toml", ".github/workflows/ci.yml",
    "package.json", "package-lock.json", ".npmrc", "CLAUDE.md", ".claude/agents/x.md",
    "knowledge/x/docs/a.md", "public/_headers", "public/_redirects"]) {
    assert.notEqual(checkPath(p), null, p);
  }
});

test("traversal and odd paths are refused", () => {
  for (const p of ["public/../netlify.toml", "/public/index.html", "public//x", "public/./x",
    "public\\x", "", "a".repeat(201), null]) {
    assert.notEqual(checkPath(p), null, String(p));
  }
});

test("anything not allow-listed is refused", () => {
  assert.equal(checkPath("scripts/build.sh"), "not in allow-list");
});
