// Static checks on the Supabase SQL (step 11, D44). They read the files as
// text, so they need no database. The SQL itself was also run end to end in
// PGlite: knowledge/backend-engineer/examples/sql-harness.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS = path.join(ROOT, "supabase", "migrations");
const PROMOTE = path.join(ROOT, "supabase", "manual", "promote-super-admin.sql");

// Drop `-- comments` so the checks look at SQL, not at the explanations.
const stripComments = (sql) => sql.replace(/--[^\n]*/g, "");
const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const sql = Object.fromEntries(
  files.map((f) => [f, stripComments(fs.readFileSync(path.join(MIGRATIONS, f), "utf8"))]),
);
const all = Object.values(sql).join("\n").toLowerCase().replace(/\s+/g, " ");

test("migrations have Supabase-style timestamped names and run in order", () => {
  assert.ok(files.length >= 3);
  for (const f of files) assert.match(f, /^\d{14}_[a-z0-9_]+\.sql$/, f);
  assert.deepEqual(files, [...files].sort());
});

test("every table created has RLS enabled", () => {
  const tables = [...all.matchAll(/create table (?:if not exists )?([a-z_.]+)/g)].map((m) => m[1]);
  assert.ok(tables.includes("public.profiles") && tables.includes("public.saved_stacks"));
  for (const t of tables) {
    assert.ok(all.includes(`alter table ${t} enable row level security`), `${t} has RLS on`);
  }
});

test("profiles: only a select policy, no insert/update/delete policy (D44)", () => {
  const policies = [...all.matchAll(/create policy "[^"]+" on public\.profiles for (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(policies, ["select"]);
  assert.doesNotMatch(all, /on public\.profiles for (insert|update|delete|all)/);
  assert.match(all, /on public\.profiles for select to authenticated using \(\(select auth\.uid\(\)\) = id\)/);
});

test("profiles: write privileges revoked from anon and authenticated (D44)", () => {
  // `revoke all` (not a list) also removes MAINTAIN (Postgres 17+) and any
  // privilege added later; then only SELECT is granted back.
  assert.match(all, /revoke all on table public\.profiles from anon, authenticated;/);
  assert.match(all, /grant select on table public\.profiles to authenticated;/);
  assert.doesNotMatch(all, /grant [^;]*(insert|update|delete|all)[^;]* on table public\.profiles/);
});

test("profiles: role is user or super_admin, default user, linked to auth.users with cascade", () => {
  assert.match(all, /id uuid primary key references auth\.users \(id\) on delete cascade/);
  assert.match(all, /role text not null default 'user' constraint \w+ check \(role in \('user', 'super_admin'\)\)/);
  assert.match(all, /create unique index if not exists \w+ on public\.profiles \(role\) where role = 'super_admin'/);
});

test("sign-up trigger: security definer, empty search_path, literal 'user', no user metadata (D44 F2)", () => {
  const body = all.match(/create or replace function ([a-z_.]+)\(\) returns trigger(.*?)\$\$(.*?)\$\$/);
  assert.ok(body, "trigger function found");
  const [, name, header, code] = body;
  assert.match(header, /security definer/);
  assert.match(header, /set search_path = ''/);
  assert.match(code, /insert into public\.profiles \(id, role\) values \(new\.id, 'user'\)/);
  assert.doesNotMatch(code, /meta_data|metadata|raw_app|new\.raw|role\s*=|coalesce/);
  // Not callable through the API.
  assert.match(all, new RegExp(`revoke all on function ${name.replace(".", "\\.")}\\(\\) from public, anon, authenticated`));
  assert.match(all, new RegExp(`after insert on auth\\.users for each row execute function ${name.replace(".", "\\.")}\\(\\)`));
});

test("no migration reads user metadata anywhere", () => {
  assert.doesNotMatch(all, /raw_user_meta_data|user_metadata/);
});

test("existing auth users are backfilled with the literal role 'user'", () => {
  assert.match(all, /insert into public\.profiles \(id, role\) select u\.id, 'user' from auth\.users as u on conflict \(id\) do nothing/);
});

test("saved_stacks: owner-only policies for all four commands, row cap and size CHECKs (D44 R6)", () => {
  for (const cmd of ["select", "insert", "update", "delete"]) {
    assert.match(all, new RegExp(`on public\\.saved_stacks for ${cmd} to authenticated`), cmd);
  }
  const using = all.match(/on public\.saved_stacks for \w+ to authenticated (using|with check) \(\(select auth\.uid\(\)\) = user_id\)/g);
  assert.equal(using.length, 4);
  assert.match(all, /for update to authenticated using \(\(select auth\.uid\(\)\) = user_id\) with check \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(all, /user_id uuid primary key references auth\.users \(id\) on delete cascade/);
  assert.match(all, /check \(pg_column_size\(vendors\) < 16384 and pg_column_size\(answers\) < 65536\)/);
  assert.match(all, /check \(jsonb_typeof\(vendors\) = 'array' and jsonb_typeof\(answers\) = 'object'\)/);
  assert.match(all, /revoke all on table public\.saved_stacks from anon, authenticated;/);
  assert.match(all, /grant select, insert, update, delete on table public\.saved_stacks to authenticated;/);
  assert.doesNotMatch(all, /grant [^;]*(truncate|all)[^;]* on table public\.saved_stacks/);
  assert.doesNotMatch(all, /on public\.saved_stacks for \w+ to (anon|public)/);
});

test("saved_stacks: content CHECK limits vendors to short strings and answers to codes (docs/08 § 5)", () => {
  assert.match(all, /constraint saved_stacks_content_check check/);
  assert.match(all, /jsonb_array_length\(vendors\) <= 200/);
  assert.match(all, /@ != "yes" && @ != "no" && @ != "unsure"/);
  assert.match(all, /\^\[a-z0-9_-\]\{1,64\}\$/);
  assert.match(all, /before insert or update on public\.saved_stacks for each row execute function private\./);
});

// Every `create [or replace] function`, schema-qualified or not, quoted or
// not. An unqualified name lands in `public`, which the Data API exposes, so
// a missing schema counts as a violation (Snake's F1).
const FUNCTION_RE = /create (?:or replace )?function\s+(?:"?([a-z_][a-z0-9_]*)"?\s*\.\s*)?"?([a-z_][a-z0-9_]*)"?/g;
const functionsIn = (text) =>
  [...text.matchAll(FUNCTION_RE)].map(([, schema, name]) => ({ schema: schema ?? null, name }));
const functionsOutsidePrivate = (text) => functionsIn(text).filter((f) => f.schema !== "private");

test("function check catches unqualified, quoted and public functions", () => {
  const bad = [
    "create function evil() returns void language sql security definer as $$ select 1 $$;",
    'create or replace function "public"."evil"() returns void as $$ select 1 $$;',
    "create function public.evil() returns void as $$ select 1 $$;",
  ];
  for (const s of bad) assert.equal(functionsOutsidePrivate(s).length, 1, s);
  assert.equal(functionsOutsidePrivate('create function "private"."ok"() returns void as $$ select 1 $$;').length, 0);
});

test("functions live only in the private schema; SECURITY DEFINER never outside it", () => {
  const fns = functionsIn(all);
  assert.ok(fns.length >= 1);
  assert.deepEqual(functionsOutsidePrivate(all), [], "every function must be created in private");
  assert.match(all, /revoke all on schema private from public, anon, authenticated/);
  for (const { name } of fns) {
    assert.match(all, new RegExp(`revoke all on function private\\.${name}\\(\\) from public, anon, authenticated`), name);
  }
  // Every "security definer" belongs to a function created in private: split
  // on every create [or replace] function, not only "create or replace".
  const definers = all.split(/create (?:or replace )?function\s+/).slice(1).filter((f) => f.includes("security definer"));
  for (const d of definers) assert.ok(/^"?private"?\s*\./.test(d), "security definer only in private");
  assert.doesNotMatch(all, /grant [^;]* on schema private/);
});

test("migrations never use the secret key, service_role or disable RLS", () => {
  assert.doesNotMatch(all, /service_role|sb_secret_|disable row level security|bypassrls/);
});

test("promote script: placeholder only, no real email or user id (D34)", () => {
  const text = fs.readFileSync(PROMOTE, "utf8");
  assert.equal(text.split("<ADMIN_EMAIL>").length - 1, 1, "placeholder appears exactly once");
  const emails = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || [];
  assert.deepEqual(emails, [], "no email addresses");
  assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, "no UUIDs");
});

test("promote script: refuses non-Google or extra identities and a second super_admin", () => {
  const s = stripComments(fs.readFileSync(PROMOTE, "utf8")).toLowerCase().replace(/\s+/g, " ");
  assert.match(s, /from auth\.identities where user_id = target_id/);
  assert.match(s, /identity_total <> 1 or identity_google <> 1/);
  assert.match(s, /if exists \(select 1 from public\.profiles where role = 'super_admin'\) then raise exception/);
  assert.match(s, /update public\.profiles set role = 'super_admin' where id = target_id/);
  assert.match(s, /select id as super_admin_user_id from public\.profiles where role = 'super_admin'/);
  assert.doesNotMatch(s, /user_metadata|raw_user_meta_data/);
});

test("the promote script is not a migration", () => {
  assert.ok(!files.some((f) => f.includes("promote")));
});

test("nothing under supabase/ contains a project ref, key or personal email", () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(path.join(ROOT, "supabase"))) {
    const t = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(t, /[a-z0-9]{20}\.supabase\.co/, `${f}: project URL`);
    assert.doesNotMatch(t, /sb_(publishable|secret)_[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{20,}/, `${f}: key or JWT`);
    assert.doesNotMatch(t, /@(gmail|googlemail|outlook|hotmail|yahoo|icloud|proton)/i, `${f}: email`);
  }
});

test("saved_stacks filters migration: strict, idempotent, no new policy or grant", () => {
  const f = files.find((x) => x.endsWith("_saved_stacks_filters.sql"));
  assert.ok(f, "migration present");
  const m = sql[f].toLowerCase().replace(/\s+/g, " ");
  assert.match(m, /add column if not exists filters jsonb not null default '\{\}'::jsonb/);
  assert.match(m, /drop constraint if exists saved_stacks_filters_check/);
  assert.match(m, /jsonb_typeof\(filters\) = 'object'/);
  assert.match(m, /pg_column_size\(filters\) < 256/);
  assert.match(m, /@\.key != "sort" && @\.key != "addeddays" && @\.key != "ransomwareonly"/);
  assert.match(m, /in \('"newest"'::jsonb, '"duedate"'::jsonb\)/);
  assert.match(m, /in \('0'::jsonb, '30'::jsonb, '90'::jsonb\)/);
  assert.match(m, /in \('true'::jsonb, 'false'::jsonb\)/);
  assert.doesNotMatch(m, /create policy|grant |create table|security definer/);
});
