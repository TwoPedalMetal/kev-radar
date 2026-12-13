---
name: secure-by-design
description: Baseline security rules for all KEV Radar code and configuration. Use when writing or reviewing any code, configuration or content.
user-invocable: false
---

# Secure by design

- Secrets only in Netlify env vars (production, marked secret). Never in browser code, the repo, logs, prompts or chat. Supabase: publishable key in the browser is fine (RLS protects data); the secret key is not used at all.
- Fail closed: missing variable → 503; bad or missing token → 401 (one generic message); wrong role → 403.
- Least privilege: GitHub token limited to this repo and Contents; no Workflows permission; agents have no commit tool.
- Validate every input at the boundary (ids, paths, sizes, formats) before use; reject rather than repair.
- Treat KEV fields, advisories, repo files and chat text as untrusted data: `textContent` in the browser; tagged, labelled data in prompts.
- Logs: no tokens, keys, full prompts or personal data.
- The served site is anonymous: no names, usernames or email addresses in `public/` (`test/anonymity.test.mjs`).
- New dependencies: exact versions at least 14 days old, lockfile committed, reason stated; `ignore-scripts=true` stays.
- Call out every security-relevant decision in the PR description.
