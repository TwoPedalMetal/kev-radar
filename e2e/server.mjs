// Tiny static server for public/ used by the Playwright tests (never in the
// Netlify build). It sends the security headers from netlify.toml, so a CSP
// violation shows up in a test the way it would in production.
//
// Run by hand: node e2e/server.mjs [port]
import { createServer } from "node:http";
import { readFileSync, statSync, existsSync } from "node:fs";
import { resolve, join, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PUBLIC = join(ROOT, "public");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

// Minimal netlify.toml reader: every [[headers]] block as { for, values }.
export function parseHeaderRules(toml) {
  const rules = [];
  let cur = null;
  let inValues = false;
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("#") || !line) continue;
    if (line === "[[headers]]") { cur = { for: "", values: {} }; rules.push(cur); inValues = false; continue; }
    if (line === "[headers.values]") { inValues = true; continue; }
    if (line.startsWith("[")) { cur = null; inValues = false; continue; }
    if (!cur) continue;
    const m = /^([A-Za-z0-9_-]+)\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/.exec(line);
    if (!m) continue;
    if (!inValues && m[1] === "for") cur.for = m[2];
    else if (inValues) cur.values[m[1]] = m[2];
  }
  return rules;
}

// Netlify "for" patterns used here: "/*" or "/prefix/*".
function matches(pattern, path) {
  if (pattern === "/*") return true;
  if (pattern.endsWith("/*")) return path.startsWith(pattern.slice(0, -1));
  return pattern === path;
}

export function headersFor(rules, path) {
  const out = {};
  for (const r of rules) if (matches(r.for, path)) Object.assign(out, r.values);
  return out;
}

export function createStaticServer() {
  const rules = parseHeaderRules(readFileSync(join(ROOT, "netlify.toml"), "utf8"));
  return createServer((req, res) => {
    let path;
    try { path = decodeURIComponent(new URL(req.url, "http://x").pathname); }
    catch { res.writeHead(400).end("bad request"); return; }
    if (path.includes("\0")) { res.writeHead(400).end("bad request"); return; }
    let file = resolve(PUBLIC, "." + path);
    if (file !== PUBLIC && !file.startsWith(PUBLIC + sep)) { res.writeHead(403).end("forbidden"); return; }
    if (existsSync(file) && statSync(file).isDirectory()) {
      // Like Netlify: /dir redirects to /dir/, /dir/ serves index.html.
      if (!path.endsWith("/")) { res.writeHead(301, { Location: path + "/" }).end(); return; }
      file = join(file, "index.html");
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("not found");
      return;
    }
    const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { ...headersFor(rules, path), "Content-Type": type });
    res.end(readFileSync(file));
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.argv[2] ?? process.env.E2E_PORT ?? 4173);
  createStaticServer().listen(port, "127.0.0.1", () => console.log(`serving public/ on http://127.0.0.1:${port}`));
}
