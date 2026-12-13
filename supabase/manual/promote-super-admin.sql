-- KEV Radar: promote the one super_admin (run by hand, once).
-- Decisions: D18, D34, D44 (docs/decision-log.md). Not a migration: it is
-- kept out of supabase/migrations/ so it never runs automatically.
--
-- Before you run it
--   1. The three migrations in supabase/migrations/ have run.
--   2. The admin account exists: it was created by its first "Continue with
--      Google" sign-in (sign-ups on for that one sign-in, then off again, D18).
--   3. The account has ONLY a Google identity (D34). Never create it with
--      email/password.
--
-- How to run
--   1. Supabase dashboard -> SQL Editor -> new query, paste this file.
--   2. On the target_email line, replace the placeholder (ADMIN_EMAIL in angle
--      brackets, the only place it appears) with the admin's Google email
--      address. Do this only in the editor; never save the filled-in copy in
--      the repo, a chat or a screenshot.
--   3. Run. On success the result grid shows one row, super_admin_user_id.
--      Copy it into the Netlify env var SUPER_ADMIN_USER_ID (step 13).
--   Any refusal raises an error and changes nothing (the checks and the update
--   run in one DO block, which is atomic).
--
-- The auth.users column names used below (email_confirmed_at, banned_until,
-- deleted_at, is_anonymous, is_sso_user, encrypted_password) are Supabase
-- Auth's; tested only against a stand-in schema [UNVERIFIED on the live
-- project]. A "column does not exist" error changes nothing: report it.
--
-- Rollback (demote; the Agents page then refuses everyone with 403):
--   update public.profiles set role = 'user' where role = 'super_admin';
--   and remove or change SUPER_ADMIN_USER_ID in Netlify (needs a new deploy).
--   Demoting does not end live sessions: also sign the user out of all
--   sessions in the dashboard (Authentication -> Users). Then check the admin
--   has no password (D34; it should return true):
--   select coalesce(encrypted_password, '') = '' from auth.users
--     where id = '<ADMIN_USER_ID>';

do $$
declare
  target_email constant text := lower(trim('<ADMIN_EMAIL>'));
  target_id uuid;
  user_count int;
  identity_total int;
  identity_google int;
  has_password boolean;
  account_ok boolean;
  identity_email_ok boolean;
  updated int;
begin
  -- Refuse the unfilled placeholder or anything that isn't an email shape.
  if target_email like '%<%' or target_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Fill in the admin''s Google email on the target_email line first.';
  end if;

  -- Exactly one auth user with that email.
  select count(*) into user_count from auth.users where lower(email) = target_email;
  if user_count <> 1 then
    raise exception 'Expected exactly one user with that email, found %. Nothing changed.', user_count;
  end if;
  select id,
         coalesce(encrypted_password, '') <> '',
         -- confirmed, not banned, not soft-deleted, not anonymous, not SSO
         email_confirmed_at is not null
           and (banned_until is null or banned_until <= now())
           and deleted_at is null
           and not coalesce(is_anonymous, false)
           and not coalesce(is_sso_user, false)
    into target_id, has_password, account_ok
    from auth.users where lower(email) = target_email;
  if not account_ok then
    raise exception 'Refused: the account is unconfirmed, banned, deleted, anonymous or SSO. Nothing changed.';
  end if;

  -- D34: exactly one identity, and it is Google. An email/password identity
  -- (Supabase links same-email identities automatically) would let someone
  -- sign in as the admin without Google 2-step verification.
  select count(*), count(*) filter (where provider = 'google')
    into identity_total, identity_google
    from auth.identities where user_id = target_id;
  if identity_total <> 1 or identity_google <> 1 then
    raise exception 'Refused (D34): the account must have exactly one identity, Google. It has % identities, % of them Google.', identity_total, identity_google;
  end if;
  -- Sanity check that this is the right account: the Google identity's email
  -- matches the one typed above.
  select lower(identity_data ->> 'email') = target_email into identity_email_ok
    from auth.identities where user_id = target_id and provider = 'google';
  if not coalesce(identity_email_ok, false) then
    raise exception 'Refused: the Google identity''s email does not match. Nothing changed.';
  end if;
  if has_password then
    raise exception 'Refused (D34): the account has a password set. The admin must be Google-only.';
  end if;

  -- Only one super_admin ever (also enforced by a unique index).
  if exists (select 1 from public.profiles where role = 'super_admin') then
    raise exception 'Refused: a super_admin already exists. Run the rollback first if you mean to replace it.';
  end if;

  update public.profiles set role = 'super_admin' where id = target_id and role = 'user';
  get diagnostics updated = row_count;
  if updated <> 1 then
    raise exception 'No profile row for that user (did migration 2 run?). Nothing changed.';
  end if;
end
$$;

-- The id for SUPER_ADMIN_USER_ID.
select id as super_admin_user_id from public.profiles where role = 'super_admin';
