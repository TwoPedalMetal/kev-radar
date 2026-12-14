// Sign-in configuration (D22, D29, P15). Part of the protected set: an
// Approve from the Agents page can never change this file.
//
// Filled in at step 13: the project URL (https://<ref>.supabase.co) and the
// PUBLISHABLE key (sb_publishable_...). The CSP connect-src in netlify.toml
// must name exactly the same host.
// Both are public by design; the data is protected by Row Level Security.
// Never put the secret key (sb_secret_...) here or anywhere else (D44):
// isSupabaseConfigured() refuses it, so the site then runs without sign-in.

export const SUPABASE_URL = "https://elsyoqtbaxlihtgvcijt.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_10JbnzYS3d6Wzg_lVclYtA_7qdbGjPM";

// Every auth redirect (email confirmation, password reset, Google) returns
// here, and nowhere else (D39, P14). Keep the trailing slash: the Supabase
// redirect allow list matches it exactly.
export const CALLBACK_PATH = "/agents/callback/";

// Pinned supabase-js browser build (D22). Pages load it with a classic
// <script src> before their module; it defines the global `supabase`.
export const SUPABASE_JS_VERSION = "2.119.2";

const URL_RE = /^https:\/\/[a-z0-9-]{1,63}\.supabase\.co$/;
const KEY_RE = /^sb_publishable_[A-Za-z0-9_-]{10,200}$/;

// True only for a real-looking project URL and a publishable key. A
// placeholder, a typo or a secret key all mean "sign-in not configured".
export function isSupabaseConfigured(url = SUPABASE_URL, key = SUPABASE_PUBLISHABLE_KEY) {
  return typeof url === "string" && typeof key === "string" && URL_RE.test(url) && KEY_RE.test(key);
}
