# 09 — Server-side auth check (spec for every Netlify Function)

Step 11 spec; the code is written in step 12 by agent-console-engineer
(Alyx) with supabase-auth-engineer (Sora), reviewed by security-engineer
(Snake). Decisions D6, D19, D33, D34, D44. Research:
[05-supabase-auth.md](05-supabase-auth.md) § 5. A worked, tested example:
`knowledge/supabase-auth-engineer/examples/auth-check.mjs`.

## 1. Where the code goes

One shared guard in `netlify/lib/auth.mjs` (deny-listed for proposals, P7),
imported by every function. A test added with the first function checks
that every file in `netlify/functions/` imports it and calls it before any
other work. Today there is no function, so this file is only the spec.

## 2. What the functions may use

| Env var | Secret? | Use |
|---|---|---|
| `SUPABASE_URL` | No | Project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_PUBLISHABLE_KEY` | No (public by design) | `createClient(url, key)` on the server |
| `SUPER_ADMIN_USER_ID` | No, but production only | The one admin's `auth.users.id`, from `supabase/manual/promote-super-admin.sql` |

**Never the secret key** (`sb_secret_...`, D44): not in Netlify, not in the
repo, not in code. The role is read with the caller's own token through RLS
("profiles: read own row"), so no function needs to bypass RLS.

## 3. The check, in order (first failure wins)

Same order as [06](06-architecture-and-agent-console.md) § 5. One generic
message per status; never echo the token or say which check failed.

1. Wrong method or path → 405 / 404.
2. `context.deploy.context !== "production"` → **503** (D6; read from the
   request context, never from an env var or flag).
3. `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` or (Agents-page functions)
   `SUPER_ADMIN_USER_ID` missing or malformed (URL must be `https://`, id must
   be a lowercase UUID) → **503**.
4. `Authorization` header missing or not `Bearer <jwt>` matching a strict
   regex (three base64url parts, bounded length) → **401**.
5. `supabase.auth.getUser(token)` **on every request** (D19), never
   `getClaims`, never `getSession` on the server. Error or no user → **401**.
   Network error, timeout or 5xx from Supabase → **503** (never "allowed").
   Give the call its own deadline inside the 25 s budget (D5).
6. Read `profiles.role` for `user.id` with a client that sends the caller's
   token (`global.headers.Authorization`), using
   `.from('profiles').select('role').eq('id', user.id).maybeSingle()`:
   `maybeSingle()` returns `data: null` for a missing row (→ 403), while
   `.single()` would return an error (PGRST116, → 503). No row or role ≠
   `super_admin` → **403**. Never use `user_metadata` or `app_metadata` for the role.
   Read with `.from('profiles').select('role').eq('id', user.id).maybeSingle()`:
   no row gives `data: null` → 403. Don't use `.single()`: with no row it
   returns an error (PGRST116), which § 5a maps to 503.
   Create the client that carries the caller's token inside the request
   handler, never at module scope, and never cache it (warm instances are
   reused). Every server-side `createClient` passes
   `auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }`.
7. **Agents-page functions only** (chat, jobs-start, job-status, approve,
   agent list; that is every function today), also, D34:
   - `user.id === SUPER_ADMIN_USER_ID`, else **403**;
   - `Array.isArray(user.identities) && user.identities.length === 1 &&
     user.identities[0].provider === "google"`, else **403**. A missing or
     empty `identities` array fails closed. Don't use
     `app_metadata.provider`: it records only the first provider.
8. Only then: input validation (400), caps (429), the work. No Blobs write
   before step 7 passes. The work's own variables (`ANTHROPIC_API_KEY`,
   `GITHUB_TOKEN`, `GITHUB_REPO`, `JOB_TRIGGER_SECRET`, `URL`) are checked
   here, after the guard, so a caller who isn't signed in can't probe the
   configuration; missing or malformed → 503 (step 12, accepted by Sora).

Approve repeats nothing extra: step 5 already makes a fresh round trip to
the Auth server on every request.

## 4. Field names

`user.identities[]` with `provider` per identity is documented in the
Supabase user and identities guides (retrieved 2026-12-13; notes in
`knowledge/supabase-auth-engineer/docs/getuser-and-identities.md`).
**[UNVERIFIED]** that a live `getUser(jwt)` response always includes
`identities`: check it once against the real project in step 13. The guard
fails closed if it doesn't.

## 5. Sign-in callback page (D39, proposals P14 and P15)

All sign-in redirects (Google, email confirmation, password reset) return to
**`/agents/callback/`** (`public/agents/callback/index.html`, built in step
12). It sits inside the D29 protected set, so an approved change can never
rewrite the page that receives the auth code (P14). Redirect URLs in
Supabase are exact:

- production: `https://<your-site>.netlify.app/agents/callback/`
- while developing only: `http://localhost:8888/agents/callback/`

Keep the trailing slash; no `*` or `**`. The root README repeats this.

Rules for the step-12 code (security and architecture review, step 11):

1. **Every auth call names the callback.** `signUp` passes
   `options.emailRedirectTo`; `signInWithOAuth` and `resetPasswordForEmail`
   pass `redirectTo`; all set to the exact callback URL from
   `public/js/config.mjs`. A missing or unlisted `redirectTo` falls back to
   the Site URL, which would land the code on an Approve-writable page. A
   step-12 static test checks every such call under `public/**`.
2. **Site URL = the exact callback URL** (P15), so even a fallback lands in
   the protected set. **[UNVERIFIED]** that Supabase accepts a path in Site
   URL and that email templates then work (use `{{ .RedirectTo }}`); the
   owner checks in step 13.
3. **PKCE, set explicitly:** `flowType: 'pkce'` (the default is
   **[UNVERIFIED]**; implicit flow would put tokens in the URL fragment).
4. **Only the callback page reads the URL, and no client auto-detects it:**
   `detectSessionInUrl: false` on every client, the callback page included;
   the callback parses `code` with a strict format check, cleans the URL and
   then calls `exchangeCodeForSession` exactly once. (Changed in step 12,
   Sora, accepted by security-engineer: with auto-detect on, supabase-js
   2.119.2 silently skips the exchange when the PKCE verifier is missing, so
   rule 8 would never show.) Keep `experimental.appendPkceFlowIdToRedirects`
   off; if it is ever turned on, read `sb_flow_id` before `replaceState` and
   pass it as `{ flowId }`.
5. **Clean the URL:** before any network call, `history.replaceState` removes
   `code`, `error`, `error_code` and `error_description`. Errors are shown
   with `textContent` only.
6. **No open redirect:** afterwards go only to a fixed same-origin target,
   `/agents/` for the super_admin and `/` otherwise. Never use a `next` or
   `redirect` value from the URL or storage.
7. **Password reset:** the "set a new password" form lives under
   `public/agents/` too (for example in the callback page), so it also passes
   the D29 subresource test. It affects normal users only; the admin is
   Google-only (D34).
8. **Code exchange fails** (for example an email link opened in another
   browser, where the PKCE verifier isn't stored): show a fixed message with
   `textContent` ("Your email may be confirmed. Please sign in again on this
   device." / "Request a new reset link."). Never retry with values from the
   URL.

This does not close same-origin session theft from other pages (D41,
accepted risk); it only keeps the code-receiving page out of Approve's reach.

## 5a. Status codes from supabase-js errors

- `getUser` returning `{ error }` with status 400, 401, 403 or 404 → **401**.
  Any other status (408, 429 rate limit, other 4xx, 5xx), status 0, or a
  missing or non-numeric status → **503**, so a rate limit never looks like a
  bad token (network
  failures may come back as a returned `AuthRetryableFetchError` with status
  0, not a thrown error: **[UNVERIFIED]**, test against an unreachable URL in
  step 13).
- The role read returning `{ error }` → **503**, never treated as "no row"
  (403).
- `SUPER_ADMIN_USER_ID` must be a lowercase UUID, else **503**, so a
  mis-pasted value shows as a configuration error, not a silent 403.

The tested example implements all of this:
`knowledge/supabase-auth-engineer/examples/auth-check.mjs`.

## 5b. If an admin session may be stolen

Run the demote SQL from `supabase/manual/promote-super-admin.sql` (takes
effect on the next request, because the role is read every time) and sign
the user out of all sessions in the dashboard. Don't rely on a ban: that
`getUser` refuses a banned user at once is **[UNVERIFIED]**.

## 6. Tests for step 12

Function tests with a fake Supabase client (no network), one per row of § 3:
non-production 503, each env var missing or malformed 503 (incl. an
uppercase `SUPER_ADMIN_USER_ID`), no header / bad shape 401, `getUser` 4xx
error 401, `getUser` status 0 / 5xx 503, role read error 503, role `user` 403, no profile row
403, wrong id 403, Google + email identities 403, email-only 403,
`identities` missing 403, happy path 200, two requests in a row with
different tokens each checked with their own token, and "no Blobs write before the
guard passes".
