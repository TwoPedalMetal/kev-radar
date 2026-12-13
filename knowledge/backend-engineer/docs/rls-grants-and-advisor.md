# RLS, grants and tests for a table

Sources (retrieved 2026-12-13):
- https://supabase.com/docs/guides/database/postgres/row-level-security (modified 2026-12-07)
- https://supabase.com/docs/guides/observability/advisors (modified 2026-10-02)

Per table in `public`:
1. `alter table ... enable row level security;`
2. `revoke all on table ... from anon, authenticated;` (policies don't remove grants).
3. Grant back only what the role needs (for `saved_stacks`: `select, insert, update, delete` to `authenticated`, nothing to `anon`).
4. One policy per operation, `to authenticated`, `using ((select auth.uid()) = user_id)` and `with check` for insert and update.
5. Tests that assert allow and deny for select, insert, update and delete as `anon` and `authenticated` (and as a second user). The docs use `supabase test db` (pgTAP); here an SQL execution harness is added by the human (see README).
6. Run the Security Advisor after the migration (lints `0008_rls_enabled_no_policy`, `0013_rls_disabled_in_public`, security-definer-function lints `0028`/`0029`).

Grants and RLS go in the same migration. Views bypass RLS by default: don't add one over `saved_stacks`. The secret key bypasses RLS and is never used here (D44).
