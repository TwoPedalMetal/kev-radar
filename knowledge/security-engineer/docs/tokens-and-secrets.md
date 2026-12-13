# Tokens and secrets on the Free plan

Sources (retrieved 2026-12-13): GitHub, Managing your personal access tokens, https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens;
GitHub REST, repository contents (Workflows permission note); Netlify environment variables and Secrets Controller docs; Netlify pricing page. Details: docs/02 § 5 and docs/04 § 1.

- Fine-grained PAT: one resource owner, "Only select repositories", Contents read/write only. Without the Workflows permission it can't change `.github/workflows/`. Set an expiry (90 days); unused tokens are removed after a year.
- Contents write still lets the token change `netlify/functions/**`, which run with every secret. The path deny list is therefore a real control.
- Netlify Free plan: no per-context secret scoping, so Deploy Previews and branch deploys must be off and functions must check `context.deploy.context === "production"`.
- Secrets Controller: secret values are write-only after creation and masked in logs; secret scanning fails a build that leaks one.
- Supabase: the publishable key is public by design (RLS protects data); KEV Radar doesn't use the secret key.
