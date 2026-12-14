// Runs the real migrations and the promote script against PGlite (Postgres
// compiled to WASM) with a small stand-in for Supabase's auth schema, then
// checks the security properties as the anon and authenticated roles.
//
// Not part of `npm test`: PGlite is not a project dependency. To run it,
// install PGlite outside the repo (pinned, scripts off) and pass its folder:
//   cd <scratch dir> && npm install --save-exact --ignore-scripts @electric-sql/pglite@0.6.1
//   node knowledge/backend-engineer/examples/sql-harness.mjs <scratch dir>
// Exit code 0 = every check passed. Last run: 2026-12-14, 30 of 30 passed (incl. the filters migration, run twice).
//
// Limits: the auth schema here is a stub (users, identities, uid()), not
// Supabase's; roles and grants mimic Supabase's defaults. The live project
// is still checked by hand (trigger check, Security Advisor, D18 test).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const dir = process.argv[2];
if (!dir) {
  console.error("usage: node sql-harness.mjs <folder with node_modules/@electric-sql/pglite>");
  process.exit(2);
}
const require = createRequire(path.join(path.resolve(dir), "package.json"));
const { PGlite } = await import(pathToFileURL(require.resolve("@electric-sql/pglite")).href);

const db = new PGlite();
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
};

// --- Stand-in for Supabase: API roles, default grants, auth schema. ---
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role supabase_auth_admin nologin;
  grant usage on schema public to anon, authenticated;
  -- Supabase grants table privileges in public to the API roles by default.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  create schema auth;
  grant usage on schema auth to anon, authenticated, supabase_auth_admin;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    encrypted_password text,
    raw_user_meta_data jsonb default '{}'::jsonb,
    email_confirmed_at timestamptz default now(),
    banned_until timestamptz,
    deleted_at timestamptz,
    is_anonymous boolean default false,
    is_sso_user boolean default false
  );
  create table auth.identities (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users on delete cascade,
    provider text not null,
    identity_data jsonb default '{}'::jsonb
  );
  grant insert, select, delete on auth.users to supabase_auth_admin;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated;
`);

// A user who existed before the migrations (the Google admin in the project).
const admin = (await db.query(
  `insert into auth.users (email, encrypted_password) values ('admin@example.test', '') returning id`,
)).rows[0].id;
await db.query(`insert into auth.identities (user_id, provider, identity_data) values ($1, 'google', '{"email":"admin@example.test"}')`, [admin]);

for (const f of fs.readdirSync(path.join(ROOT, "supabase/migrations")).sort()) {
  await db.exec(read(`supabase/migrations/${f}`));
}
// Idempotent: run every migration again.
for (const f of fs.readdirSync(path.join(ROOT, "supabase/migrations")).sort()) {
  await db.exec(read(`supabase/migrations/${f}`));
}

const as = async (role, uid, sql, params = []) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${role};`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role;");
  }
};
const rejects = async (p, re) => assert.rejects(p, re);

// Sign-up as Supabase Auth would do it, with hostile metadata.
await db.exec("set role supabase_auth_admin;");
const mallory = (await db.query(
  `insert into auth.users (email, encrypted_password, raw_user_meta_data)
   values ('mallory@example.test', 'x', '{"role":"super_admin"}') returning id`,
)).rows[0].id;
await db.exec("reset role;");
await db.query(`insert into auth.identities (user_id, provider) values ($1, 'email')`, [mallory]);

await check("backfill gave the pre-existing admin a 'user' row", async () => {
  const r = await db.query(`select role from public.profiles where id = $1`, [admin]);
  assert.equal(r.rows[0].role, "user");
});
await check("sign-up with role=super_admin metadata still gets 'user'", async () => {
  const r = await db.query(`select role from public.profiles where id = $1`, [mallory]);
  assert.equal(r.rows[0].role, "user");
});
await check("user reads only their own profile", async () => {
  const r = await as("authenticated", mallory, `select id from public.profiles`);
  assert.deepEqual(r.rows.map((x) => x.id), [mallory]);
});
await check("anon reads no profiles (privilege revoked)", async () => {
  await rejects(as("anon", null, `select * from public.profiles`), /permission denied/);
});
await check("user can't update their role", async () => {
  await rejects(as("authenticated", mallory, `update public.profiles set role = 'super_admin' where id = '${mallory}'`), /permission denied/);
});
await check("user can't insert or delete profiles", async () => {
  await rejects(as("authenticated", mallory, `insert into public.profiles (id, role) values (gen_random_uuid(), 'super_admin')`), /permission denied/);
  await rejects(as("authenticated", mallory, `delete from public.profiles`), /permission denied/);
});
await check("no leftover privileges (incl. MAINTAIN) for the API roles", async () => {
  const r = await db.query(`select
    has_table_privilege('authenticated','public.profiles','MAINTAIN') as a,
    has_table_privilege('authenticated','public.saved_stacks','MAINTAIN') as b,
    has_table_privilege('authenticated','public.profiles','UPDATE') as c,
    has_table_privilege('anon','public.saved_stacks','SELECT') as d,
    has_table_privilege('anon','public.profiles','SELECT') as e`);
  assert.deepEqual(Object.values(r.rows[0]), [false, false, false, false, false]);
});
await check("API roles can't execute the trigger function", async () => {
  await rejects(as("authenticated", mallory, `select private.handle_new_user()`), /permission denied|trigger functions can only be called/);
});

// saved_stacks
await check("owner can insert, read and update their own row", async () => {
  await as("authenticated", mallory, `insert into public.saved_stacks (user_id, vendors) values ('${mallory}', '["Microsoft"]')`);
  await as("authenticated", mallory, `update public.saved_stacks set answers = '{"q1":"yes"}' where user_id = '${mallory}'`);
  const r = await as("authenticated", mallory, `select vendors, answers from public.saved_stacks`);
  assert.equal(r.rows.length, 1);
});
await check("one row per user (row cap)", async () => {
  await rejects(as("authenticated", mallory, `insert into public.saved_stacks (user_id) values ('${mallory}')`), /duplicate key/);
});
await check("can't write a row for someone else", async () => {
  await rejects(as("authenticated", mallory, `insert into public.saved_stacks (user_id) values ('${admin}')`), /row-level security/);
});
await check("can't move own row to someone else", async () => {
  await rejects(as("authenticated", mallory, `update public.saved_stacks set user_id = '${admin}' where user_id = '${mallory}'`), /row-level security/);
});
await check("other users and anon see nothing", async () => {
  const r = await as("authenticated", admin, `select * from public.saved_stacks`);
  assert.equal(r.rows.length, 0);
  const d = await as("authenticated", admin, `delete from public.saved_stacks where user_id = '${mallory}'`);
  assert.equal(d.affectedRows ?? 0, 0);
  await rejects(as("anon", null, `select * from public.saved_stacks`), /permission denied/);
});
await check("size and shape CHECKs", async () => {
  const big = JSON.stringify(Array.from({ length: 200 }, (_, i) => `vendor-${i}-`.padEnd(110, "x")));
  await rejects(as("authenticated", mallory, `update public.saved_stacks set vendors = $1::jsonb where user_id = '${mallory}'`, [big]), /saved_stacks_size_check/);
  await rejects(as("authenticated", mallory, `update public.saved_stacks set vendors = '{}' where user_id = '${mallory}'`), /saved_stacks_(shape|content)_check/);
});
await check("content CHECK: names and answer codes only", async () => {
  const set = (col, v) => as("authenticated", mallory, `update public.saved_stacks set ${col} = $1::jsonb where user_id = '${mallory}'`, [v]);
  await set("vendors", JSON.stringify(["Microsoft", "Fortinet / FortiOS", "Ivanti"]));
  await set("answers", JSON.stringify({ "cve-2024-1234-q1": "yes", q2: "no", q3: "unsure" }));
  for (const bad of [[42], [{ x: 1 }], [""], ["a".repeat(121)], ["tab\there"], Array(201).fill("v")]) {
    await rejects(set("vendors", JSON.stringify(bad)), /saved_stacks_content_check/, JSON.stringify(bad).slice(0, 40));
  }
  for (const bad of [{ q1: "<img src=x onerror=alert(1)> Acme" }, { q1: 1 }, { q1: { n: 1 } }, { "Bad Key": "yes" }, { ["k".repeat(65)]: "no" }]) {
    await rejects(set("answers", JSON.stringify(bad)), /saved_stacks_content_check/);
  }
});
await check("filters CHECK: fixed keys and values only (migration 4)", async () => {
  const set = (v) => as("authenticated", mallory, `update public.saved_stacks set filters = $1::jsonb where user_id = '${mallory}'`, [v]);
  for (const ok of [{}, { sort: "dueDate" }, { sort: "newest", addedDays: 90, ransomwareOnly: true }, { addedDays: 0, ransomwareOnly: false }]) {
    await set(JSON.stringify(ok));
  }
  for (const bad of [[], "x", 5, { sort: "oldest" }, { sort: null }, { sort: 1 }, { addedDays: 7 }, { addedDays: "30" },
    { ransomwareOnly: "true" }, { ransomwareOnly: null }, { vendor: "Acme" }, { note: "free text" },
    { sort: "newest", pad: "x".repeat(300) }]) {
    await rejects(set(JSON.stringify(bad)), /saved_stacks_filters_check/, JSON.stringify(bad).slice(0, 40));
  }
  await rejects(as("authenticated", mallory, `update public.saved_stacks set filters = null where user_id = '${mallory}'`), /not-null|null value/);
});
await check("filters: another user can't read or change them", async () => {
  const r = await as("authenticated", admin, `select filters from public.saved_stacks`);
  assert.equal(r.rows.length, 0);
  const u = await as("authenticated", admin, `update public.saved_stacks set filters = '{}' where user_id = '${mallory}'`);
  assert.equal(u.affectedRows ?? 0, 0);
});
await check("updated_at is set by the database, not the client", async () => {
  await as("authenticated", mallory, `update public.saved_stacks set updated_at = '1970-01-01' where user_id = '${mallory}'`);
  const r = await db.query(`select updated_at > now() - interval '1 minute' as fresh from public.saved_stacks where user_id = $1`, [mallory]);
  assert.equal(r.rows[0].fresh, true);
});
await check("no TRUNCATE for authenticated", async () => {
  await rejects(as("authenticated", mallory, `truncate public.saved_stacks`), /permission denied/);
});
await check("owner can delete their row", async () => {
  await as("authenticated", mallory, `delete from public.saved_stacks where user_id = '${mallory}'`);
  const r = await db.query(`select count(*)::int as n from public.saved_stacks`);
  assert.equal(r.rows[0].n, 0);
});

// Promote script, with the placeholder replaced as the owner would.
const promote = read("supabase/manual/promote-super-admin.sql");
const fill = (email) => promote.replace("<ADMIN_EMAIL>", email);

await check("promote refuses the unfilled placeholder", async () => {
  await rejects(db.exec(promote), /Fill in the admin/);
});
await check("promote refuses an account with an email identity", async () => {
  await rejects(db.exec(fill("mallory@example.test")), /Refused \(D34\)/);
});
await check("promote refuses a Google account that also has a second identity", async () => {
  await db.query(`insert into auth.identities (user_id, provider) values ($1, 'email')`, [admin]);
  await rejects(db.exec(fill("admin@example.test")), /exactly one identity/);
  await db.query(`delete from auth.identities where user_id = $1 and provider = 'email'`, [admin]);
});
await check("promote refuses unconfirmed, banned or anonymous accounts", async () => {
  for (const [col, val] of [["email_confirmed_at", "null"], ["banned_until", "now() + interval '1 day'"], ["is_anonymous", "true"], ["is_sso_user", "true"]]) {
    const saved = (await db.query(`select ${col} as v from auth.users where id = $1`, [admin])).rows[0].v;
    await db.query(`update auth.users set ${col} = ${val} where id = $1`, [admin]);
    await rejects(db.exec(fill("admin@example.test")), /unconfirmed, banned/, col);
    await db.query(`update auth.users set ${col} = $2 where id = $1`, [admin, saved]);
  }
});
await check("promote refuses when the Google identity's email differs", async () => {
  await db.query(`update auth.identities set identity_data = '{"email":"other@example.test"}' where user_id = $1`, [admin]);
  await rejects(db.exec(fill("admin@example.test")), /does not match/);
  await db.query(`update auth.identities set identity_data = '{"email":"admin@example.test"}' where user_id = $1`, [admin]);
});
await check("promote refuses an unknown email", async () => {
  await rejects(db.exec(fill("nobody@example.test")), /found 0/);
});
await check("promote works for the Google-only admin and returns its id", async () => {
  const res = await db.exec(fill("Admin@Example.test"));
  const last = res.at(-1).rows;
  assert.deepEqual(last.map((x) => x.super_admin_user_id), [admin]);
});
await check("promote refuses a second run (one super_admin only)", async () => {
  await rejects(db.exec(fill("admin@example.test")), /already exists/);
});
await check("unique index blocks a second super_admin even by hand", async () => {
  await rejects(db.query(`update public.profiles set role = 'super_admin' where id = $1`, [mallory]), /profiles_one_super_admin/);
});
await check("deleting the auth user cascades to profiles", async () => {
  await db.query(`delete from auth.users where id = $1`, [mallory]);
  const r = await db.query(`select count(*)::int as n from public.profiles where id = $1`, [mallory]);
  assert.equal(r.rows[0].n, 0);
});

console.log(`\n${passed} checks passed`);
