# Deleting a user and what cascades

Sources (retrieved 2026-12-13):
- https://supabase.com/docs/guides/auth/managing-user-data (modified 2026-12-02)
- https://supabase.com/docs/guides/database/postgres/triggers (modified 2025-10-16)

- `saved_stacks.user_id` references `auth.users on delete cascade`: deleting the user deletes the row. Reference primary keys only (Supabase-managed non-key columns may change).
- Deleting the `auth.users` row also removes `auth.sessions`, so the user can't mint new access tokens. An access token already issued stays valid until `exp` (we use 900 s, D33). A temporary ban doesn't revoke sessions.
- Deleting a user fails if they own Storage objects (we use none).
- Deleting an auth user needs the Auth admin API (secret key, never used here: D44) or the dashboard, so **in-app "delete my account" is not possible with the publishable key alone** [design consequence, not stated in the docs]. "Delete my saved data" (delete the user's own row, RLS delete policy) is possible. Account deletion stays a manual dashboard step unless the owner decides otherwise (open question for the human).
- A trigger function runs on table events (`after insert ... for each row execute function ...`); `new` and `old` hold the row. A failing trigger on `auth.users` blocks sign-ups, so migrations touching it need a test and review by supabase-auth-engineer.
