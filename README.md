# project

TODO: what this project is.

## Using this template
1. On GitHub: **Use this template → Create a new repository** (keep it private).
2. In the new repo's **Settings → General → Pull Requests**, check
   **Automatically delete head branches** (not copied from the template).
3. Update this README, the `<title>` and meta description in
   `public/index.html`, and `connect-src` in `netlify.toml` if the site
   calls external APIs.
4. GitHub → **Settings → Applications → Netlify → Configure**: add the new
   repo, so Netlify can see it.
5. Netlify: **Add new site → Import from Git**, pick the repo, branch `main`,
   leave the build command empty (`netlify.toml` sets the publish directory).
   Importing publishes `main` straight away. The project starts Private; use
   **Make public** when ready.
6. If the site calls the Claude API: create a separate workspace in the
   Claude Console with a monthly spend limit, put its key in Netlify as a
   secret environment variable, and call it only from Netlify Functions.
7. If functions will hold a secret that can change something (for example a
   GitHub token with write access), turn off Deploy Previews and branch
   deploys first. See "Deploy Previews and secrets" in `CLAUDE.md`.

## Sharing finished work
- **Netlify:** "Make public" on the project overview, or visitors need a
  Netlify login.
- **GitHub:** Settings → Collaborators to invite a reviewer (the repo stays
  private), or Settings → General → Danger Zone → Change visibility to make
  it public.

## Files
- `CLAUDE.md`: standing instructions for Claude Code sessions.
- `public/`: the site. Only this folder is deployed.
- `netlify.toml`: Netlify config and security headers.
- `package.json`: `npm test` script (no dependencies).
- `.npmrc`: `ignore-scripts=true`, so `npm ci` never runs a package's install
  script.
- `test/`: tests, run with Node's built-in test runner. The starter tests
  check that the HTML has no inline scripts or styles (the CSP would block
  them) and that nothing in `public/` names the repo owner or carries a
  personal email address.

## Run locally
```bash
python3 -m http.server 8000 --directory public
```

## Test
```bash
npm test
```
