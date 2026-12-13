# supabase-js client auth options

Sources (retrieved 2026-12-13, search excerpts only, full pages not read):
- https://supabase.com/docs/reference/javascript/initializing
- https://supabase.com/docs/guides/auth/sessions/pkce-flow

- `createClient(url, key, { auth: { ... } })` options named in the reference: `autoRefreshToken` (refresh before expiry), `persistSession` (save the session in local storage), `detectSessionInUrl` ("automatically detect OAuth grants in the URL and sign in the user").
- The PKCE guide shows `detectSessionInUrl: true` and `flowType: 'pkce'` set together, and says the app receives `?code=<...>` on its redirect page.
- **[UNVERIFIED]** The default values of `flowType` and `detectSessionInUrl` were not in the excerpts. Our rule does not depend on them: set `flowType: 'pkce'` explicitly, `detectSessionInUrl: true` only on the callback page and `false` elsewhere.
- **[UNVERIFIED]** How `getUser` reports a network failure. Not documented in what was read; supabase-js may return `error` with `status` 0 or none (`AuthRetryableFetchError`). `auth-check.mjs` therefore treats any error without a 4xx status as 503, never 401 or allowed. Confirm with a deliberately unreachable URL in step 13.
