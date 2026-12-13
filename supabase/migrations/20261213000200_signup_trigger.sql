-- KEV Radar migration 2 of 3: sign-up trigger that creates the profile row.
-- Run after 20261213000100_profiles.sql. Safe to run again.
-- Decision D44 F2 (docs/decision-log.md).

-- The function lives in a private schema that the Data API does not expose,
-- so it can never be called as an RPC. Nobody but the owner may use it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- SECURITY DEFINER: runs as its owner, because the role that inserts into
-- auth.users during sign-up (Supabase Auth) has no rights on public.profiles.
-- `set search_path = ''` stops a hijacked search_path from redirecting the
-- insert, so every name below is schema-qualified.
--
-- It inserts the LITERAL role 'user' and never reads raw_user_meta_data /
-- user_metadata: the person signing up controls that field
-- (options.data.role = 'super_admin'), so reading it would be a role
-- escalation (D44 F2). Keep it this way; test/supabase-migrations.test.mjs
-- fails if the function mentions user metadata.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role)
  values (new.id, 'user')
  on conflict (id) do nothing;
  return new;
end;
$$;

comment on function private.handle_new_user() is
  'Creates public.profiles with the literal role user for every new auth user. Never reads user metadata (D44).';

-- Only the trigger calls it. EXECUTE is checked when the trigger is created
-- (by the owner), not when it fires, so revoking it from everyone else is safe.
revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Backfill: users created before this trigger existed (the Google admin
-- account already exists) get a 'user' row too. Promotion is a separate,
-- manual step (supabase/manual/promote-super-admin.sql).
insert into public.profiles (id, role)
select u.id, 'user'
from auth.users as u
on conflict (id) do nothing;
