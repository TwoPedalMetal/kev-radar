# Sign-ups switch, OAuth and identity linking

Sources (retrieved 2026-12-13):
- https://supabase.com/docs/guides/auth/general-configuration (modified 2026-10-19)
- https://supabase.com/docs/guides/auth/identities (modified 2026-11-24)
- https://github.com/supabase/supabase/issues/17031 (a user report, found by search; not official documentation)

**General configuration.** "Allow new users to sign up: Users will be able to sign up. If this config is disabled, only existing users can sign in." Other switches: Confirm Email, Allow anonymous sign-ins, Allow manual linking. Confirm Email off means a user's email is implicitly confirmed.

**Does "off" block a first-time Google sign-in?**
- The official page says only "only existing users can sign in". It does not name OAuth.
- GitHub issue supabase/supabase#17031 shows an Auth log line `403: Signups not allowed for this instance` on the OAuth `/callback` path when the switch was off. That is a user report from 2023, not documentation, so it supports the expectation but does not settle it.
- **Status: probably yes, [UNVERIFIED] by official docs.** D18 already requires a test: with sign-ups off, a brand-new Google account must be refused. Keep that test in step 13/14.

**Automatic linking.** Auth links identities with the same email address to one user (so a Google sign-in and an email/password sign-in for the same address become two identities on one user). It removes other unconfirmed identities when it links. Manual linking is beta and separate. This is the reason for D34's "exactly one Google identity" check.
- **[UNVERIFIED]** Whether linking happens when the existing user's email is unconfirmed or when sign-ups are off. Keep "Confirm email" on and manual linking off.

**Unlinking:** needs a signed-in user with at least two identities.
