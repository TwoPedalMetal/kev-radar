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

## Sign-in (Supabase), step 11

**Auth callback path: `/agents/callback/`** (file
`public/agents/callback/index.html`, built in step 12, inside the protected
Agents-page set; docs/09-auth-check.md § 5). In Supabase → Authentication →
URL Configuration, use exact URLs only, no `*` or `**` (D39):

- Redirect URL (production): `https://<your-site>.netlify.app/agents/callback/`
- Redirect URL (only while developing, remove afterwards):
  `http://localhost:8888/agents/callback/`
- Site URL (after step 13): the production callback URL above (P15;
  **[UNVERIFIED]** that Supabase accepts a path here).

The dashboard switches this setup depends on (Confirm email on, manual
identity linking off, JWT expiry 900 s, refresh-token reuse detection on,
sign-ups off until the admin work is done) are listed under "Setup done by
hand" in `docs/assignment-steps.md` (D18, D33, D34).

**Database:** paste the files in `supabase/migrations/` into the Supabase SQL
Editor one at a time, in file-name order. They are applied by hand: the
Supabase CLI's migration history is empty, so `supabase db push` would try to
run them all again (they are written to be safe to re-run). Then run the
Security Advisor. `supabase/manual/promote-super-admin.sql` is run once, by
hand, to make the Google-only admin account the super_admin (instructions
in the file). Functions use only the project URL and the publishable key,
never the secret key; the server-side check is specified in
`docs/09-auth-check.md`.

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
