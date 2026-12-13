-- KEV Radar migration 3 of 3: saved vendor lists and checklist answers.
-- Run after 20261213000200_signup_trigger.sql. Safe to run again.
-- Design: docs/08-exposure-checklist.md § 5. Decisions D15, D44 R6, D55.

-- To change the schema later, add a new migration with `alter table`; never
-- edit this file: `create table if not exists` skips an existing table, so
-- an edit here would silently not reach the live database.

-- Why this is sensitive: a vendor list plus "Yes / Not sure" answers maps a
-- business's attack surface. So: owner-only RLS, no admin read policy,
-- minimal fields (names and answer codes only), and saving is opt-in (D55).
create table if not exists public.saved_stacks (
  -- Per-user row cap enforced by the database (D44 R6): user_id is the
  -- primary key, so each user has at most one row. Deleting the auth user
  -- deletes the row (cascade).
  user_id uuid primary key references auth.users (id) on delete cascade,
  vendors jsonb not null default '[]'::jsonb,
  answers jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  -- Size caps (D44 R6), so a stranger who signs up can't fill the free
  -- database. In a CHECK, pg_column_size sees the uncompressed jsonb size
  -- (the CHECK runs before TOAST compression), so compressible padding
  -- can't slip past the cap.
  constraint saved_stacks_size_check
    check (pg_column_size(vendors) < 16384 and pg_column_size(answers) < 65536),
  -- Shape: a list of vendors, an object of answers keyed by question id.
  constraint saved_stacks_shape_check
    check (jsonb_typeof(vendors) = 'array' and jsonb_typeof(answers) = 'object'),
  -- Content (docs/08 § 5: names and answer codes only, no free text). The
  -- browser writes this table directly, so the rule must live here, not only
  -- in front-end code:
  --   vendors: at most 200 strings of 1-120 characters, no control characters;
  --   answers: keys are question ids (a-z, 0-9, _ or -, at most 64), values
  --   are one of the answer codes yes / no / unsure (docs/08 § 4).
  constraint saved_stacks_content_check check (
    -- (CASE so a non-array fails the shape check, not with an error here)
    case when jsonb_typeof(vendors) = 'array' then jsonb_array_length(vendors) <= 200 else false end
    and not jsonb_path_exists(vendors, '$[*] ? (@.type() != "string" || !(@ like_regex "^[^\\u0000-\\u001f]{1,120}$"))')
    and not jsonb_path_exists(answers, '$.* ? (@.type() != "string" || (@ != "yes" && @ != "no" && @ != "unsure"))')
    and not jsonb_path_exists(answers, '$.keyvalue() ? (!(@.key like_regex "^[a-z0-9_-]{1,64}$"))')
  )
);

comment on table public.saved_stacks is
  'One row per user: picked vendors and checklist answer codes. Owner-only RLS; no admin read access (docs/08 § 5).';

-- updated_at is set by the database, not by the client (which could write
-- any timestamp). Not SECURITY DEFINER: it only edits the row being written.
create schema if not exists private;
create or replace function private.saved_stacks_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.saved_stacks_set_updated_at() from public, anon, authenticated;

drop trigger if exists saved_stacks_set_updated_at on public.saved_stacks;
create trigger saved_stacks_set_updated_at
  before insert or update on public.saved_stacks
  for each row execute function private.saved_stacks_set_updated_at();

alter table public.saved_stacks enable row level security;

-- Owner-only policies, one per command, all `to authenticated`.
-- The WITH CHECK on insert and update stops a user from writing a row for,
-- or moving their row to, someone else's user_id.
drop policy if exists "saved_stacks: select own row" on public.saved_stacks;
create policy "saved_stacks: select own row" on public.saved_stacks
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "saved_stacks: insert own row" on public.saved_stacks;
create policy "saved_stacks: insert own row" on public.saved_stacks
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "saved_stacks: update own row" on public.saved_stacks;
create policy "saved_stacks: update own row" on public.saved_stacks
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "saved_stacks: delete own row" on public.saved_stacks;
create policy "saved_stacks: delete own row" on public.saved_stacks
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Least privilege on top of RLS: revoke everything Supabase grants by
-- default (including TRUNCATE, which RLS does not cover, and MAINTAIN on
-- Postgres 17+), then grant back the four commands the policies cover.
-- anon gets nothing.
revoke all on table public.saved_stacks from anon, authenticated;
grant select, insert, update, delete on table public.saved_stacks to authenticated;
