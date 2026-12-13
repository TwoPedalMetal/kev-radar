# 04 — GitHub REST API: committing an approved change

Researched 2026-12-13 from docs.github.com. Source IDs in
[sources.md](sources.md).

## 1. Token: fine-grained personal access token [S33]

- A fine-grained PAT has a single resource owner and can be limited to
  **"Only select repositories"** (here: just `kev-radar`).
- Give it only **Repository permissions → Contents: Read and write**
  (Metadata: read is added automatically). Do **not** grant *Workflows*: then
  the token can't change `.github/workflows/`, which GitHub requires that
  separate permission for [S31].
- Set an expiration of **at most 90 days, shortly after grading**, and
  revoke the token after grading (D37, D45) (calendar reminder 7 days before expiry).
  Fine-grained tokens can be created without expiry unless an org policy
  forbids it [S33]; don't.
- Fine-grained tokens always have read access to all public repositories
  [S33]; harmless here.
- Unused tokens are deleted automatically after a year [S33].
- Store it as `GITHUB_TOKEN` in Netlify, production context only, marked
  secret. Use it only in the Approve function (and read-only tools).
- The target repo comes from the `GITHUB_REPO` env var (D44) (`owner/name`, not
  secret), checked against a strict format; missing or malformed → 503. This
  keeps the owner's username out of the code.

Security note: a token with Contents: write can push any file to the repo,
including `netlify/functions/*`, which run with all our secrets. So the path
deny list (§ 4) is a real security control, not a nicety, and the branch
ruleset on `main` should block force pushes and deletion.

## 2. API version header [S32]

Send `X-GitHub-Api-Version: 2026-03-10` (current). Without the header GitHub
uses `2022-11-28`, which stays supported until 2028-03-10 [S32]. Also send
`Accept: application/vnd.github+json` and `Authorization: Bearer <token>`.

## 3. Two ways to commit

### a) Contents API: one file per commit [S31]

`PUT /repos/{owner}/{repo}/contents/{path}` with `message`, base64
`content`, and the current blob `sha` when updating. Each call is a separate
commit (and a separate Netlify deploy). Calls in parallel on the same repo
conflict; the docs say to make them serially [S31]. Fine for one-file
changes only.

### b) Git Database API: one atomic commit for many files [S34]

1. `GET /repos/{o}/{r}/git/ref/heads/main` → current commit SHA.
2. `GET /repos/{o}/{r}/git/commits/{sha}` → its tree SHA.
3. `POST /repos/{o}/{r}/git/trees` with `base_tree` = that tree and a `tree`
   array of `{path, mode: "100644", type: "blob", content}`; `sha: null`
   deletes a path [S34].
4. `POST /repos/{o}/{r}/git/commits` with `message`, `tree`, `parents: [sha]`.
5. `PATCH /repos/{o}/{r}/git/refs/heads/main` with the new SHA and
   `force: false`. If `main` moved since step 1 this fails instead of
   overwriting someone else's commit.

All need Contents: write [S34]. **Recommendation: use (b).** One proposal =
one commit = one deploy (15 credits), and a failure part-way leaves `main`
untouched.

## 4. Approve-time checks (our code, not GitHub's)

1. Caller is the super_admin (fresh check, see [05](05-supabase-auth.md)).
2. Proposal id is well-formed and exists in Blobs; it hasn't been approved
   already (compare-and-swap on its status).
3. `main` hasn't moved since the diff was shown (base SHA stored with the
   proposal); if it has, ask for a refresh.
4. Every path passes the allow-list (`public/**` except the protected set
   `public/agents/**`, `public/agents.html`, `public/vendor/**` and
   `public/js/config.mjs`, plus
   `docs/**`, `test/**`, `README.md`; D23, protected set per D29) and none hits the deny-list (`netlify/**`, `netlify.toml`,
   `.github/**`, `package*.json`, `.npmrc`, `CLAUDE.md`, `.claude/**`,
   `knowledge/**`, any `_headers` / `_redirects`; P7). Deny matches ignore
   case. Also refuse the protected folders themselves and their parents
   (`public/agents`, `public/vendor`, `public`, `public/js`): a blob or
   `sha: null` there replaces or deletes the protected subtree. Files beside
   them (e.g. `public/index.html`) stay allowed. Reject `..`/`.`/empty segments, absolute
   paths, characters outside `[A-Za-z0-9._-]`, and any mode but `100644`.
   Reference: knowledge/security-engineer/examples/path-policy.mjs.
5. Size caps per file and per proposal.
6. Approve counter under the Netlify credit budget: 12 in total, no daily
   cap (D46).
7. Commit message names the proposal id; no personal details.

## 5. Things to set on the repo

- Branch ruleset on `main`: block force pushes and deletions. **Not
  available while the repo is private on the Free plan**: checked
  2026-12-13, the rulesets API answers 403 "Upgrade to GitHub Pro or make
  this repository public" (classic branch protection has the same limit).
  Add it if the repo is made public (step 16). Don't
  require pull requests or status checks without a bypass,
  or Approve's direct commit to `main` fails.
- "Automatically delete head branches" on (CLAUDE.md setup step).
