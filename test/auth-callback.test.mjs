// Callback page /agents/callback/ (docs/09 § 5): URL parsing, no open
// redirect, error kinds, and the D29 rule that it loads only from the
// protected set.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  parseCallbackParams,
  urlErrorKind,
  safeDestination,
  looksLikeSuperAdmin,
  errorKind,
  CALLBACK_AUTH_OPTIONS,
  MESSAGES,
} from "../public/agents/callback/callback-lib.mjs";

const BASE = "https://site.example/agents/callback/";
const UUID = "0b7c7a2e-6f1e-4b8a-9c55-2f0b9d1e4a10";

test("reads a valid PKCE code from the query only", () => {
  assert.deepEqual(parseCallbackParams(`${BASE}?code=${UUID}`), { code: UUID, badCode: false, error: false, errorCode: null });
  assert.equal(parseCallbackParams(`${BASE}#code=${UUID}`).code, null);
});

test("refuses malformed codes", () => {
  for (const bad of ["", "short", "a".repeat(129), "abc<script>def", "abc%20def12", "../../etc"]) {
    const p = parseCallbackParams(`${BASE}?code=${encodeURIComponent(bad)}`);
    assert.equal(p.code, null, bad);
    assert.equal(p.badCode, true, bad);
  }
});

test("detects errors in the query or fragment and keeps only a safe error code", () => {
  const q = parseCallbackParams(`${BASE}?error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed`);
  assert.equal(q.error, true);
  assert.equal(q.errorCode, "signup_disabled");
  const h = parseCallbackParams(`${BASE}#error=access_denied&error_code=otp_expired`);
  assert.equal(h.errorCode, "otp_expired");
  assert.equal(parseCallbackParams(`${BASE}#error_code=<b>x</b>`).errorCode, null);
  assert.equal(parseCallbackParams("not a url").error, false);
});

test("URL errors map to fixed messages", () => {
  assert.equal(urlErrorKind("otp_expired"), "expired");
  assert.equal(urlErrorKind("signup_disabled"), "refused");
  assert.equal(urlErrorKind(null), "refused");
});

test("no open redirect: only /agents/ or /", () => {
  assert.equal(safeDestination(true), "/agents/");
  for (const v of [false, undefined, "true", 1, "https://evil.example", "//evil.example", {}]) {
    assert.equal(safeDestination(v), "/", String(v));
  }
});

test("admin hint needs super_admin and exactly one Google identity (D34)", () => {
  const g = { identities: [{ provider: "google" }] };
  assert.equal(looksLikeSuperAdmin(g, "super_admin"), true);
  assert.equal(looksLikeSuperAdmin(g, "user"), false);
  assert.equal(looksLikeSuperAdmin({ identities: [{ provider: "google" }, { provider: "email" }] }, "super_admin"), false);
  assert.equal(looksLikeSuperAdmin({ identities: [{ provider: "email" }] }, "super_admin"), false);
  assert.equal(looksLikeSuperAdmin({}, "super_admin"), false);
  assert.equal(looksLikeSuperAdmin(null, "super_admin"), false);
});

test("exchange and password-update errors map by status first", () => {
  assert.equal(errorKind({ name: "AuthPKCECodeVerifierMissingError", status: 400, code: "pkce_code_verifier_not_found" }, "exchange"), "exchange_failed");
  assert.equal(errorKind({ status: 404, code: "flow_state_not_found" }, "exchange"), "exchange_failed");
  assert.equal(errorKind({ name: "AuthRetryableFetchError", status: 0 }, "exchange"), "network");
  assert.equal(errorKind({ status: 502 }, "update"), "network");
  assert.equal(errorKind({ status: 429 }, "update"), "rate_limited");
  assert.equal(errorKind({ status: 422, code: "weak_password" }, "update"), "weak_password");
  assert.equal(errorKind({ status: 422, code: "same_password" }, "update"), "same_password");
  assert.equal(errorKind({ status: 401 }, "update"), "session");
  assert.equal(errorKind(null, "update"), null);
  for (const kind of ["exchange_failed", "network", "rate_limited", "weak_password", "same_password", "session", "expired", "refused", "nothing"]) {
    assert.equal(typeof MESSAGES[kind], "string", kind);
  }
});

test("callback client uses PKCE and does its own single code exchange", () => {
  assert.equal(CALLBACK_AUTH_OPTIONS.flowType, "pkce");
  assert.equal(CALLBACK_AUTH_OPTIONS.detectSessionInUrl, false);
  const src = readFileSync("public/agents/callback/callback.mjs", "utf8");
  assert.match(src, /history\.replaceState\(null, "", CALLBACK_PATH\)/);
  assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  // Navigation only through goTo(dest) with dest from safeDestination.
  assert.doesNotMatch(src, /searchParams\.get\(["'](next|redirect|redirect_to|return_to)["']\)/);
  assert.equal((src.match(/location\.(replace|assign)\(|location\.href\s*=/g) ?? []).length, 1);
});

// D29: every subresource under public/agents/callback/ resolves inside the
// protected set: public/agents/**, public/vendor/**, public/js/config.mjs.
const PROTECTED = (p) => p.startsWith("public/agents/") || p.startsWith("public/vendor/") || p === "public/js/config.mjs";
const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = `${dir}/${n}`;
  return statSync(p).isDirectory() ? walk(p) : [p];
});

function refs(file, text) {
  const out = [];
  if (file.endsWith(".html")) {
    for (const m of text.matchAll(/<(script|link|img|iframe|source|embed|object)\b[^>]*?\b(src|href|data)\s*=\s*["']?([^"'\s>]+)/gi)) out.push(m[3]);
  }
  if (file.endsWith(".mjs") || file.endsWith(".js")) {
    for (const m of text.matchAll(/\b(?:import|export)\b[^"'`;]*?\bfrom\s*["']([^"']+)["']/g)) out.push(m[1]);
    for (const m of text.matchAll(/\bimport\s*\(\s*["'`]([^"'`]+)/g)) out.push(m[1]);
    for (const m of text.matchAll(/\bimport\s*["']([^"']+)["']/g)) out.push(m[1]);
  }
  if (file.endsWith(".css")) {
    for (const m of text.matchAll(/url\(\s*["']?([^"')]+)/gi)) out.push(m[1]);
    for (const m of text.matchAll(/@import\s+["']([^"']+)/gi)) out.push(m[1]);
  }
  return out;
}

function resolve(file, ref) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith("//")) return null; // other origin or scheme
  const p = ref.startsWith("/") ? path.posix.join("public", ref) : path.posix.join(path.posix.dirname(file), ref);
  return path.posix.normalize(p).split(/[?#]/)[0];
}

test("D29: everything under public/agents/ loads only from the protected set", () => {
  const files = walk("public/agents");
  // Netlify might serve public/agents.html for /agents before agents/index.html (D29).
  assert.ok(!existsSync("public/agents.html"), "public/agents.html must not exist");
  let count = 0;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const ref of refs(file, text)) {
      assert.doesNotMatch(ref, /auth\.mjs$/, `${file} must not import public/js/auth.mjs`);
      const target = resolve(file, ref);
      assert.ok(target && PROTECTED(target.toLowerCase()), `${file} loads ${ref} from outside the protected set`);
      count++;
    }
  }
  assert.ok(count >= 5, "expected the page to load its CSS, vendor build and modules");
});

test("callback HTML has no inline scripts or styles", () => {
  const html = readFileSync("public/agents/callback/index.html", "utf8");
  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) assert.match(tag, /\bsrc=/i);
  assert.doesNotMatch(html, /<style\b|\sstyle\s*=|\son[a-z]+\s*=/i);
});
