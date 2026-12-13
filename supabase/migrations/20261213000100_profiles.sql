-- KEV Radar migration 1 of 3: profiles (one row per user, holds the role).
-- Run in the Supabase SQL Editor, in file-name order. Safe to run again.
-- Decisions: D16, D19, D34, D44 (docs/decision-log.md); design in
-- docs/05-supabase-auth.md § 3-4 and docs/09-auth-check.md.

-- To change the schema later, add a new migration with `alter table`; never
-- edit this file: `create table if not exists` skips an existing table, so
-- an edit here would silently not reach the live database.

-- The role lives here (D44: profiles.role, no JWT hook). Functions read it on
-- every request with the caller's own token (D19), so users must be able to
-- read their own row and nothing else, and must never be able to change it.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user'
    constraint profiles_role_check check (role in ('user', 'super_admin')),
  created_at timestamptz not null default now()
);

comment on table public.profiles is
  'One row per auth user, created by the sign-up trigger with role user. super_admin is set only by hand (supabase/manual/promote-super-admin.sql).';

-- At most one super_admin, enforced by the database, not just by the promote
-- script: a second promotion fails with a unique violation.
create unique index if not exists profiles_one_super_admin
  on public.profiles (role) where role = 'super_admin';

-- RLS on. With RLS on and no matching policy, the Data API returns nothing.
alter table public.profiles enable row level security;

-- The only policy: a signed-in user reads their own row. `(select auth.uid())`
-- is evaluated once per query (Supabase RLS performance guidance), and
-- `to authenticated` keeps anon out even before the revokes below.
drop policy if exists "profiles: read own row" on public.profiles;
create policy "profiles: read own row" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

-- Deliberately NO insert, update or delete policy (D44 F2): a user can never
-- create a row, change a role or delete their row through the API.
-- Defence in depth: also remove every table privilege Supabase grants to the
-- API roles by default, so even a policy added by mistake later is not enough
-- on its own. `revoke all` (not a hand-written list) also removes privileges
-- newer Postgres versions add, such as MAINTAIN (Postgres 17+). Then grant
-- back only what is needed: anon gets nothing, authenticated only SELECT.
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
