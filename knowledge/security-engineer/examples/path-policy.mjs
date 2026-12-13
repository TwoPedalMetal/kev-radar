// Worked example: the proposal path policy from skill `agent-console-security`.
// Returns null when a path may be proposed, or the reason it is refused.

const ALLOW = [/^public\//, /^docs\//, /^test\//, /^README\.md$/];
const DENY = [
  /^netlify\//, /^netlify\.toml$/, /^\.github\//, /^package(-lock)?\.json$/,
  /^\.npmrc$/, /^CLAUDE\.md$/, /^\.claude\//, /^knowledge\//,
  /(^|\/)_headers$/, /(^|\/)_redirects$/,
];

export function checkPath(path) {
  if (typeof path !== "string" || path.length === 0 || path.length > 200) return "bad path";
  if (path.includes("\\") || path.includes("\0")) return "bad characters";
  if (path.startsWith("/") || path.split("/").some((seg) => seg === ".." || seg === "." || seg === "")) {
    return "not a clean relative path";
  }
  if (DENY.some((re) => re.test(path))) return "denied path";
  if (!ALLOW.some((re) => re.test(path))) return "not in allow-list";
  return null;
}
