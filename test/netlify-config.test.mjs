// Checks netlify.toml: CSP, required headers and the `ignore` rule.
// (Workers and the no-build-command rule are checked in site.test.mjs.)
// No TOML parser is installed, so this reads the file with small regexes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const toml = readFileSync("netlify.toml", "utf8");
// Uncommented lines only, so the commented [functions] stub can't satisfy a check.
const live = toml.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

// Header values of the [[headers]] block whose `for` equals `path`.
function headersFor(path) {
  const blocks = live.split(/^\[\[headers\]\]/m).slice(1);
  const block = blocks.find((b) => new RegExp(`^\\s*for\\s*=\\s*"${path.replace(/[*/]/g, "\\$&")}"`, "m").test(b));
  assert.ok(block, `no [[headers]] block for ${path}`);
  return Object.fromEntries(
    [...block.matchAll(/^\s*([A-Za-z-]+)\s*=\s*"([^"]*)"\s*$/gm)].filter(([, k]) => k !== "for").map((m) => [m[1], m[2]]),
  );
}

function directives(csp) {
  return Object.fromEntries(
    csp.split(";").map((d) => d.trim().split(/\s+/)).filter(([n]) => n).map(([n, ...v]) => [n.toLowerCase(), v]),
  );
}

const all = headersFor("/*");
const csp = directives(all["Content-Security-Policy"]);

test("CSP: connect-src has self, the KEV feed host and one Supabase host", () => {
  const src = csp["connect-src"];
  assert.ok(src.includes("'self'"));
  assert.ok(src.includes("https://raw.githubusercontent.com"), "KEV feed host (D53)");
  const supabase = src.filter((s) => /\.supabase\.co$/.test(s));
  assert.equal(supabase.length, 1, "exactly one Supabase host");
  assert.match(supabase[0], /^https:\/\/[a-z0-9-]+\.supabase\.co$/i, "exact https host, no wildcard");
  assert.equal(src.length, 3, `unexpected connect-src entries: ${src}`);
});

test("CSP: no unsafe-inline, unsafe-eval, wildcards or data/http sources", () => {
  const text = all["Content-Security-Policy"];
  assert.doesNotMatch(text, /unsafe-inline|unsafe-eval/);
  assert.doesNotMatch(text, /(^|\s)\*(\s|;|$)/, "bare * source");
  assert.doesNotMatch(text, /\bhttp:|\bdata:|\bblob:/);
});

test("CSP: locked-down base directives", () => {
  assert.deepEqual(csp["default-src"], ["'self'"]);
  assert.deepEqual(csp["script-src"], ["'self'"]);
  assert.deepEqual(csp["style-src"], ["'self'"]);
  for (const name of ["base-uri", "frame-ancestors", "object-src", "worker-src", "child-src"]) {
    assert.deepEqual(csp[name], ["'none'"], name);
  }
  assert.deepEqual(csp["form-action"], ["'self'"]);
});

test("required security headers are set on /*", () => {
  assert.equal(all["X-Content-Type-Options"], "nosniff");
  assert.equal(all["Referrer-Policy"], "no-referrer");
  assert.equal(all["X-Frame-Options"], "DENY");
  assert.match(all["Permissions-Policy"], /camera=\(\)/);
  assert.match(all["Permissions-Policy"], /microphone=\(\)/);
  assert.match(all["Permissions-Policy"], /geolocation=\(\)/);
});

test("signed-in paths are never cached; static data and vendor are", () => {
  assert.equal(headersFor("/agents/*")["Cache-Control"], "no-store");
  assert.equal(headersFor("/account/*")["Cache-Control"], "no-store");
  assert.match(headersFor("/data/*")["Cache-Control"], /max-age=\d+/);
  assert.match(headersFor("/vendor/*")["Cache-Control"], /max-age=\d+/);
});

test("a second CSP header can't weaken the first (only one CSP in the file)", () => {
  assert.equal((live.match(/^\s*Content-Security-Policy\s*=/gm) ?? []).length, 1);
});

test("publish is public", () => {
  assert.match(live, /^\s*publish\s*=\s*"public"\s*$/m);
});

// The ignore rule: paths after `--` must be what the build reads or ships.
const ignoreLine = live.match(/^\s*ignore\s*=\s*'([^']*)'\s*$/m);

test("ignore rule is enabled and builds on the first deploy or a git error", () => {
  assert.ok(ignoreLine, "ignore rule missing or commented out");
  assert.match(ignoreLine[1], /\[ -n "\$CACHED_COMMIT_REF" \]/);
  assert.match(ignoreLine[1], /\|\| exit 1$/);
});

test("ignore paths include everything that ships and exclude supabase/ and docs", () => {
  const paths = ignoreLine[1].split(" -- ")[1].replace(/\s*\|\|\s*exit 1$/, "").trim().split(/\s+/);
  for (const p of ["public", "netlify.toml", "netlify", "package.json", "package-lock.json", ".npmrc", ".nvmrc", ".claude/agents", ".claude/skills", "knowledge"]) {
    assert.ok(paths.includes(p), `ignore paths must include ${p}`);
  }
  for (const p of paths) {
    assert.ok(!/^supabase/.test(p), "supabase/ is applied by hand, not shipped");
    assert.ok(!/^(docs|test|e2e|README\.md|CLAUDE\.md)/.test(p), `${p} ships nothing`);
  }
});

// Lara: missing /data/exposure files must be a real 404, never an HTML fallback.
test("no redirects or rewrites (no SPA fallback)", () => {
  assert.doesNotMatch(live, /^\[\[redirects\]\]/m);
});

// ---- PR B: functions, build environment and function dependencies ----

// Lines of one [section] of the live (uncommented) file.
function section(name) {
  const m = live.match(new RegExp(`^\\[${name.replace(/[.]/g, "\\.")}\\]\\s*$([\\s\\S]*?)(?=^\\[|(?![\\s\\S]))`, "m"));
  assert.ok(m, `[${name}] missing or commented out`);
  return m[1];
}

test("[functions]: directory, esbuild and bundled agent files", () => {
  const f = section("functions");
  assert.match(f, /^\s*directory\s*=\s*"netlify\/functions"\s*$/m);
  assert.match(f, /^\s*node_bundler\s*=\s*"esbuild"\s*$/m);
  const files = f.match(/included_files\s*=\s*\[([^\]]*)\]/)?.[1].match(/"[^"]+"/g)?.map((s) => s.slice(1, -1));
  assert.deepEqual(files, [".claude/agents/*.md", ".claude/skills/**/*.md", "knowledge/**/*.md", "knowledge/**/*.mjs", "knowledge/**/*.json"]);
  for (const p of files) assert.ok(!p.startsWith("public"), "bundled files must stay outside public/");
});

test("bundled files and ignore rule agree: every included_files root is in the ignore paths", () => {
  const paths = ignoreLine[1].split(" -- ")[1].replace(/\s*\|\|\s*exit 1$/, "").trim().split(/\s+/);
  for (const root of [".claude/agents", ".claude/skills", "knowledge"]) assert.ok(paths.includes(root), root);
});

test("[build.environment]: NODE_ENV=production so the build skips dev dependencies", () => {
  assert.match(section("build.environment"), /^\s*NODE_ENV\s*=\s*"production"\s*$/m);
});

test("netlify.toml holds no secrets and no rate-limit rules (those live in function config)", () => {
  assert.doesNotMatch(live, /ANTHROPIC_API_KEY|GITHUB_TOKEN|JOB_TRIGGER_SECRET|sk-ant-|ghp_|github_pat_/);
  assert.doesNotMatch(live, /rateLimit|rate_limit/i);
});

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const exact = /^\d+\.\d+\.\d+$/;

test("function dependencies are production dependencies with exact versions", () => {
  for (const name of ["@anthropic-ai/sdk", "@netlify/blobs", "@supabase/supabase-js"]) {
    assert.match(pkg.dependencies?.[name] ?? "", exact, `${name} must be an exact version in dependencies`);
    assert.equal(pkg.devDependencies?.[name], undefined, `${name} must not be a devDependency`);
  }
});

test("every dependency and override is pinned exactly, and the lockfile agrees", () => {
  const pinned = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.overrides };
  for (const [name, v] of Object.entries(pinned)) assert.match(v, exact, `${name} not exact: ${v}`);
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    assert.equal(lock.packages[`node_modules/${name}`]?.version, pkg.dependencies?.[name] ?? pkg.devDependencies[name], `${name} lockfile mismatch`);
  }
});

test("supabase-js on the server matches the vendored browser bundle", () => {
  const vendored = readdirSync("public/vendor").find((d) => /^supabase-js-\d/.test(d));
  assert.equal(vendored, `supabase-js-${pkg.dependencies["@supabase/supabase-js"]}`);
});

test(".npmrc keeps ignore-scripts=true", () => {
  assert.match(readFileSync(".npmrc", "utf8"), /^ignore-scripts=true$/m);
});

// Step 13 (Snake): the CSP must allow exactly the Supabase host the browser
// uses, or sign-in is silently blocked in production.
test("CSP Supabase host matches SUPABASE_URL in public/js/config.mjs", async () => {
  const { SUPABASE_URL, isSupabaseConfigured } = await import("../public/js/config.mjs");
  const toml = readFileSync("netlify.toml", "utf8");
  const hosts = toml.match(/https:\/\/[a-z0-9-]+\.supabase\.co\b/g) ?? [];
  if (!isSupabaseConfigured()) return; // placeholders: sign-in is off, nothing to match
  assert.ok(hosts.length > 0, "no Supabase host in the CSP");
  for (const h of hosts) assert.equal(h, SUPABASE_URL);
});
