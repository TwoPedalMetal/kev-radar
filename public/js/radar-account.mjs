// Lazy, defensive sign-in lookup for the Radar (D55). The Radar never waits
// on this: radar.mjs calls it after the feed has rendered, and every failure
// resolves to "no account" so the page works without sign-in.
//
// The pinned supabase-js bundle (~100 KB+) is only loaded when sign-in is
// configured AND the browser holds a stored session, so anonymous visitors
// download nothing extra.

function hasStoredSession(key) {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k === key) return true;
    }
  } catch { /* storage blocked */ }
  return false;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}

export async function loadAccount() {
  const none = { supabase: null, user: null };
  try {
    const cfg = await import("./config.mjs");
    if (!cfg.isSupabaseConfigured() || !hasStoredSession(`sb-${new URL(cfg.SUPABASE_URL).hostname.split(".")[0]}-auth-token`)) return none;
    if (!globalThis.supabase) {
      await loadScript(`/vendor/supabase-js-${cfg.SUPABASE_JS_VERSION}/supabase.js`);
    }
    const auth = await import("./auth.mjs");
    const supabase = auth.getSupabase();
    if (!supabase) return none;
    const user = await auth.currentUser();
    return user ? { supabase, user } : none;
  } catch {
    return none;
  }
}
