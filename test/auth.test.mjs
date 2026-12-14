// Pure parts of browser sign-in (docs/09 § 5, § 5a; P15).

import { test } from "node:test";
import assert from "node:assert/strict";
import { CALLBACK_PATH, isSupabaseConfigured } from "../public/js/config.mjs";
import { callbackUrl, mapAuthError, CLIENT_AUTH_OPTIONS, getSupabase, authStatus, makeClientGetter } from "../public/js/auth.mjs";

// The placeholders config.mjs shipped with before step 13. Tests pass them in
// explicitly so they do not depend on the real values now in config.mjs.
const PLACEHOLDER_URL = "__SUPABASE_URL__";
const PLACEHOLDER_KEY = "__SUPABASE_PUBLISHABLE_KEY__";

test("callback path is /agents/callback/ with the trailing slash", () => {
  assert.equal(CALLBACK_PATH, "/agents/callback/");
});

test("callbackUrl builds the exact callback URL for valid origins", () => {
  assert.equal(callbackUrl("https://kev.example.netlify.app"), "https://kev.example.netlify.app/agents/callback/");
  assert.equal(callbackUrl("http://localhost:8888"), "http://localhost:8888/agents/callback/");
  assert.equal(callbackUrl("http://127.0.0.1:8888"), "http://127.0.0.1:8888/agents/callback/");
});

test("callbackUrl refuses anything that isn't a bare http(s) origin", () => {
  for (const bad of [
    undefined, null, "", "null", "javascript:alert(1)", "file:///x", "ftp://example.com",
    "https://example.com/", "https://example.com/path", "https://example.com?x=1", "https://example.com#f",
    "https://user:pw@example.com", "http://example.com", "//example.com",
  ]) {
    assert.equal(callbackUrl(bad), null, String(bad));
  }
});

test("placeholders, typos and the secret key all mean 'not configured'", () => {
  assert.equal(isSupabaseConfigured(PLACEHOLDER_URL, PLACEHOLDER_KEY), false);
  const url = "https://abcdefghijklmnopqrst.supabase.co";
  assert.equal(isSupabaseConfigured(url, "sb_publishable_abcdefghijKLMNOP_123"), true);
  assert.equal(isSupabaseConfigured(url, "sb_secret_abcdefghijKLMNOP_123"), false);
  assert.equal(isSupabaseConfigured("http://abcdefghijklmnopqrst.supabase.co", "sb_publishable_abcdefghijKLMNOP"), false);
  assert.equal(isSupabaseConfigured("https://evil.example.com", "sb_publishable_abcdefghijKLMNOP"), false);
  assert.equal(isSupabaseConfigured(url + "/", "sb_publishable_abcdefghijKLMNOP"), false);
  assert.equal(isSupabaseConfigured(url, "eyJhbGciOi.legacy.anon"), false);
});

test("not configured gives a null client, never a crash", () => {
  assert.equal(authStatus(PLACEHOLDER_URL, PLACEHOLDER_KEY), "not_configured");
  let calls = 0;
  const lib = { createClient: () => { calls++; return {}; } };
  const get = makeClientGetter({ url: PLACEHOLDER_URL, key: PLACEHOLDER_KEY, getLib: () => lib });
  assert.equal(get(), null);
  assert.equal(calls, 0, "never builds a client without a real config");
});

test("the real config is a publishable key, and no library means no client yet", () => {
  assert.equal(isSupabaseConfigured(), true, "config.mjs holds the project URL and publishable key");
  assert.equal(authStatus(undefined, undefined, undefined), "library_missing");
  assert.equal(getSupabase(), null); // node has no vendored bundle global
});

test("browser clients use PKCE and never read the URL", () => {
  assert.equal(CLIENT_AUTH_OPTIONS.flowType, "pkce");
  assert.equal(CLIENT_AUTH_OPTIONS.detectSessionInUrl, false);
});

test("error mapping: status before code, so network and rate limits never look like bad passwords", () => {
  const k = (e) => mapAuthError(e).kind;
  assert.equal(mapAuthError(null), null);
  assert.equal(k({ name: "AuthRetryableFetchError", status: 0 }), "network");
  assert.equal(k({ status: 0, code: "invalid_credentials" }), "network");
  assert.equal(k({}), "network");
  assert.equal(k({ status: 503 }), "network");
  assert.equal(k({ status: 429, code: "invalid_credentials" }), "rate_limited");
  assert.equal(k({ status: 400, code: "over_email_send_rate_limit" }), "rate_limited");
  assert.equal(k({ status: 422, code: "signup_disabled" }), "signups_closed");
  assert.equal(k({ status: 422, message: "Signups not allowed for this instance" }), "signups_closed");
  assert.equal(k({ status: 422, code: "weak_password" }), "weak_password");
  assert.equal(k({ status: 400, code: "invalid_credentials" }), "invalid_credentials");
  assert.equal(k({ status: 400, code: "user_not_found" }), "invalid_credentials");
  assert.equal(k({ status: 400, code: "email_not_confirmed" }), "email_not_confirmed");
  assert.equal(k({ status: 422, code: "user_already_exists" }), "user_exists");
  assert.equal(k({ status: 401 }), "session");
  assert.equal(k({ status: 400, name: "AuthSessionMissingError" }), "session");
  assert.equal(k({ status: 418, code: "teapot" }), "unknown");
});

test("error messages are fixed text, never the server's", () => {
  const r = mapAuthError({ status: 400, code: "zzz", message: "<img src=x onerror=alert(1)>" });
  assert.equal(r.ok, false);
  assert.ok(!r.message.includes("<img"));
});

test("getSupabase caches a real client and 'not configured', but not a missing library", async () => {
  const { makeClientGetter } = await import("../public/js/auth.mjs");
  const url = "https://abcdefghijklmnopqrst.supabase.co";
  const key = "sb_publishable_abcdefghijKLMNOP_123";
  let lib; // library global not loaded yet
  let created = 0;
  let seenOptions;
  const get = makeClientGetter({ url, key, getLib: () => lib });
  assert.equal(get(), null);
  assert.equal(get(), null);
  lib = { createClient: (u, k, o) => { created++; seenOptions = o; return { fake: true }; } };
  const c = get();
  assert.deepEqual(c, { fake: true });
  assert.equal(get(), c);
  assert.equal(created, 1);
  assert.equal(seenOptions.auth.flowType, "pkce");
  assert.equal(seenOptions.auth.detectSessionInUrl, false);

  let calls = 0;
  const notConfigured = makeClientGetter({ url: "__SUPABASE_URL__", key, getLib: () => { calls++; return lib; } });
  assert.equal(notConfigured(), null);
  assert.equal(notConfigured(), null);
  assert.equal(calls, 1, "'not configured' is cached");
});
