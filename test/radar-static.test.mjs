// Static checks for the Radar's lazy sign-in loader (Snake condition): the
// only script it injects must be the pinned supabase-js path built from
// config.mjs SUPABASE_JS_VERSION.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync("public/js/radar-account.mjs", "utf8");

test("loadScript is only called with the pinned vendor path", () => {
  const calls = [...src.matchAll(/loadScript\(([^)]*\)?)\)/g)].map((m) => m[1]).filter((a) => !/^src$/.test(a.trim()));
  assert.ok(calls.length >= 1);
  for (const c of calls) {
    assert.match(c, /^`\/vendor\/supabase-js-\$\{cfg\.SUPABASE_JS_VERSION\}\/supabase\.js`$/);
  }
});

test("stored-session check uses the exact key for the configured project", () => {
  assert.match(src, /sb-\$\{new URL\(cfg\.SUPABASE_URL\)\.hostname\.split\("\."\)\[0\]\}-auth-token/);
});
