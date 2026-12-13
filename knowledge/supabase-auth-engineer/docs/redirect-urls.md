# Redirect URLs

Source (retrieved 2026-12-13): https://supabase.com/docs/guides/auth/redirect-urls (modified 2026-12-10)

- `redirectTo` must match the allow list in the dashboard (URL Configuration). If it is missing or not allowed, Auth falls back to the root URL of the requesting site if allowed, otherwise to the **Site URL**.
- Wildcards exist: `*` (non-separator characters; `.` and `/` are separators), `**` (anything), `?`, `[!...]`. The docs recommend an exact URL path in production and say `**` suits local development and previews.
- Our rule (D39): exact production callback URL only; `http://localhost:8888/...` while developing, then removed; no wildcards (Deploy Previews are off anyway).
- Set Site URL to the production URL (it is the fallback and is used in email confirmations and password resets).
- On failure Auth still redirects to the redirect URL and puts `error_code` and `error_description` in the URL fragment. The callback page must show a plain message from them and never insert them with `innerHTML`.
- Email templates may need `{{ .RedirectTo }}` instead of `{{ .SiteURL }}` when using `redirectTo`.
