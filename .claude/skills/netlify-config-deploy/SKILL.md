---
name: netlify-config-deploy
description: Netlify configuration, headers, deploy contexts and credit budget for KEV Radar. Use when changing netlify.toml, headers, CSP, environment variables or deploy settings.
user-invocable: false
---

# Netlify config and deploys

Research: docs/02-netlify.md.

- `publish = "public"`, so repo files (README, CLAUDE.md, docs) are never served.
- Security headers in `netlify.toml`: CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `frame-ancestors 'none'`, `worker-src 'none'`, `child-src 'none'` (D30: no service or web workers, so no script can take over `/agents/`). CSP `connect-src` lists only `'self'`, `https://raw.githubusercontent.com` and the exact Supabase project host.
- Free plan: secrets can't be limited to production, so Deploy Previews and branch deploys are **off** once secrets exist; secrets are set for the production context only and marked secret.
- Nothing agent-writable runs in the build (no `npm test`, no repo scripts). The build publishes `public/` and bundles functions.
- Credits: 300/month on Free; each production deploy costs 15; compute 10 credits per GB-hour. Batch merges; the `ignore` rule makes docs/tests-only merges free. Keep its path list equal to what the build reads or publishes.
- Production deploys post no GitHub status: confirm on the Netlify dashboard or by the hashed bundle name in `index.html`.
- Env var changes apply only to deploys started afterwards.
