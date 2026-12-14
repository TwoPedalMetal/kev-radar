// Pure helpers for the sign-in callback page (docs/09 § 5). This page is in
// the D29 protected set, so it imports nothing from public/js/** except
// config.mjs; these are its own copies, not shared with public/js/auth.mjs.

import { CALLBACK_PATH } from "../../js/config.mjs";

export { CALLBACK_PATH };

export const MESSAGES = Object.freeze({
  not_configured: "KEV Radar works without an account. Sign-in and saved lists across devices will appear here once they're set up.",
  working: "Finishing sign-in…",
  signed_in: "Signed in. Taking you on…",
  exchange_failed: "Your email may be confirmed. Please sign in again on this device.",
  refused: "This account can't sign in yet.",
  expired: "This link has expired or was already used.",
  nothing: "There is nothing to finish here. Go to sign in.",
  network: "Unable to reach sign-in. Check your connection, then try again.",
  weak_password: "Choose a password with at least 8 characters.",
  same_password: "Choose a password that is different from your current one.",
  session: "This reset link has expired or was already used.",
  rate_limited: "Too many attempts. Wait a few minutes, then try again.",
  unknown: "Something went wrong. Try again in a moment.",
  password_updated: "Password updated. You're signed in.",
});

// Options for the callback's own client. PKCE explicitly (the 2.119.2
// default is "implicit"). detectSessionInUrl is false: this page reads the
// code itself and calls exchangeCodeForSession once, so a missing PKCE
// verifier (link opened in another browser) is an error we can show,
// instead of supabase-js silently skipping the exchange.
export const CALLBACK_AUTH_OPTIONS = Object.freeze({
  flowType: "pkce",
  detectSessionInUrl: false,
  persistSession: true,
  autoRefreshToken: true,
});

// Auth codes are UUIDs today ([UNVERIFIED] that this never changes); accept
// a bounded token of URL-safe characters and refuse anything else.
const CODE_RE = /^[A-Za-z0-9_-]{8,128}$/;

// Reads the auth parameters from the URL. `code` comes only from the query
// (PKCE); errors may be in the query or the fragment. Only the error code
// is kept, as a classifier: no URL text is ever shown on the page.
export function parseCallbackParams(href) {
  let u;
  try {
    u = new URL(href);
  } catch {
    return { code: null, badCode: false, error: false, errorCode: null };
  }
  const hash = new URLSearchParams(u.hash.startsWith("#") ? u.hash.slice(1) : u.hash);
  const pick = (k) => u.searchParams.get(k) ?? hash.get(k);
  const rawCode = u.searchParams.get("code");
  const error = pick("error") !== null || pick("error_code") !== null || pick("error_description") !== null;
  const errorCode = pick("error_code");
  const code = rawCode !== null && CODE_RE.test(rawCode) ? rawCode : null;
  return {
    code,
    badCode: rawCode !== null && code === null,
    error,
    errorCode: errorCode && /^[a-z0-9_]{1,64}$/.test(errorCode) ? errorCode : null,
  };
}

// Which fixed message an `error` redirect gets.
export function urlErrorKind(errorCode) {
  if (errorCode === "otp_expired" || errorCode === "flow_state_expired" || errorCode === "flow_state_not_found") return "expired";
  return "refused";
}

// The only places this page ever sends the browser (no open redirect):
// never a value from the URL or storage.
export const DESTINATIONS = Object.freeze({ admin: "/agents/", other: "/" });

export function safeDestination(isAdmin) {
  return isAdmin === true ? DESTINATIONS.admin : DESTINATIONS.other;
}

// UI decision only: the Agents functions repeat the full check server-side
// on every request (D19, D34).
export function looksLikeSuperAdmin(user, role) {
  const ids = user?.identities;
  return (
    role === "super_admin" &&
    Array.isArray(ids) &&
    ids.length === 1 &&
    ids[0]?.provider === "google"
  );
}

// Map a supabase-js error from the code exchange or the password update to
// a message kind. Status first, so a network failure never looks like a bad
// password (docs/09 § 5a).
export function errorKind(error, during) {
  if (!error) return null;
  const status = typeof error.status === "number" ? error.status : 0;
  const code = typeof error.code === "string" ? error.code : "";
  const name = typeof error.name === "string" ? error.name : "";
  // A missing PKCE verifier is a local error with status 400 (2.119.2), so
  // it falls through to exchange_failed below.
  if (name === "AuthRetryableFetchError" || status === 0 || status >= 500) return "network";
  if (status === 429 || /^over_(request|email_send)_rate_limit$/.test(code)) return "rate_limited";
  if (during === "exchange") return "exchange_failed";
  if (code === "weak_password" || name === "AuthWeakPasswordError") return "weak_password";
  if (code === "same_password") return "same_password";
  if (status === 401 || status === 403 || name === "AuthSessionMissingError" || code === "session_not_found") return "session";
  return "unknown";
}
