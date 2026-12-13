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
- **Turn off public sign-ups** [S37]: Authentication → Sign In / Providers →
  "Allow new users to sign up" off. "If disabled, only existing users can
  sign in." There is exactly one intended user (the super_admin); create that
  account in the dashboard, then disable sign-ups. **[UNVERIFIED]** whether
  "disable sign-ups" also blocks first-time Google sign-ins; it should, but
  test it with a second Google account before relying on it. The role check
  (§ 4) is the real gate either way.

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
```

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

1. Read `Authorization: Bearer <jwt>`; validate its shape with a strict regex
   before use (as in `supabase-template/netlify/lib/auth.mjs`).
2. `supabase.auth.getClaims(token)` [S41]: verifies the JWT signature
   against the project's JWKS (`/.well-known/jwks.json`, cached) locally with
   WebCrypto when the project uses asymmetric signing keys; falls back to a
   request to the Auth server for symmetric keys. Check `claims.sub` and
   `claims.role === 'authenticated'`.
3. Look up the role server-side: `profiles.role = 'super_admin'` for
   `claims.sub`. This read can use the user's own token (RLS "read own
   profile") rather than the secret key, so the functions don't need the
   secret key at all.
4. Fail closed: 401 for a bad or missing token, 403 for not super_admin, 503
   if a Supabase variable is missing. Same generic message for every 401.
5. For **Approve**, also confirm the session is still live with
   `supabase.auth.getUser(token)` (a server round trip that notices sign-out
   or a deleted user), as `requireUserFresh` does in our template.

## 6. Auth settings to set in the dashboard

| Setting | Value | Why |
|---|---|---|
| Allow new users to sign up | Off | Single admin |
| Site URL / Redirect URLs | Exact production URL only (no wildcards) | Stops redirects to other origins |
| Minimum password length | ≥ 12 | |
| JWT expiry | Shorter than default, e.g. 600–3600 s | Limits a stolen token's life |
| MFA (TOTP) | On for the admin **[UNVERIFIED]** that functions can require `aal2` easily: check `claims.aal` | Approve can commit code |
| Signing keys | Asymmetric (enables local `getClaims` verification) | |

## 7. CSP and anonymity

- CSP `connect-src` gets the exact `https://<project>.supabase.co`. The
  Google sign-in is a top-level redirect, so it needs no CSP entry
  **[UNVERIFIED]**; test it.
- The Supabase project URL is served to browsers. Name the project neutrally
  (not after the owner). The Google OAuth consent screen shows an app name
  and support email to whoever signs in; only the admin signs in, but use a
  neutral app name.
