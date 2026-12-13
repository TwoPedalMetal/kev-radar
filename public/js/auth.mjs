// Browser sign-in for the Account page and the Radar (docs/09 § 5, P15).
// Needs the pinned supabase-js build loaded first with a classic script:
//   <script src="/vendor/supabase-js-2.119.2/supabase.js"></script>
// The Agents page and the callback page must NOT import this file (D29);
// they keep their own copies under public/agents/.
//
// Every exported action resolves to { ok: true, ... } or
// { ok: false, kind, message } and never throws. `message` is fixed,
// user-facing text (docs/design/ux-spec.md § 2.5); raw server text is never
// shown, so nothing from Supabase or the URL ends up on the page.

import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  CALLBACK_PATH,
  isSupabaseConfigured,
} from "./config.mjs";

export const MESSAGES = Object.freeze({
  not_configured: "Sign-in isn't turned on yet.",
  signups_closed: "New accounts aren't open yet. You can still use KEV Radar without one.",
  weak_password: "Choose a password with at least 8 characters.",
  invalid_credentials: "That email and password don't match. Check them, or reset your password.",
  email_not_confirmed: "Confirm your email first. Open the link in the confirmation email.",
  user_exists: "An account may already exist for that email. Try signing in or resetting your password.",
  same_password: "Choose a password that is different from your current one.",
  rate_limited: "Too many attempts. Wait a few minutes, then try again.",
  session: "That didn't work. Sign in again.",
  network: "Unable to reach sign-in. Check your connection, then try again.",
  unknown: "Something went wrong. Try again in a moment.",
});

const fail = (kind) => ({ ok: false, kind, message: MESSAGES[kind] });

// The exact callback URL for this origin (P15). Only http(s) origins with no
// path, query or fragment are accepted; anything else returns null so the
// caller refuses to start a redirect rather than send a wrong redirectTo.
export function callbackUrl(origin) {
  if (typeof origin !== "string") return null;
  let u;
  try {
    u = new URL(origin);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.origin !== origin) return null; // rejects paths, credentials, query, fragment
  if (u.protocol === "http:" && !["localhost", "127.0.0.1"].includes(u.hostname)) return null;
  return u.origin + CALLBACK_PATH;
}

// Map a supabase-js error to { kind, message }. Status first, so a network
// failure or a rate limit never looks like a bad password (docs/09 § 5a).
// [UNVERIFIED] exact error codes for every case; the status fallbacks cover
// a missing code.
export function mapAuthError(error) {
  if (!error) return null;
  const status = typeof error.status === "number" ? error.status : 0;
  const code = typeof error.code === "string" ? error.code : "";
  const name = typeof error.name === "string" ? error.name : "";
  const text = typeof error.message === "string" ? error.message : "";

  if (name === "AuthRetryableFetchError" || status === 0 || status >= 500) return fail("network");
  if (status === 429 || /^over_(request|email_send|sms_send)_rate_limit$/.test(code)) return fail("rate_limited");
  if (code === "signup_disabled" || code === "email_provider_disabled" || /signups? (are )?not allowed|signups? (are )?disabled/i.test(text)) {
    return fail("signups_closed");
  }
  if (code === "weak_password" || name === "AuthWeakPasswordError") return fail("weak_password");
  if (code === "same_password") return fail("same_password");
  if (code === "email_not_confirmed") return fail("email_not_confirmed");
  if (code === "user_already_exists" || code === "email_exists") return fail("user_exists");
  // One message for wrong password and unknown user (no account enumeration).
  if (code === "invalid_credentials" || code === "user_not_found") return fail("invalid_credentials");
  if (status === 401 || status === 403 || code === "session_not_found" || name === "AuthSessionMissingError") return fail("session");
  return fail("unknown");
}

// Options for every browser client created from public/js/** (docs/09 § 5):
// PKCE set explicitly (2.119.2's default is "implicit", which puts tokens in
// the URL fragment), and this client never reads the URL: only the callback
// page exchanges auth codes.
export const CLIENT_AUTH_OPTIONS = Object.freeze({
  flowType: "pkce",
  detectSessionInUrl: false,
  persistSession: true,
  autoRefreshToken: true,
});

// "ready" | "not_configured" | "library_missing"
export function authStatus(url = SUPABASE_URL, key = SUPABASE_PUBLISHABLE_KEY, lib = globalThis.supabase) {
  if (!isSupabaseConfigured(url, key)) return "not_configured";
  if (!lib || typeof lib.createClient !== "function") return "library_missing";
  return "ready";
}

// Builds a getSupabase(). Caches only a real client, or null when the config
// is not configured (it never changes at runtime). A missing library global
// is not cached: the classic <script> may finish loading later.
export function makeClientGetter({ url, key, getLib }) {
  let cached; // undefined = not decided yet
  return function get() {
    if (cached !== undefined) return cached;
    const lib = getLib();
    const status = authStatus(url, key, lib);
    if (status === "not_configured") return (cached = null);
    if (status !== "ready") return null;
    return (cached = lib.createClient(url, key, { auth: { ...CLIENT_AUTH_OPTIONS } }));
  };
}

// The shared client, or null when sign-in isn't configured or the vendored
// library didn't load. Callers treat null as "no sign-in on this site".
export const getSupabase = makeClientGetter({
  url: SUPABASE_URL,
  key: SUPABASE_PUBLISHABLE_KEY,
  getLib: () => globalThis.supabase,
});

function redirectTarget() {
  return callbackUrl(globalThis.location?.origin);
}

async function run(fn) {
  const sb = getSupabase();
  if (!sb) return fail("not_configured");
  try {
    return await fn(sb);
  } catch {
    return fail("network");
  }
}

// The signed-in user, checked with the Auth server (getUser), or null.
// For showing the right UI only: the server checks the token itself (D19).
export async function currentUser() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb.auth.getUser();
    return error ? null : data?.user ?? null;
  } catch {
    return null;
  }
}

// Calls cb(event, user | null) on sign-in, sign-out and token refresh.
// Returns an unsubscribe function (a no-op when not configured).
export function onAuthChange(cb) {
  const sb = getSupabase();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((event, session) => {
    // Defer: supabase-js warns against awaiting other auth calls inside
    // this callback (it holds a lock).
    setTimeout(() => cb(event, session?.user ?? null), 0);
  });
  return () => data?.subscription?.unsubscribe();
}

export function signUp(email, password) {
  return run(async (sb) => {
    const emailRedirectTo = redirectTarget();
    if (!emailRedirectTo) return fail("unknown");
    const { error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo } });
    if (error) return mapAuthError(error);
    // With "Confirm email" on, an existing address also lands here (Supabase
    // hides whether it exists), so the message is always "check your inbox".
    return { ok: true, needsConfirmation: true };
  });
}

export function signIn(email, password) {
  return run(async (sb) => {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return mapAuthError(error);
    return { ok: true, user: data?.user ?? null };
  });
}

export function signOut() {
  return run(async (sb) => {
    // Local scope: ends this browser's session. [UNVERIFIED] whether the
    // server call fails when the session already expired; the local session
    // is cleared either way.
    const { error } = await sb.auth.signOut({ scope: "local" });
    if (error && !(error.status === 401 || error.status === 403 || error.status === 404)) return mapAuthError(error);
    return { ok: true };
  });
}

export function sendPasswordReset(email) {
  return run(async (sb) => {
    const redirectTo = redirectTarget();
    if (!redirectTo) return fail("unknown");
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    // Only network and rate-limit errors are shown; everything else gets the
    // same "if an account exists" answer, so the form can't list accounts.
    if (error) {
      const mapped = mapAuthError(error);
      if (mapped.kind === "network" || mapped.kind === "rate_limited") return mapped;
    }
    return { ok: true };
  });
}

export function updatePassword(newPassword) {
  return run(async (sb) => {
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) return mapAuthError(error);
    return { ok: true };
  });
}

// Starts the Google redirect. On success the browser leaves the page.
export function signInWithGoogle() {
  return run(async (sb) => {
    const redirectTo = redirectTarget();
    if (!redirectTo) return fail("unknown");
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) return mapAuthError(error);
    return { ok: true };
  });
}

// UI hint only (shows the "Open Agents" link). The Agents functions repeat
// the real check server-side on every request (D19, D34).
export async function isSuperAdmin(user) {
  const sb = getSupabase();
  if (!sb || !user) return false;
  const ids = user.identities;
  if (!Array.isArray(ids) || ids.length !== 1 || ids[0]?.provider !== "google") return false;
  try {
    const { data, error } = await sb.from("profiles").select("role").eq("id", user.id).maybeSingle();
    return !error && data?.role === "super_admin";
  } catch {
    return false;
  }
}
