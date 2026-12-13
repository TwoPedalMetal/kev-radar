// Worked example: the proposal path policy from skill `agent-console-security`
// (D23 allow-list, P7 deny-list). netlify/lib/paths.mjs copies this.
// Returns null when a path may be proposed, or the reason it is refused.
//
// Order: shape checks, then DENY, then ALLOW. Reject, never repair.
// - ALLOW is case-sensitive, so it never matches more than it names.
// - DENY is case-insensitive, so "PUBLIC/JS/AGENTS/x.mjs" or "Netlify.toml"
//   can't slip past it (and can't collide with a protected file on a
//   case-insensitive checkout such as Windows or macOS).
// - Characters are limited to [A-Za-z0-9._-] per segment: no "%", spaces,
//   ":" (NTFS streams), "~" (8.3 names) or Unicode look-alikes.

const ALLOW = [/^public\//, /^docs\//, /^test\//, /^README\.md$/];

// D23: parts of public/ the console may never change. A path that IS one of
// these, sits under one, or is an ANCESTOR of one (e.g. "public/js") is
// refused: a tree entry or `sha: null` at an ancestor would replace or delete
// the whole protected subtree in the Git Database API commit.
const PROTECTED = ["public/js/agents/", "public/vendor/", "public/js/config.mjs"];

// P7 deny-list (agent prompts live in .claude/agents/**), plus repo meta.
const DENY = [
  /^netlify(\/|$)/i, /^netlify\.toml$/i, /^\.github(\/|$)/i, /^package(-lock)?\.json$/i,
  /^\.npmrc$/i, /^CLAUDE\.md$/i, /^\.claude(\/|$)/i, /^knowledge(\/|$)/i,
  /(^|\/)_headers$/i, /(^|\/)_redirects$/i, /(^|\/)\.git(\/|$)/i,
];

const SEGMENT = /^[A-Za-z0-9._-]+$/;

function touchesProtected(path) {
  const p = path.toLowerCase();
  return PROTECTED.some((prot) => {
    const dir = prot.endsWith("/");
    const base = dir ? prot.slice(0, -1) : prot;
    if (p === base || (dir && p.startsWith(prot))) return true; // self or inside
    return base.startsWith(p + "/"); // ancestor of a protected path
  });
}

export function checkPath(path) {
  if (typeof path !== "string" || path.length === 0 || path.length > 200) return "bad path";
  if (path.startsWith("/") || path.endsWith("/")) return "not a clean relative path";
  const segs = path.split("/");
  if (segs.some((seg) => seg === "" || seg === "." || seg === "..")) return "not a clean relative path";
  if (!segs.every((seg) => SEGMENT.test(seg))) return "bad characters";
  if (segs.some((seg) => seg.endsWith("."))) return "bad characters"; // Windows strips trailing dots
  if (touchesProtected(path)) return "denied path";
  if (DENY.some((re) => re.test(path))) return "denied path";
  if (!ALLOW.some((re) => re.test(path))) return "not in allow-list";
  return null;
}
