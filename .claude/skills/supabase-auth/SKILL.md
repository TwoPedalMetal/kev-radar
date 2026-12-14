---
name: supabase-auth
description: "Supabase Auth, roles and Row Level Security rules for KEV Radar (keys, sign-in, profiles, saved_stacks, the per-request token and role check). Use when writing or reviewing sign-in, SQL migrations, RLS policies or any function that checks who the caller is."
user-invocable: false
---

# Supabase Auth in KEV Radar

Research: docs/05-supabase-auth.md. Decisions: D16-D19, D26, D33, D34, D39, D42, D44. Check Supabase's current docs before relying on a detail; mark anything unconfirmed `[UNVERIFIED]`.

**Keys.** Browser and functions use only the publishable key (`sb_publishable_...`), safe only because every table has RLS. The secret key (`sb_secret_...`) is never used and never goes in Netlify or the repo (D44). Role changes and admin setup are SQL run by hand.

**Sign-in.** Email/password and Google through supabase-js with PKCE; the callback page is `/agents/callback/` (`public/agents/callback/index.html`, inside the D29 protected set; a proposal, built in step 12). "Confirm email" on, manual identity linking off, no CAPTCHA (D42), JWT expiry 900 s (D33).

**Sign-ups.** "Allow new users to sign up" stays off until the admin work is done (D18), then on (D16). Whether off also refuses a first-time Google sign-in is `[UNVERIFIED]` in Supabase's docs: test it with a new Google account.

**Admin.** Google only (D34). The Agents guard needs `profiles.role = 'super_admin'` AND `user.id === SUPER_ADMIN_USER_ID` AND `user.identities` is exactly one entry with `provider === "google"`. Don't use `app_metadata.provider`: it stays the first provider. Any extra identity: 403.

**profiles.** `id` references `auth.users` on delete cascade; `role` is `user` or `super_admin`. RLS on; select-own policy only; no insert, update or delete policy. Privileges on every table: `revoke all on table X from anon, authenticated;` then grant back only what is needed (otherwise Postgres 17+ `MAINTAIN` is left over). Never trust `user_metadata` for anything (users can edit it).

**Sign-up trigger.** `security definer`, `set search_path = ''`, fully schema-qualified names, inserts the literal `'user'`, never reads `raw_user_meta_data` (D44 F2). A failing trigger blocks every sign-up: test it.

**saved_stacks** (docs/08 § 5). One row per user; owner-only policies with `(select auth.uid()) = user_id`; size and type CHECKs; no admin read policy; names and answer codes only, no free text; a delete button and cascade on account deletion.

**Per-request check (D19).** Parse `Authorization: Bearer <token>` with a strict regex, call `supabase.auth.getUser(token)` on every request (never `getClaims`, never `getSession` on the server), then read the role. Fail-closed order from doc 06 § 5: not production 503, env var missing 503, token missing or malformed 401, `getUser` fails 401 (one generic message), wrong role, wrong id or extra identity 403, Supabase unreachable 503. No Blobs write before the check.

**Callback page `/agents/callback/`.** `flowType: 'pkce'` set explicitly. `detectSessionInUrl: false` on every client, the callback included: the callback checks the `code` format, strips `code` and error params with `history.replaceState` before any network call, then calls `exchangeCodeForSession` once (docs/09 § 5 rule 4; keep `appendPkceFlowIdToRedirects` off). Errors shown with `textContent`. No open redirect: fixed same-origin targets only (`/agents/` for super_admin, else `/`). The password-reset "set new password" form also lives under `public/agents/`. Every `signUp` passes `options.emailRedirectTo`; every `signInWithOAuth` and `resetPasswordForEmail` passes `redirectTo`: the exact callback URL from `public/js/config.mjs`.

**Redirect URLs (D39).** Exact production callback URL only; `http://localhost:8888/...` only while developing, removed afterwards; no `*` or `**`. Site URL = the exact callback URL (proposal; [UNVERIFIED] that Supabase accepts a path there).

**After every migration** run the Security Advisor and fix every finding, including RLS disabled, no policy and mutable `search_path`. Re-run `knowledge/backend-engineer/examples/sql-harness.mjs` after any change under `supabase/` and update its Last run line.

**Files.** `supabase/migrations/20261213000100_profiles.sql`, `20261213000200_signup_trigger.sql`, `20261213000300_saved_stacks.sql`; `supabase/manual/promote-super-admin.sql`; `docs/09-auth-check.md` (the check spec); `public/agents/callback/index.html`.
