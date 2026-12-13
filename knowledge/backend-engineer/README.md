# Knowledge: backend-engineer

1. `docs/rls-grants-and-advisor.md`: the per-table procedure (RLS, revoke, grant, policy per operation, tests, Security Advisor).
2. `docs/user-deletion-and-triggers.md`: what deleting an auth user cascades, token lifetime, why in-app account deletion needs the secret key.
3. `examples/saved-stacks-validator.mjs` + test: mirrors the `saved_stacks` CHECKs (array and object types, 16384 / 65536 byte caps) plus the "names and codes only" shape rule; the caps are approximate (`pg_column_size` of jsonb is not the JSON text length), the database CHECK is the real control.
4. `examples/sql-harness.mjs`: runs the real migrations and the promote script in PGlite (Postgres in WASM) against a stand-in auth schema and checks RLS, revokes, the trigger, the CHECKs, the row cap and the promote refusals as `anon` and `authenticated` (28 checks, all passed 2026-12-13, after the security review fixes). Not in `npm test` (PGlite isn't a project dependency); how to run it is in the file header.
The `*.test.mjs` example tests run with `npm test`. Specs: docs/08-exposure-checklist.md § 5, decisions D17, D44, D55. Skill: `supabase-auth`.
