// Checks that the site's HTML works with the CSP in netlify.toml.
// The CSP only allows scripts and styles loaded from files on this site,
// so inline <script>/<style> blocks and inline event handlers or style
// attributes would be silently blocked in production. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

// Every .html file under public/, including pages in subfolders
// (public/account/index.html, public/agents/callback/index.html ...).
// Vendored bundles are not pages and hold no HTML.
function htmlFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...htmlFiles(p));
    else if (e.name.endsWith(".html")) out.push(relative("public", p).split("\\").join("/"));
  }
  return out;
}

const pages = htmlFiles("public");

test("public/ has an index.html", () => {
  assert.ok(pages.includes("index.html"));
});

for (const page of pages) {
  const html = readFileSync(`public/${page}`, "utf8");

  test(`${page}: no inline scripts`, () => {
    // <script> tags must have a src; inline code is blocked by script-src 'self'.
    for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
      assert.match(tag, /\bsrc=/i, `inline script: ${tag}`);
    }
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "inline event handler (onclick= etc.)");
  });

  test(`${page}: no inline styles`, () => {
    assert.doesNotMatch(html, /<style\b/i, "inline <style> block");
    assert.doesNotMatch(html, /\sstyle\s*=/i, "inline style= attribute");
  });
}

// D30: no service or web workers. A service worker registered by an
// approved script could otherwise serve its own /agents/ page (D29).
// child-src 'none' covers browsers that don't support worker-src yet.
test("every netlify.toml CSP blocks workers (worker-src and child-src 'none')", () => {
  const toml = readFileSync("netlify.toml", "utf8");
  // Every CSP header line, whatever its quoting, so a second [[headers]] block can't slip past.
  const lines = toml.match(/^\s*Content-Security-Policy\s*=.*$/gim) ?? [];
  const csps = [...toml.matchAll(/^\s*Content-Security-Policy\s*=\s*"([^"]*)"/gim)].map((m) => m[1]);
  assert.ok(csps.length > 0, "no Content-Security-Policy header in netlify.toml");
  assert.equal(csps.length, lines.length, "a CSP header the test can't parse");
  for (const csp of csps) {
    // Browsers match directive names case-insensitively and use the first occurrence.
    const directives = csp.split(";").map((d) => d.trim().split(/\s+/)).filter(([n]) => n);
    for (const name of ["worker-src", "child-src"]) {
      const found = directives.find(([n]) => n.toLowerCase() === name);
      assert.deepEqual(found, [name, "'none'"], `${name} in: ${csp}`);
    }
  }
});

// D44 (R7): nothing from the repo runs in the Netlify build, because the
// build can read every secret. So netlify.toml has no build command.
test("netlify.toml has no build command", () => {
  const toml = readFileSync("netlify.toml", "utf8");
  // An uncommented `command =` line anywhere (any table, any context).
  assert.doesNotMatch(toml, /^\s*command\s*=/m, "a build command would run repo code with every secret");
});

// Account slot (ux-spec § 6.1): the site pages have one slot after the nav and
// no "Account" nav item; the callback page shows the brand only.
for (const page of ["index.html", "how-it-works/index.html", "resources/index.html", "account/index.html"]) {
  test(`${page}: header has the account slot after the nav, head scripts, no Account nav item`, () => {
    const html = readFileSync(`public/${page}`, "utf8");
    assert.equal((html.match(/class="account-slot"/g) ?? []).length, 1);
    assert.ok(html.indexOf("</nav>") < html.indexOf('class="account-slot"'), "slot comes after the nav in the DOM");
    assert.match(html, /<a class="account-slot" href="\/account\/"[^>]*><span class="account-slot__text">Sign in<\/span><\/a>/);
    assert.doesNotMatch(html.match(/<nav[\s\S]*?<\/nav>/)[0], /\/account\//);
    assert.match(html, /<script src="\/js\/account-flag\.js"><\/script>/);
    assert.match(html, /<script type="module" src="\/js\/account-slot-init\.mjs"><\/script>/);
    assert.ok(html.indexOf("account-flag.js") < html.indexOf("</head>"), "flag script is in the head");
    assert.equal(/aria-current="page"[^>]*><span class="account-slot__text"/.test(html), page === "account/index.html");
  });
}

test("callback page: brand only, no nav, no slot, no site CSS", () => {
  const html = readFileSync("public/agents/callback/index.html", "utf8");
  assert.match(html, /<header class="brand"><p>KEV Radar<\/p><\/header>/);
  assert.doesNotMatch(html, /<nav|account-slot|account-flag|account-slot-init|\/css\//);
});
