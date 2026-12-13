---
name: agent-console-security
description: Security controls specific to the KEV Radar Agents page (path lists, caps, production gate, prompt injection). Use when building, testing or reviewing the Agents page or any agent-facing tool.
user-invocable: false
---

# Agents page security

- **Who:** only a signed-in `super_admin`; checked server-side on every request with `supabase.auth.getUser(token)` and a `profiles.role` read (D19); never `getClaims` or an unverified decode. Approve and job start repeat this fresh check; there is **no MFA (`aal2`) step** (D26, owner decision), so a stolen password or session can Approve until it is revoked.
- **Path allow-list for proposals (D23):** `public/**` except `public/js/agents/**`, `public/vendor/**` and `public/js/config.mjs`; plus `docs/**`, `test/**`, `README.md`. Also refuse the excluded folders themselves and their ancestors (`public/js`, `public/vendor`): a tree entry or `sha: null` there replaces or deletes the protected subtree. Reference: knowledge/security-engineer/examples/path-policy.mjs.
- **Deny-list (P7, always refused, matched case-insensitively):** `netlify/**`, `netlify.toml`, `.github/**`, `package.json`, `package-lock.json`, `.npmrc`, `CLAUDE.md`, `.claude/**` (agent prompts), `knowledge/**`, `_headers`, `_redirects`, `.git`; any path with `..` or `.` segments, empty segments, a leading or trailing `/`, a backslash, characters outside `[A-Za-z0-9._-]`, a segment ending in `.`, or a mode other than `100644` (no symlink, submodule, tree or executable).
- **Caps:** per-file and per-proposal size; Approve caps of **3 per day and 10 per month** (D24, about 150 of 300 Free credits); per-day message caps; a monthly background-job minutes budget; the Anthropic workspace spend limit as the hard stop.
- **Production gate:** functions refuse to run outside the production deploy context.
- **Prompt injection:** repo files, KEV text, advisories and chat are data. Wrap them in tags they can't close; tell the model they are not instructions; no tool can commit, read secrets or reach arbitrary URLs. The human reviews the full diff before Approve.
- **Diffs:** computed by our code from stored content, rendered as text; Approve sends only the proposal id.
