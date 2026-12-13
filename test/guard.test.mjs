// Tests for the Agents-page guard netlify/lib/auth.mjs (docs/09 § 3, § 5a, § 6).
// A fake Supabase client stands in for supabase-js: no network, no package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, dirname, basename, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { requireSuperAdmin, parseBearer, readConfig, safeEqual } from "../netlify/lib/auth.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ADMIN = "1a2b3c4d-1111-4abc-8def-0123456789ab";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl";
const ENV = Object.freeze({
  SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TESTONLY_notarealkey",
  SUPER_ADMIN_USER_ID: ADMIN,
});
const PROD = Object.freeze({ deploy: { context: "production" } });
const google = { provider: "google" };
const email = { provider: "email" };
const adminUser = (over = {}) => ({
  id: ADMIN,
  identities: [google],
  app_metadata: { provider: "google" },
  ...over,
});

const req = (authorization) =>
  new Request("https://example.test/api/agents", {
    headers: authorization === undefined ? {} : { authorization },
  });

// Fake supabase-js. Records every call; getSession/getClaims throw so a
// regression to them fails loudly.
function fakeSupabase({
  getUser = async () => ({ data: { user: adminUser() }, error: null }),
  role = async () => ({ data: { role: "super_admin" }, error: null }),
} = {}) {
  const calls = { create: [], getUser: [], from: [], eq: [], maybeSingle: 0 };
  const createClient = (url, key, options) => {
    calls.create.push({ url, key, options });
    return {
      auth: {
        getUser: (jwt) => {
          calls.getUser.push(jwt);
          return getUser(jwt);
        },
        getSession: () => {
          throw new Error("getSession must not be used on the server");
        },
        getClaims: () => {
          throw new Error("getClaims must not be used");
        },
      },
      from: (table) => {
        calls.from.push(table);
        return {
          select: (cols) => {
            assert.equal(cols, "role");
            return {
              eq: (col, val) => {
                calls.eq.push([col, val]);
                return {
                  maybeSingle: () => {
                    calls.maybeSingle++;
                    return role(val);
                  },
                  single: () => {
                    throw new Error("use maybeSingle(), not single()");
                  },
                };
              },
            };
          },
        };
      },
    };
  };
  return { createClient, calls };
}

// "in" checks, not defaults: passing undefined must mean "absent".
async function run(opts = {}) {
  const header = "header" in opts ? opts.header : `Bearer ${TOKEN}`;
  const env = "env" in opts ? opts.env : ENV;
  const context = "context" in opts ? opts.context : PROD;
  const fake = opts.fake ?? fakeSupabase();
  const { timeoutMs } = opts;
  const logs = [];
  const out = await requireSuperAdmin(req(header), {
    env,
    context,
    createClient: fake.createClient,
    log: (m) => logs.push(m),
    ...(timeoutMs ? { timeoutMs } : {}),
  });
  return { out, logs, calls: fake.calls };
}

async function expectDeny(result, status) {
  const { out, logs } = result;
  assert.equal(out.ok, false, "must deny");
  assert.ok(out.response instanceof Response);
  assert.equal(out.response.status, status);
  assert.equal(out.response.headers.get("cache-control"), "no-store");
  const text = await out.response.text();
  const body = JSON.parse(text);
  assert.deepEqual(Object.keys(body), ["error"]);
  // Generic: nothing about the token, ids or which check failed.
  for (const s of [TOKEN, ADMIN, OTHER, "role", "identit", "google", "production"]) {
    assert.ok(!text.toLowerCase().includes(s.toLowerCase()), `body leaks ${s}`);
  }
  for (const line of logs) assert.ok(!line.includes(TOKEN), "token in logs");
  return body;
}

// ---- happy path -----------------------------------------------------------

test("happy path: super_admin, right id, one Google identity -> ok with user", async () => {
  const { out, calls } = await run();
  assert.equal(out.ok, true);
  assert.equal(out.user.id, ADMIN);
  assert.equal(calls.create.length, 1);
  const [{ url, key, options }] = calls.create;
  assert.equal(url, ENV.SUPABASE_URL);
  assert.equal(key, ENV.SUPABASE_PUBLISHABLE_KEY);
  assert.deepEqual(options.auth, { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false });
  assert.equal(options.global.headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(calls.getUser, [TOKEN]);
  assert.deepEqual(calls.from, ["profiles"]);
  assert.deepEqual(calls.eq, [["id", ADMIN]]);
  assert.equal(calls.maybeSingle, 1);
});

test("same 401 body for every token failure (one generic message)", async () => {
  const a = await expectDeny(await run({ header: undefined }), 401);
  const b = await expectDeny(
    await run({ fake: fakeSupabase({ getUser: async () => ({ data: { user: null }, error: { status: 401 } }) }) }),
    401,
  );
  assert.deepEqual(a, b);
});

// ---- 1. production gate ----------------------------------------------------

test("not production -> 503 before anything else", async () => {
  for (const context of [
    undefined,
    {},
    { deploy: {} },
    { deploy: { context: "deploy-preview" } },
    { deploy: { context: "branch-deploy" } },
    { deploy: { context: "dev" } },
    { deploy: { context: "Production" } },
  ]) {
    const r = await run({ context, header: undefined, env: {} });
    await expectDeny(r, 503);
    assert.equal(r.calls.create.length, 0);
  }
});

test("process.env.CONTEXT does not stand in for the request context (D6)", async () => {
  const r = await run({ context: undefined, env: { ...ENV, CONTEXT: "production" } });
  await expectDeny(r, 503);
});

// ---- 2. configuration -----------------------------------------------------

test("each env var missing or malformed -> 503, before the token check", async () => {
  const bad = {
    SUPABASE_URL: [undefined, "", "http://abc.supabase.co", "https://u:p@abc.supabase.co", "https://abc.supabase.co/rest/v1", "https://abc.supabase.co/?x=1", "not a url"],
    SUPABASE_PUBLISHABLE_KEY: [undefined, "", "sb_secret_abcdefghijkl", "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig", "sb_publishable_", "anon"],
    SUPER_ADMIN_USER_ID: [undefined, "", ADMIN.toUpperCase(), "not-a-uuid", ` ${ADMIN}`, `${ADMIN}\n`],
  };
  for (const [name, values] of Object.entries(bad)) {
    for (const v of values) {
      const env = { ...ENV, [name]: v };
      if (v === undefined) delete env[name];
      const r = await run({ env, header: undefined });
      await expectDeny(r, 503);
      assert.equal(r.calls.create.length, 0, `${name}=${v} reached Supabase`);
    }
  }
});

test("a secret key is refused even when everything else is right (D44)", async () => {
  const r = await run({ env: { ...ENV, SUPABASE_PUBLISHABLE_KEY: "sb_secret_0123456789abcdef" } });
  await expectDeny(r, 503);
  assert.equal(r.calls.getUser.length, 0);
});

test("readConfig accepts the good config and a trailing slash", () => {
  assert.deepEqual(readConfig(ENV), { url: ENV.SUPABASE_URL, key: ENV.SUPABASE_PUBLISHABLE_KEY, adminId: ADMIN });
  assert.equal(readConfig({ ...ENV, SUPABASE_URL: ENV.SUPABASE_URL + "/" }).url, ENV.SUPABASE_URL);
  assert.equal(readConfig(undefined), null);
});

// ---- 3. bearer token ------------------------------------------------------

test("missing or malformed Authorization -> 401, no Supabase call", async () => {
  for (const header of [
    undefined,
    "",
    TOKEN,
    `bearer ${TOKEN}`,
    `Bearer  ${TOKEN}`,
    `Basic ${TOKEN}`,
    "Bearer a.b",
    "Bearer a.b.c.d",
    "Bearer a..c",
    "Bearer a+b.c/d.e=",
    `Bearer ${"a".repeat(4097)}.b.c`,
    `Bearer ${TOKEN}, Bearer ${TOKEN}`,
  ]) {
    const r = await run({ header });
    await expectDeny(r, 401);
    assert.equal(r.calls.create.length, 0, `header ${String(header).slice(0, 30)} reached Supabase`);
  }
});

test("parseBearer returns the token only for the strict shape", () => {
  assert.equal(parseBearer(`Bearer ${TOKEN}`), TOKEN);
  assert.equal(parseBearer(null), null);
  assert.equal(parseBearer(42), null);
});

// ---- 4. getUser -----------------------------------------------------------

test("getUser refuses the token (400/401/403/404) -> 401", async () => {
  for (const status of [400, 401, 403, 404]) {
    const fake = fakeSupabase({ getUser: async () => ({ data: { user: null }, error: { status, message: "x" } }) });
    const r = await run({ fake });
    await expectDeny(r, 401);
    assert.equal(r.calls.from.length, 0, "role read after a refused token");
  }
});

test("getUser no user and no error -> 401", async () => {
  for (const data of [{ user: null }, {}, null, { user: { id: 5 } }]) {
    await expectDeny(await run({ fake: fakeSupabase({ getUser: async () => ({ data, error: null }) }) }), 401);
  }
});

test("getUser unreachable, 5xx, 429, 408, status 0 or missing -> 503 (never 401, never ok)", async () => {
  for (const error of [{ status: 0 }, {}, { status: "500" }, { status: 408 }, { status: 429 }, { status: 500 }, { status: 503 }]) {
    const r = await run({ fake: fakeSupabase({ getUser: async () => ({ data: { user: adminUser() }, error }) }) });
    await expectDeny(r, 503);
    assert.equal(r.calls.from.length, 0);
  }
  await expectDeny(await run({ fake: fakeSupabase({ getUser: async () => { throw new TypeError("fetch failed"); } }) }), 503);
});

test("getUser that hangs -> 503 after the deadline", async () => {
  const fake = fakeSupabase({ getUser: () => new Promise(() => {}) });
  await expectDeny(await run({ fake, timeoutMs: 20 }), 503);
});

test("createClient that throws -> 503", async () => {
  const r = await run({ fake: { createClient: () => { throw new Error("boom"); }, calls: {} } });
  await expectDeny(r, 503);
});

// ---- 5. role --------------------------------------------------------------

test("role read error -> 503, never treated as no row", async () => {
  for (const role of [
    async () => ({ data: null, error: { code: "PGRST116", message: "x" } }),
    async () => ({ data: { role: "super_admin" }, error: { message: "x" } }),
    async () => { throw new TypeError("fetch failed"); },
    async () => undefined,
    () => new Promise(() => {}),
  ]) {
    await expectDeny(await run({ fake: fakeSupabase({ role }), timeoutMs: 20 }), 503);
  }
});

test("no profiles row -> 403", async () => {
  await expectDeny(await run({ fake: fakeSupabase({ role: async () => ({ data: null, error: null }) }) }), 403);
});

test("role user, missing, or look-alike -> 403", async () => {
  for (const value of ["user", "", null, undefined, "Super_Admin", "super_admin ", ["super_admin"], 1]) {
    await expectDeny(await run({ fake: fakeSupabase({ role: async () => ({ data: { role: value }, error: null }) }) }), 403);
  }
});

test("role comes from profiles, never metadata", async () => {
  const user = adminUser({ user_metadata: { role: "super_admin" }, app_metadata: { role: "super_admin", provider: "google" } });
  const fake = fakeSupabase({
    getUser: async () => ({ data: { user }, error: null }),
    role: async () => ({ data: { role: "user" }, error: null }),
  });
  await expectDeny(await run({ fake }), 403);
});

// ---- 6. admin id ----------------------------------------------------------

test("super_admin with a different user.id -> 403", async () => {
  const fake = fakeSupabase({ getUser: async () => ({ data: { user: adminUser({ id: OTHER }) }, error: null }) });
  const r = await run({ fake });
  await expectDeny(r, 403);
  assert.deepEqual(r.calls.eq, [["id", OTHER]], "role read for the caller, not the configured admin");
});

// ---- 7. identities --------------------------------------------------------

test("identities not exactly one Google identity -> 403", async () => {
  for (const identities of [
    [google, email],
    [email, google],
    [email],
    [],
    undefined,
    null,
    "google",
    [null],
    [{ provider: "Google" }],
    [google, google],
  ]) {
    const user = adminUser({ identities, app_metadata: { provider: "google" } });
    if (identities === undefined) delete user.identities;
    const fake = fakeSupabase({ getUser: async () => ({ data: { user }, error: null }) });
    await expectDeny(await run({ fake }), 403);
  }
});

// ---- order ----------------------------------------------------------------

test("first failure wins: each earlier check masks every later one", async () => {
  const worst = fakeSupabase({
    getUser: async () => ({ data: { user: adminUser({ id: OTHER, identities: [email] }) }, error: null }),
    role: async () => ({ data: { role: "user" }, error: null }),
  });
  // Every later check would fail too; the status shows which one ran first.
  await expectDeny(await run({ context: undefined, env: {}, header: "x", fake: worst }), 503);
  await expectDeny(await run({ env: {}, header: "x", fake: worst }), 503);
  await expectDeny(await run({ header: "x", fake: worst }), 401);
  await expectDeny(
    await run({ fake: fakeSupabase({ getUser: async () => ({ data: null, error: { status: 401 } }), role: async () => { throw new Error(); } }) }),
    401,
  );
  // role read failing (503) wins over wrong id and wrong identities (403)
  await expectDeny(
    await run({
      fake: fakeSupabase({
        getUser: async () => ({ data: { user: adminUser({ id: OTHER, identities: [email] }) }, error: null }),
        role: async () => ({ data: null, error: { message: "down" } }),
      }),
    }),
    503,
  );
  await expectDeny(await run({ fake: worst }), 403);
});

test("two requests in a row: each checked with its own token and a new client", async () => {
  const T2 = "aaa.bbb.ccc";
  const fake = fakeSupabase({
    getUser: async (jwt) =>
      jwt === TOKEN
        ? { data: { user: adminUser() }, error: null }
        : { data: { user: null }, error: { status: 401 } },
  });
  const first = await run({ fake });
  assert.equal(first.out.ok, true);
  const second = await run({ fake, header: `Bearer ${T2}` });
  await expectDeny(second, 401);
  assert.deepEqual(fake.calls.getUser, [TOKEN, T2]);
  assert.equal(fake.calls.create.length, 2);
  assert.equal(fake.calls.create[1].options.global.headers.Authorization, `Bearer ${T2}`);
});

test("safeEqual is exact", () => {
  assert.equal(safeEqual(ADMIN, ADMIN), true);
  assert.equal(safeEqual(ADMIN, OTHER), false);
  assert.equal(safeEqual(ADMIN, ADMIN + "x"), false);
  assert.equal(safeEqual(undefined, undefined), false);
});

// ---- static checks on the guard itself -------------------------------------

test("guard source: no getSession/getClaims calls, no secret key use, no module-scope client", async () => {
  const src = await readFile(join(ROOT, "netlify/lib/auth.mjs"), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.doesNotMatch(code, /getSession\s*\(|getClaims\s*\(/);
  assert.doesNotMatch(code, /service_role|SUPABASE_SECRET|SECRET_KEY/i);
  assert.doesNotMatch(code, /^(?:const|let|var)\s+\w+\s*=\s*(?:await\s+)?(?:make|createClient)\s*\(/m);
  assert.doesNotMatch(code, /user_metadata|app_metadata/);
});

// ---- every function uses the guard ---------------------------------------

const FN_DIR = join(ROOT, "netlify", "functions");
const CODE_EXT = new Set([".mjs", ".js", ".mts", ".ts", ".cjs"]);

async function functionEntries() {
  let names;
  try {
    names = await readdir(FN_DIR);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
  const out = [];
  for (const name of names) {
    const p = join(FN_DIR, name);
    const s = await stat(p);
    if (s.isFile() && CODE_EXT.has(extname(name))) out.push({ name: basename(name, extname(name)), path: p });
    if (s.isDirectory()) {
      for (const f of await readdir(p)) {
        const stem = basename(f, extname(f));
        if (CODE_EXT.has(extname(f)) && (stem === name || stem === "index")) out.push({ name, path: join(p, f) });
      }
    }
  }
  return out;
}

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
const stripImports = (s) => s.replace(/^\s*import[\s\S]*?from\s*["'][^"']+["'];?/gm, "").replace(/^\s*import\s*["'][^"']+["'];?/gm, "");
// Anything that touches Blobs, Claude or GitHub, or the network.
const WORK_RE = /getStore\s*\(|getDeployStore\s*\(|\.setJSON\s*\(|\.set\s*\(|anthropic|api\.github\.com|octokit|\bfetch\s*\(/i;

test("every function imports and calls the guard before any work (background: HMAC check instead)", async () => {
  const entries = await functionEntries(); // vacuous pass while the folder is empty
  for (const { name, path } of entries) {
    const src = stripComments(await readFile(path, "utf8"));
    const body = stripImports(src);
    const background = /-background$/.test(name) || /background\s*:\s*true/.test(src);
    if (background) {
      // docs/06 § 5 (D32, F1): no user token reaches a background function.
      assert.match(src, /deploy\??\.context/, `${name}: production check`);
      assert.match(src, /JOB_TRIGGER_SECRET/, `${name}: trigger secret`);
      assert.match(src, /createHmac\s*\(\s*["']sha256["']/, `${name}: HMAC-SHA256`);
      const tse = body.search(/timingSafeEqual\s*\(/);
      assert.ok(tse >= 0, `${name}: timingSafeEqual`);
      const firstWork = body.search(/anthropic|api\.github\.com|\.setJSON\s*\(|\.set\s*\(/i);
      assert.ok(firstWork === -1 || tse < firstWork, `${name}: signature check must come before any write or Claude call`);
      continue;
    }
    assert.match(
      src,
      /import\s*\{[^}]*\brequireSuperAdmin\b[^}]*\}\s*from\s*["'](?:\.\.\/)+lib\/auth\.mjs["']/,
      `${name}: must import requireSuperAdmin from netlify/lib/auth.mjs`,
    );
    const m = /const\s+(\w+)\s*=\s*await\s+requireSuperAdmin\s*\(/.exec(body);
    assert.ok(m, `${name}: must call "const g = await requireSuperAdmin(req, { context })"`);
    const checked = new RegExp(`if\\s*\\(\\s*!\\s*${m[1]}\\.ok\\s*\\)\\s*\\{?\\s*return\\s+${m[1]}\\.response`);
    assert.match(body, checked, `${name}: must return ${m[1]}.response when !${m[1]}.ok`);
    assert.match(body.slice(m.index, m.index + 300), /\bcontext\b/, `${name}: must pass the Netlify context to the guard`);
    const firstWork = body.search(WORK_RE);
    assert.ok(firstWork === -1 || m.index < firstWork, `${name}: guard must run before any Blobs, Claude, GitHub or fetch use`);
  }
});
