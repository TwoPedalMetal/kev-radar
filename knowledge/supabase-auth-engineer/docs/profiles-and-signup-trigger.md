# profiles table and the sign-up trigger

Sources (retrieved 2026-12-13):
- https://supabase.com/docs/guides/auth/managing-user-data (modified 2026-12-02)
- https://supabase.com/docs/guides/database/postgres/triggers (modified 2025-10-16)

- The `auth` schema is not exposed in the API; make your own table in `public` that references `auth.users` with `on delete cascade`, enable RLS and grant only what each role needs.
- Foreign keys: reference primary keys only; Supabase-managed columns "may change at any time".
- The documented trigger is `security definer set search_path = ''`, `after insert on auth.users for each row`, and names must be schema-qualified (`public.profiles`) or the trigger fails and every sign-up fails with `Database error saving new user`. A failing trigger blocks sign-ups: test it.
- The docs' own example reads `new.raw_user_meta_data ->> 'first_name'`. **We do not**: users can edit `user_metadata`; our trigger inserts the literal `'user'` (D44 F2).
- With RLS on and no policies, `anon` and `authenticated` can't read or change any row. The docs' example adds select-own and update-own policies; ours adds select-own only (no update, so a user can't promote themselves).
- No client insert is needed or possible: the trigger runs as its owner (`postgres`), which bypasses RLS.
- "Users can edit their own user metadata, so a role or tenant ID stored there lets a user grant themselves access." `app_metadata` can't be changed by the user (set only with the secret key, which we never use: D44), so we keep the role in `profiles`.
- Trigger basics (triggers guide): `after insert ... for each row execute function ...`; `new` holds the inserted row.

**Deleting users** (same page): deleting from `auth.users` cascades to `auth.sessions` and invalidates refresh tokens, but an access token already issued stays valid until `exp`; a ban only blocks sign-in for its duration. `getUser` asks the server on every call, which is why D19 refuses a deleted user at once. Deleting needs the Auth admin API or the dashboard (not the publishable key).
