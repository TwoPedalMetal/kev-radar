# One atomic commit with the Git Database API

Sources (retrieved 2026-12-13): Git trees https://docs.github.com/en/rest/git/trees?apiVersion=2026-03-10;
Git commits and refs (same section of the REST docs); API versions https://docs.github.com/en/rest/about-the-rest-api/api-versions?apiVersion=2026-03-10.
Full notes: docs/04-github-rest-api.md.

Headers: `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2026-03-10`.

1. `GET /repos/{o}/{r}/git/ref/heads/main` → `object.sha` (head commit).
2. Compare with the base SHA stored with the proposal. Different → stop, ask for a refresh.
3. `GET /repos/{o}/{r}/git/commits/{sha}` → `tree.sha`.
4. `POST /repos/{o}/{r}/git/trees` `{base_tree, tree: [{path, mode: "100644", type: "blob", content}]}`; `sha: null` deletes a path.
5. `POST /repos/{o}/{r}/git/commits` `{message, tree, parents: [sha]}`.
6. `PATCH /repos/{o}/{r}/git/refs/heads/main` `{sha: newCommit, force: false}`. GitHub answers 422 if `main` moved meanwhile, so nothing is overwritten.

Failure before step 6 leaves `main` untouched (orphan tree/commit objects are harmless).
One proposal = one commit = one Netlify production deploy (15 credits).
Never send modes `120000` (symlink) or `160000` (submodule); the path policy runs before step 4.
