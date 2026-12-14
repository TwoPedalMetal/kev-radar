// The Agents page's own sign-in session helper (D29: its own copy, not
// public/js/auth.mjs). Same client options as the rest of the site, so it
// reads the session the Account page or the callback stored: PKCE, and this
// page never reads auth codes from the URL.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, isSupabaseConfigured } from "../js/config.mjs";

export const AUTH_OPTIONS = Object.freeze({
  flowType: "pkce",
  detectSessionInUrl: false,
  persistSession: true,
  autoRefreshToken: true,
});

let client;

// The client, or null when sign-in isn't configured or the library is missing.
export function getClient() {
  if (client !== undefined) return client;
  const lib = globalThis.supabase;
  if (!isSupabaseConfigured(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY) || typeof lib?.createClient !== "function") return (client = null);
  return (client = lib.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { ...AUTH_OPTIONS } }));
}

// The current access token (refreshed by supabase-js when needed), or null.
// The server checks it with getUser on every request; this is only a lookup.
export async function accessToken() {
  const sb = getClient();
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getSession();
    const t = data?.session?.access_token;
    return typeof t === "string" ? t : null;
  } catch {
    return null;
  }
}

// The signed-in email for the header slot, or null. Only user.email is read;
// the caller checks its shape and shows it with textContent.
export async function sessionEmail() {
  const sb = getClient();
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getSession();
    const e = data?.session?.user?.email;
    return typeof e === "string" ? e : null;
  } catch {
    return null;
  }
}

export async function signOut() {
  const sb = getClient();
  if (!sb) return;
  try {
    const { error } = await sb.auth.signOut();
    if (error) throw error;
  } catch {
    // Server sign-out failed (e.g. offline): at least drop the local session.
    try {
      await sb.auth.signOut({ scope: "local" });
    } catch {
      /* the page resets anyway */
    }
  }
}
