// docs/09 § 5 rules 1 and 4, checked across every script under public/
// (except the vendored library): every auth call that redirects names the
// callback, and every browser client sets PKCE and doesn't read the URL.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = `${dir}/${n}`;
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const scripts = walk("public")
  .filter((f) => /\.(m?js|html)$/.test(f) && !f.startsWith("public/vendor/"))
  .map((f) => [f, readFileSync(f, "utf8")]);

// The text of a call's argument list (balanced parentheses).
function callArgs(src, start) {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")" && --depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

test("every signUp / signInWithOAuth / resetPasswordForEmail names the callback", () => {
  const needs = { signUp: /emailRedirectTo\s*[,}:]/, signInWithOAuth: /redirectTo\s*[,}:]/, resetPasswordForEmail: /redirectTo\s*[,}:]/ };
  let seen = 0;
  for (const [file, src] of scripts) {
    for (const m of src.matchAll(/\.auth\.(signUp|signInWithOAuth|resetPasswordForEmail)\s*\(/g)) {
      const args = callArgs(src, m.index + m[0].length - 1);
      assert.match(args, needs[m[1]], `${file}: ${m[1]} without a redirect`);
      seen++;
    }
  }
  assert.ok(seen >= 3, "expected the three redirecting calls in public/js/auth.mjs");
});

test("every browser createClient sets flowType 'pkce' and detectSessionInUrl false", () => {
  let seen = 0;
  for (const [file, src] of scripts) {
    for (const m of src.matchAll(/\bcreateClient\s*\(/g)) {
      seen++;
      assert.ok(/AUTH_OPTIONS/.test(callArgs(src, m.index + m[0].length - 1)), `${file}: createClient without the shared auth options`);
    }
    for (const m of src.matchAll(/detectSessionInUrl\s*:\s*(\w+)/g)) assert.equal(m[1], "false", `${file}: detectSessionInUrl must be false`);
    for (const m of src.matchAll(/flowType\s*:\s*["'](\w+)["']/g)) assert.equal(m[1], "pkce", `${file}: flowType must be pkce`);
  }
  assert.ok(seen >= 2);
});

test("no file outside the vendor folder uses a secret key or innerHTML for auth text", () => {
  for (const [file, src] of scripts) {
    assert.doesNotMatch(src, /sb_secret_[A-Za-z0-9]/, file);
    if (/auth|account|callback/.test(file)) assert.doesNotMatch(src, /\.innerHTML\s*=|insertAdjacentHTML/, file);
  }
});
