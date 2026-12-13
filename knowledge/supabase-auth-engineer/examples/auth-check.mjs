// Spec in code for the per-request Agents-page check (D19, D34, doc 06 § 5).
// Pure functions: the real guard in netlify/lib (agent-console-engineer) must
// behave the same. getUser and the role lookup are passed in, so tests use fakes.
// Order, stopping at the first failure:
//   env var missing or not a lowercase UUID 503 -> bearer missing or malformed 401 -> getUser fails 401
//   -> Supabase unreachable 503 -> role is not super_admin 403
//   -> user.id differs from SUPER_ADMIN_USER_ID 403 -> identities are not
//   exactly one Google identity 403 -> allowed.

// Strict shape: "Bearer " plus three base64url JWT segments, nothing else.
const BEARER_RE = /^Bearer ([A-Za-z0-9_-]{1,4096}\.[A-Za-z0-9_-]{1,4096}\.[A-Za-z0-9_-]{1,4096})$/;

export function parseBearer(header) {
  if (typeof header !== "string") return null;
  const m = BEARER_RE.exec(header);
  return m ? m[1] : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const configured = (id) => typeof id === "string" && UUID_RE.test(id);

const deny = (status, code) => ({ ok: false, status, code });

// Steps after the user and role are known.
export function checkAgentsAccess({ user, role, superAdminUserId }) {
  if (!configured(superAdminUserId)) return deny(503, "not_configured");
  if (!user || typeof user.id !== "string") return deny(401, "unauthenticated");
  if (role !== "super_admin") return deny(403, "forbidden");
  if (user.id !== superAdminUserId) return deny(403, "forbidden");
  const ids = user.identities;
  // Don't use app_metadata.provider: it stays the first provider (D34).
  if (!Array.isArray(ids) || ids.length !== 1 || ids[0]?.provider !== "google") {
    return deny(403, "forbidden");
  }
  return { ok: true, status: 200, userId: user.id };
}

// getUser(token) resolves to { data: { user }, error } like supabase-js.
// readRole(userId) resolves to the profiles.role string, or null when there is
// no row. A failed lookup must throw (or return { error }): that is 503, not 403.
export async function guard({ authorization, getUser, readRole, superAdminUserId }) {
  if (!configured(superAdminUserId)) return deny(503, "not_configured");
  const token = parseBearer(authorization);
  if (!token) return deny(401, "unauthenticated");
  let res;
  try {
    res = await getUser(token);
  } catch {
    return deny(503, "auth_unavailable"); // network failure: never "allowed"
  }
  if (res?.error) {
    // supabase-js may report a network failure as an error with status 0 or
    // none (AuthRetryableFetchError, [UNVERIFIED]): that is unavailable, not
    // a bad token. Only 400/401/403/404 mean the token was refused; other
    // 4xx such as 408 or 429 (rate limited) are "try later", not "sign out".
    const st = res.error.status;
    const refused = [400, 401, 403, 404].includes(st);
    return refused ? deny(401, "unauthenticated") : deny(503, "auth_unavailable");
  }
  const user = res?.data?.user;
  if (!user) return deny(401, "unauthenticated");
  let role;
  try {
    role = await readRole(user.id);
    if (role && typeof role === "object") {
      if (role.error) throw new Error("role lookup failed");
      role = role.data?.role ?? null; // { data, error } shape: no row -> null
    }
  } catch {
    return deny(503, "auth_unavailable");
  }
  return checkAgentsAccess({ user, role, superAdminUserId });
}
