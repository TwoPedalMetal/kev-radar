---
name: github-workflow
description: Git and GitHub rules for KEV Radar, both for Claude Code sessions and for the Approve commit from the Agents page. Use when committing, opening PRs or writing GitHub API code.
user-invocable: false
---

# GitHub workflow

Research: docs/04-github-rest-api.md.

**In Claude Code sessions** (CLAUDE.md): work on a `claude/` branch, push, open a PR to `main` with the REST API; the human merges. Never force-push, rewrite history or delete branches. Commit messages say what changed and why.

**Approve from the Agents page:**
- Token: fine-grained PAT, this repo only, Contents: read and write, no Workflows permission, expiry shortly after grading and at most 90 days, revoked after grading (D37, D45); `GITHUB_TOKEN`, production context, secret.
- Target repo from `GITHUB_REPO` (`owner/name`, not secret, D44), strict format check; missing or malformed → 503. Never hard-code the owner name.
- Headers: `Authorization: Bearer`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2026-03-10`.
- One atomic commit per Approve with the Git Database API: get `refs/heads/main` → base commit and tree → `POST git/trees` (with `base_tree`; `sha: null` deletes) → `POST git/commits` → `PATCH git/refs/heads/main` with `force: false`.
- Before committing: fresh auth check; proposal exists and isn't already approved (compare-and-swap); `main` hasn't moved since the diff was shown; every path passes the allow/deny list; size caps; Approve caps not exceeded.
- Commit the content stored with the proposal, never content sent by the browser.
