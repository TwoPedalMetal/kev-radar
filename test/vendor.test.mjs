// D22: the vendored supabase-js browser build is pinned. A silent change to
// the file (or a version bump without updating this test) fails here.
// Source: npm pack @supabase/supabase-js@2.119.2 (released 2026-11-19),
// file package/dist/umd/supabase.js and package/LICENSE, copied unchanged.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import { SUPABASE_JS_VERSION } from "../public/js/config.mjs";

const VERSION = "2.119.2";
const DIR = `public/vendor/supabase-js-${VERSION}`;
const SHA256 = {
  "supabase.js": "8816af04d9915dbba1882d6f84f0b402dc40268063a63d9c66d24f52f371c263",
  LICENSE: "334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936",
};
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

test("vendor folder holds only the pinned supabase-js build and its licence", () => {
  assert.deepEqual(readdirSync("public/vendor").sort(), [`supabase-js-${VERSION}`]);
  assert.deepEqual(readdirSync(DIR).sort(), Object.keys(SHA256).sort());
});

test("pinned files match their recorded sha256", () => {
  for (const [name, hash] of Object.entries(SHA256)) assert.equal(sha(`${DIR}/${name}`), hash, name);
});

test("config.mjs names the same version", () => {
  assert.equal(SUPABASE_JS_VERSION, VERSION);
});

test("the build is self-contained: no imports, eval or source map fetch", () => {
  const src = readFileSync(`${DIR}/supabase.js`, "utf8");
  for (const bad of ["import(", "require(", "importScripts", "new Function", "eval(", "sourceMappingURL"]) {
    assert.ok(!src.includes(bad), bad);
  }
  // Runs in an empty context and defines the `supabase` global.
  const ctx = vm.createContext({});
  vm.runInContext(src, ctx);
  assert.equal(typeof ctx.supabase.createClient, "function");
});

test("every page loads the pinned build by its exact path", () => {
  for (const page of ["public/account/index.html", "public/agents/callback/index.html"]) {
    const html = readFileSync(page, "utf8");
    const srcs = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]*supabase[^"]*)"/gi)].map((m) => m[1]);
    assert.deepEqual(srcs, [`/vendor/supabase-js-${VERSION}/supabase.js`], page);
  }
});
