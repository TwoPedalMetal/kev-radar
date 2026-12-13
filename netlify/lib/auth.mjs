// The one server-side guard for every Agents-page function (docs/09 § 3).
// Decisions: D6 (production only), D19 (getUser on every request), D34
// (SUPER_ADMIN_USER_ID + exactly one Google identity), D44 (never the secret
// key). Order, first failure wins:
//   1. not the production deploy context            -> 503
//   2. env var missing or malformed                 -> 503
//   3. Authorization not "Bearer <jwt>"             -> 401
//   4. getUser(token) refuses the token / no user   -> 401
//      getUser unreachable, times out, 5xx, 429...  -> 503
//   5. profiles.role read fails                     -> 503
//      no profiles row, or role !== "super_admin"   -> 403
//   6. user.id !== SUPER_ADMIN_USER_ID              -> 403
//   7. identities not exactly one "google" entry    -> 403
// Method/path checks (405/404) belong to each function and run before this.
// Input validation (400), caps (429) and all work (Blobs, Claude, GitHub)
// run only after { ok: true }.
//
// Security notes:
// - Response bodies are generic: they never say which check failed and
//   never echo the token. Logs carry a fixed reason code only.
// - A new Supabase client is created per request (never at module scope,
//   never cached: warm instances are reused across callers).
// - Never getSession() or getClaims() on the server: only getUser(token),
//   which asks the Auth server and so sees revoked sessions.

import { timingSafeEqual } from "node:crypto";

// "Bearer " + three base64url JWT segments, bounded, nothing else.
const BEARER_RE =
  /^Bearer ([A-Za-z0-9_-]{1,4096}\.[A-Za-z0-9_-]{1,4096}\.[A-Za-z0-9_-]{1,4096})$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PUBLISHABLE_RE = /^sb_publishable_[A-Za-z0-9_-]{8,256}$/;

// Each Supabase round trip gets its own deadline; two calls stay well inside
// the 25 s function budget (CLAUDE.md, D5).
export const AUTH_CALL_TIMEOUT_MS = 6000;

// getUser errors with these statuses mean "the token was refused" (401).
// Anything else (0, missing, 408, 429, 5xx) means "try later" (503), so a
// rate limit or outage never looks like a bad token (docs/09 § 5a).
const REFUSED_STATUSES = new Set([400, 401, 403, 404]);

const MESSAGES = {
  401: "Sign in required.",
  403: "Not allowed.",
  503: "Service unavailable.",
};

function deny(status, code, log) {
  try {
    log(`[auth] deny ${status} ${code}`); // fixed code only: no token, no ids
  } catch {
    // logging must never change the outcome
  }
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  };
  if (status === 401) headers["www-authenticate"] = "Bearer";
  return {
    ok: false,
    response: new Response(JSON.stringify({ error: MESSAGES[status] }), { status, headers }),
  };
}

export function parseBearer(header) {
  if (typeof header !== "string") return null;
  const m = BEARER_RE.exec(header);
  return m ? m[1] : null;
}

function validSupabaseUrl(value) {
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  let u;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  return (
    u.protocol === "https:" &&
    u.username === "" &&
    u.password === "" &&
    (u.pathname === "/" || u.pathname === "") &&
    u.search === "" &&
    u.hash === ""
  );
}

// Returns the cleaned config, or null when anything is missing or wrong.
export function readConfig(env) {
  if (!env || typeof env !== "object") return null;
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  const adminId = env.SUPER_ADMIN_USER_ID;
  if (!validSupabaseUrl(url)) return null;
  // Only the publishable key. A secret key (sb_secret_...) or a legacy JWT
  // key (anon or service_role) is refused outright (D44).
  if (typeof key !== "string" || key.startsWith("sb_secret_") || !PUBLISHABLE_RE.test(key)) {
    return null;
  }
  if (typeof adminId !== "string" || !UUID_RE.test(adminId)) return null;
  return { url: url.replace(/\/$/, ""), key, adminId };
}

// Constant-time equality for two strings of any length.
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    timingSafeEqual(ab, ab); // keep the work similar; result ignored
    return false;
  }
  return timingSafeEqual(ab, bb);
}

class Timeout extends Error {}

function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Timeout("deadline")), ms);
  });
  return Promise.race([Promise.resolve(promise), deadline]).finally(() => clearTimeout(timer));
}

async function loadCreateClient() {
  // Imported lazily so tests (which inject a fake) need no package.
  const mod = await import("@supabase/supabase-js");
  return mod.createClient;
}

/**
 * requireSuperAdmin(request, { env, createClient, context, log, timeoutMs })
 *   request:      the Fetch API Request the function received.
 *   context:      the Netlify v2 function context (second handler argument).
 *                 The production gate reads context.deploy.context (D6); a
 *                 missing context fails closed with 503.
 *   env:          defaults to process.env.
 *   createClient: injectable for tests; defaults to supabase-js.
 * Returns { ok: true, user } or { ok: false, response }.
 */
export async function requireSuperAdmin(
  request,
  {
    env = process.env,
    createClient,
    context,
    log = (msg) => console.warn(msg),
    timeoutMs = AUTH_CALL_TIMEOUT_MS,
  } = {},
) {
  // 1. Production deploy context only, read from the request context (D6).
  if (context?.deploy?.context !== "production") return deny(503, "not_production", log);

  // 2. Configuration.
  const cfg = readConfig(env);
  if (!cfg) return deny(503, "not_configured", log);

  // 3. Strict bearer token.
  let header = null;
  try {
    header = request?.headers?.get?.("authorization") ?? null;
  } catch {
    header = null;
  }
  const token = parseBearer(header);
  if (!token) return deny(401, "no_token", log);

  // A fresh client per request, carrying only this caller's token, so the
  // role read goes through RLS ("profiles: read own row") as this user.
  let supabase;
  try {
    const make = createClient ?? (await loadCreateClient());
    supabase = make(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
  } catch {
    return deny(503, "client_unavailable", log);
  }

  // 4. getUser(token) on every request (D19): a round trip to the Auth server.
  let res;
  try {
    res = await withDeadline(supabase.auth.getUser(token), timeoutMs);
  } catch {
    return deny(503, "auth_unreachable", log); // thrown, timed out: never "allowed"
  }
  if (res?.error) {
    const st = res.error.status;
    return REFUSED_STATUSES.has(st)
      ? deny(401, "token_refused", log)
      : deny(503, "auth_unreachable", log);
  }
  const user = res?.data?.user;
  if (!user || typeof user !== "object" || typeof user.id !== "string") {
    return deny(401, "no_user", log);
  }

  // 5. Role from profiles. maybeSingle(): no row -> data null -> 403;
  // any error (network, PGRST116, RLS) -> 503, never "no row".
  let roleRes;
  try {
    roleRes = await withDeadline(
      supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
      timeoutMs,
    );
  } catch {
    return deny(503, "role_unreachable", log);
  }
  if (!roleRes || roleRes.error) return deny(503, "role_unreachable", log);
  const role = roleRes.data?.role;
  if (typeof role !== "string" || !safeEqual(role, "super_admin")) {
    return deny(403, "role", log);
  }

  // 6. The one configured admin (D34).
  if (!safeEqual(user.id, cfg.adminId)) return deny(403, "not_admin_id", log);

  // 7. Exactly one identity, and it is Google (D34). Not app_metadata.provider:
  // it records only the first provider. Missing array fails closed.
  const ids = user.identities;
  if (
    !Array.isArray(ids) ||
    ids.length !== 1 ||
    !ids[0] ||
    typeof ids[0] !== "object" ||
    ids[0].provider !== "google"
  ) {
    return deny(403, "identities", log);
  }

  return { ok: true, user };
}
