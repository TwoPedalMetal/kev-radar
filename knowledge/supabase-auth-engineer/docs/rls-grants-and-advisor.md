# RLS, grants and the Security Advisor

Sources (retrieved 2026-12-13):
- https://supabase.com/docs/guides/database/postgres/row-level-security (modified 2026-12-07)
- https://supabase.com/docs/guides/observability/advisors (fetched as the "Advisors" page, modified 2026-10-02)

- A table in an exposed schema without RLS is readable and writable by any role with a grant. On projects that still grant `anon` and `authenticated` everything by default, **revoke those grants: adding policies doesn't remove them.**
- Procedure per table: enable RLS, `revoke all ... from anon, authenticated`, grant back only what is needed, write a policy per operation, write tests for allow and deny per role (`supabase test db` in the docs), "grants and RLS belong in the same migration".
- Use `(select auth.uid()) = user_id` in policies (the select wrapper is the documented pattern).
- `service_role` / secret key bypasses RLS: server-side only. We don't use it.
- Views bypass RLS by default (created as `postgres`): don't expose a view over a protected table.
- `raw_user_meta_data` is user-editable: not for authorization; `raw_app_meta_data` is not.
- Advisors: Studio has Health, **Security** and Performance Advisors; also the CLI (`supabase db advisors`) and MCP `get_advisors`. Lints named on the page include `0008_rls_enabled_no_policy`, `0013_rls_disabled_in_public`, `0028`/`0029` (security definer function executable by `anon` / `authenticated`). Run the Security Advisor after every migration.
- **[UNVERIFIED]** The lint for a mutable function `search_path` was not found on the fetched page; our trigger sets `search_path = ''` anyway.
- **Security definer functions** are executable through the API by default when in an exposed schema (lints 0028/0029): check that `handle_new_user` is not callable by `anon` or `authenticated` (revoke execute) and read what the Advisor says.
