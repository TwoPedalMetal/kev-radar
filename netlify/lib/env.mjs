// Configuration checks beyond the guard's own (Supabase, SUPER_ADMIN_USER_ID).
// Every function fails closed (503) when a variable it needs is missing or
// malformed. Values are never logged or echoed.
import { hasClaudeKey } from "./claude.mjs";
import { readGitHubConfig } from "./github.mjs";

// D32: 32 or more random bytes; accept hex or base64-ish text of >= 43 chars.
export function triggerSecret(env) {
  const s = env?.JOB_TRIGGER_SECRET;
  return typeof s === "string" && /^[A-Za-z0-9+/=_-]{43,512}$/.test(s) ? s : null;
}

// F4 (D32): the background URL comes from Netlify's URL variable, never the
// Host header. https only, origin only.
export function siteOrigin(env) {
  let u;
  try {
    u = new URL(env?.URL ?? "");
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || (u.pathname !== "/" && u.pathname !== "")) return null;
  return u.origin;
}

export const chatReady = (env) => hasClaudeKey(env);
export const jobStartReady = (env) => hasClaudeKey(env) && !!triggerSecret(env) && !!siteOrigin(env) && !!readGitHubConfig(env);
export const jobRunReady = (env) => hasClaudeKey(env) && !!triggerSecret(env) && !!readGitHubConfig(env);
export const approveReady = (env) => !!readGitHubConfig(env);
