# getUser and the user and identity objects

Sources (retrieved 2026-12-13):
- https://supabase.com/docs/reference/javascript/auth-getuser (the fetch returned the single-page JS reference; section `getUser`, page modified 2026-12-11)
- https://supabase.com/docs/guides/auth/users (user object, modified 2026-10-23)
- https://supabase.com/docs/guides/auth/identities (identity object, modified 2026-11-24)

**getUser(jwt?)**
- Takes an optional access-token JWT; without one it uses the current session.
- "Performs a network request to the Supabase Auth server, so the returned value is authentic and can be used to base authorization rules on."
- "Should always be used when checking for user authorization on the server." `getSession` is insecure on the server. (This is why D19 uses `getUser`, not `getClaims`.)
- Returns `{ data: { user }, error }`. The reference page's response shape was not captured by the scrape (it shows only "Option 1 object / Option 2 object"): the `{data:{user}, error}` form comes from the code sample `const { data: { user } } = await supabase.auth.getUser()`.

**User object** (guides/auth/users) includes `id`, `aud`, `role`, `email`, `email_confirmed_at`, `app_metadata`, `user_metadata`, `identities` (`UserIdentity[]`), `is_anonymous`.
- `app_metadata.provider` = "the first provider that the user used to sign up with"; `app_metadata.providers` = list of providers the user can sign in with.
- `user_metadata` is editable by the user: never use it for authorization.

**Identity object** (guides/auth/identities): `provider_id`, `user_id`, `identity_data`, `id`, **`provider`** (string, the provider name), `email`, `created_at`, `last_sign_in_at`, `updated_at`.

**Conclusion for D34 (verified from the docs above):** the field is `user.identities[].provider` (for example `"google"` or `"email"`). `user.identities` is an array on the user object that `getUser` returns. Guard: `Array.isArray(user.identities) && user.identities.length === 1 && user.identities[0].provider === "google"`.
- **[UNVERIFIED]** Whether `getUser(jwt)` always fills `identities` (as opposed to `getUserIdentities()`): the docs list it as a user-object attribute, but we have not seen a live response. Fail closed if it is missing (the example treats a missing array as 403). Check with a real response in step 13.
- **[UNVERIFIED]** The exact string for Google is `"google"` (matches Supabase's provider naming); confirm in a live response.

Related: `getUserIdentities()` lists identities of the signed-in user (client-side, needs a session).
