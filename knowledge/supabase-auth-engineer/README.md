# Knowledge: supabase-auth-engineer

1. `docs/getuser-and-identities.md`: what `getUser` returns, the user and identity objects (`user.identities[].provider`), what is and isn't verified.
2. `docs/signups-and-linking.md`: the "Allow new users to sign up" switch, first-time OAuth, automatic identity linking (D18, D34).
3. `docs/profiles-and-signup-trigger.md`: the `profiles` table, the `handle_new_user` trigger pattern and why we diverge from it (D44 F2), deleting users.
4. `docs/rls-grants-and-advisor.md`: RLS, revoking default grants, the Security Advisor.
5. `docs/redirect-urls.md`: redirect allow list, wildcards, Site URL fallback (D39).
6. `docs/supabase-js-client-options.md`: client auth options (`flowType`, `detectSessionInUrl`) and network errors, mostly [UNVERIFIED].
7. `examples/auth-check.mjs` + test: the per-request check as pure functions with fake `getUser` results (every status code of the fail-closed order, D19, D34).
Example tests run with `npm test`. Specs and decisions: docs/05-supabase-auth.md, docs/06-architecture-and-agent-console.md § 5, docs/decision-log.md. Skill: `supabase-auth`.
