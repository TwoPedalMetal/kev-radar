# 05 — Supabase Auth with a role table and Row Level Security

Researched 2026-12-13 from supabase.com/docs. Source IDs in
[sources.md](sources.md). **[UNVERIFIED]** marks anything not confirmed in an
official source.

## 1. Keys [S35]

- **Publishable key** (`sb_publishable_...`): meant for shipped browser code.
  Safe only because RLS restricts what it can do.
- **Secret key** (`sb_secret_...`): server-side only; it bypasses RLS. Never
  in the browser, never in the repo.
- The legacy `anon` / `service_role` JWT keys are deprecated, with removal
  planned for early 2027 [S35]. Use the new keys from the start.

## 2. Sign-in methods

- **Email/password**: built in.
- **Google** [S36]: create a Google Cloud OAuth client of type *Web
  application*; *Authorized JavaScript origins* = our site origin;
  *Authorized redirect URI* = the Supabase project's callback URL
  (`https://<project>.supabase.co/auth/v1/callback`). Scopes `openid`,
  `email`, `profile`. Browser call:
  `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })`;
  with PKCE, `redirectTo` must be one of the project's allowed redirect URLs.
- **Keep sign-ups off until the admin setup is done** (D18) [S37]:
  Authentication → Sign In / Providers → "Allow new users to sign up" off.
  "If disabled, only existing users can sign in." Create the super_admin
  account first, then disable sign-ups. Turn them on (role `user`, D16) only
  after the admin account and the role check have been tested (no MFA, D26). **[UNVERIFIED]** whether
  "disable sign-ups" also blocks first-time Google sign-ins; it should, but
  test it with a second Google account before relying on it. The role check
  (§ 4) is the real gate either way.
- **The admin signs in with Google only** (D34): the super_admin account has only a
  Google identity, no password, and that Google account has 2-step
  verification on. This partly substitutes for the MFA rejected in D26 (it
  protects sign-in, not a session already stolen). The function guard also
  checks `user.id === SUPER_ADMIN_USER_ID` and that the user's identities
  are exactly one Google identity (**[UNVERIFIED]** exact field names in the
  `getUser` response). Don't rely on `app_metadata.provider` alone: it
  records the first provider and stays `google` if another identity is
  linked later. Supabase links identities with the same email
  automatically, so an email/password identity for the admin's address would
  bypass Google 2-step verification; any extra identity fails closed (403).
  Keep "Confirm email" on and manual identity linking off.
- **Creating the admin** (D18, D34): with sign-ups off, turn them on for the
  one Google sign-in that creates the admin account, turn them off again
  straight away, then promote it with `supabase/manual/promote-super-admin.sql`
  and copy its user id into `SUPER_ADMIN_USER_ID` (a later deploy is needed
  to pick it up; until then the functions answer 503). Then test that a
  second, new Google account is refused while sign-ups are off
  (**[UNVERIFIED]** above).
  Trade-off: if the Google account is locked or Google sign-in breaks, the
  admin is locked out until fixed by hand in SQL.
- **No CAPTCHA** on sign-up (D42): rely on Supabase's built-in
  auth rate limits (**[UNVERIFIED]**: not checked in the docs), plus the
  size limits on `saved_stacks` (§ 3). Adding one later needs CSP changes and
  a third-party script.

## 3. Row Level Security [S38]

- Enable RLS on **every** table in an exposed schema. With RLS on and no
  policy, nothing is readable through the publishable key.
- Write policies with `to authenticated` (always name the role) and
  `(select auth.uid())` (wrapped in `select` so it's evaluated once per query).
- Revoke default privileges from `anon` and `authenticated` on tables they
  shouldn't touch; grant back only what is needed.
- Role-check helper functions should be `security definer` with a fixed
  `search_path`, so policies don't recurse into the protected table.
- Run the dashboard's **Security Advisor** after every migration (CLAUDE.md).
- **`saved_stacks`** (table in [08](08-exposure-checklist.md) § 5): add
  `CHECK` size limits on its columns and a per-user row cap (`user_id` as
  primary key: one row per user), so a
  stranger who signs up can't fill the free database (D44).

## 4. Where the role lives: two options

**Option A: `profiles.role`** (what the brief and CLAUDE.md describe)

```sql
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'user' check (role in ('user','super_admin'))
);
alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
-- no insert/update/delete policies: users can't change their role
revoke insert, update, delete on public.profiles from anon, authenticated;
```

The row is created by a `security definer` sign-up trigger on `auth.users`
with a fixed `search_path` that inserts the **literal** `'user'`. It must
never read `raw_user_meta_data` (F2, D44): the user controls it at sign-up
(`options.data.role = 'super_admin'`), so reading it would be a role
escalation. `super_admin` is set only by hand in the SQL Editor. Test: a
sign-up with `data: {role: 'super_admin'}` still gets `user`, and a `user`
token's `PATCH /rest/v1/profiles` changes nothing.

**Option B: `user_roles` table + custom access token hook** [S39][S40]

Supabase's RBAC guide keeps roles in a separate `user_roles` table and adds
the role to the JWT with a custom access token hook. The role table has RLS
on and **no policies for `anon`/`authenticated`**; only the auth admin role
reads it. Our own `supabase-template` repo uses a `user_roles` table.

Recommendation: **Option A without the hook.** One user, one role; the
functions check the table on every request anyway, so a JWT claim adds a
moving part (claims stay stale until the token refreshes) without saving
anything. Decision Q7.

## 5. Checking the user in a Netlify Function

The build spec, with the full order, status codes and callback rules, is
[09-auth-check.md](09-auth-check.md) (step 11). The SQL is in
`supabase/migrations/` and `supabase/manual/promote-super-admin.sql`.

1. Read `Authorization: Bearer <jwt>`; validate its shape with a strict regex
   before use (as in `supabase-template/netlify/lib/auth.mjs`).
2. `supabase.auth.getUser(token)` [S66] on **every** request (D19): a
   request to the Auth server that validates the token and returns the user
   from the database, so a signed-out, deleted or banned user is refused at
   once. Use `user.id`. Supabase says it "should always be used when checking
   for user authorization on the server". (`getClaims` [S41] is faster
   because it checks the signature locally, but it trusts a token until it
   expires, and in short-lived functions the JWKS cache is often cold anyway.)
3. Look up the role server-side: `profiles.role = 'super_admin'` for
   `user.id`. This read can use the user's own token (RLS "read own
   profile") rather than the secret key, so the functions don't need the
   secret key at all.
4. Fail closed: 401 for a bad or missing token, 403 for not super_admin, 503
   if a Supabase variable is missing. Same generic message for every 401.
5. Approve needs no extra check: step 2 already makes the server round trip
   on every request (our template's `requireUserFresh` does the same).

## 6. Auth settings to set in the dashboard

| Setting | Value | Why |
|---|---|---|
| Allow new users to sign up | Off until the admin setup is tested, then on | D18, D16 |
| Site URL / Redirect URLs | Exact URLs only, no wildcards (D39): the production callback page `https://<site>.netlify.app/agents/callback/` (P14); `http://localhost:8888/agents/callback/` only while developing, then removed. Site URL = the same callback URL after step 13 (P15: a fallback then also lands in the protected set; **[UNVERIFIED]** that Supabase accepts a path there) | Stops redirects to other origins or other paths; how Supabase matches wildcards is **[UNVERIFIED]** |
| Minimum password length | ≥ 12 | |
| JWT expiry | 900 s (D33) | Limits a stolen token's life if it is never revoked (`getUser` already refuses a revoked session at once) |
| Refresh-token reuse detection | On (D33) | A replayed refresh token ends the session **[UNVERIFIED]**: exact behaviour not checked in the docs |
| CAPTCHA | Off (D42) | Built-in auth rate limits **[UNVERIFIED]** and `saved_stacks` size limits instead |
| MFA (TOTP) | Not used: no `aal2` on Approve or job start (D26). The admin signs in with Google only, with Google 2-step verification, which partly substitutes (D34). Residual same-origin session risk accepted (D41) | Residual risk: a stolen password or session can propose *and* Approve its own changes (up to 12 commits in total, D24) to any allowed file under `public/`, until it is revoked (D26) |
| Signing keys | Leave the project default | `getUser` doesn't depend on the key type (D19) |

## 7. CSP and anonymity

- CSP `connect-src` gets the exact `https://<project>.supabase.co`. The
  Google sign-in is a top-level redirect, so it needs no CSP entry
  **[UNVERIFIED]**; test it.
- The Supabase project URL is served to browsers. Name the project neutrally
  (not after the owner). The Google OAuth consent screen shows an app name
  and support email to whoever signs in; only the admin signs in, but use a
  neutral app name.
