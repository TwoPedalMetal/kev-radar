# KEV Radar

KEV Radar helps a small business see which vulnerabilities from CISA's Known
Exploited Vulnerabilities (KEV) catalog affect the software it uses. Pick your
vendors and products; the Radar lists the matching KEV entries with the
required action, ransomware use, CISA's federal due date, the forensic-triage
flag (BOD 26-04) and a CVE link, plus a short exposure checklist per entry.
Pages: Radar (home), How it works, Resources, sign-in/Account, and an
admin-only Agents page where a team of AI agents can propose changes that the
admin reviews and approves.

Architecture and decisions: `docs/README.md`,
`docs/06-architecture-and-agent-console.md`, `docs/decision-log.md`.

- The site is static files in `public/` (plain HTML, CSS and ES modules, no
  build step, not a PWA). The browser fetches the KEV JSON straight from
  `https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json`.
- Netlify Functions (`netlify/functions/`) exist only for the Agents page.
  Only the one `super_admin` account may use it; every function checks the
  token and role on every request and fails closed.
- Sign-in is Supabase Auth (email/password and Google).

## Run locally

Static pages only (enough for the Radar, How it works and Resources):

```bash
python3 -m http.server 8000 --directory public
```

With functions: `npx netlify dev` (port 8888). In Claude Code sessions it
fails setting up Edge Functions (blocked Deno download), and functions run
there only with `env -u NODE_OPTIONS`; test functions against fakes instead
(`npm test`). Functions refuse to run outside the production deploy context,
so the Agents page can only be exercised on the live site.

Sign-in needs `public/js/config.mjs` filled in (see step 8 below); until then
the pages show "sign-in not configured" and everything else works.

## Test

```bash
npm test            # node --test: units, config and anonymity checks
npm run test:e2e    # Playwright + axe (browser tests, route mocks); added by QA
```

`npm test` also runs in CI on every PR. It never runs in the Netlify build.

## Deploy (step 13), in this order

Netlify Free plan: 300 credits a month, 15 per production deploy; every
merge to `main` is a production deploy once the site is connected, so batch
changes (stacked PRs; the `ignore` rule in `netlify.toml` skips merges that
change only docs, tests or `supabase/`).

1. **Give Netlify access.** GitHub → Settings → Applications → Netlify →
   Configure: add this repo.
2. **Connect the repo.** Netlify → Add new site → Import from Git, branch
   `main`, build command empty, publish directory from `netlify.toml`
   (`public`). Importing publishes `main` straight away; the project starts
   Private. Note the site address, `https://<your-site>.netlify.app`.
3. **Turn off previews now, before any secret exists.** Project configuration
   → Developer settings → Continuous deployment → Branches and deploy
   contexts → Configure: Deploy Previews off, branch deploys off (production
   branch only). On the Free plan secrets can't be limited to production, so
   a preview build could read them. Also disable the Netlify Drawer
   (Collaboration tools): our CSP blocks it.
4. **Set the environment variables** (table below). Mark the secrets
   "Contains secret values" and give them the **production** context only.
   Variable changes apply only to deploys started afterwards: use "Retry
   deploy" after adding them.
5. **Supabase → Authentication → URL Configuration** (exact URLs only, no `*`
   or `**`, D39, P15):
   - Site URL: `https://<your-site>.netlify.app/agents/callback/`
     (the exact callback URL, trailing slash; check that Supabase accepts a
     path here and that email templates still work)
   - Redirect URL: `https://<your-site>.netlify.app/agents/callback/`
   - Redirect URL, only while developing, removed afterwards:
     `http://localhost:8888/agents/callback/`
6. **Google Cloud → the OAuth web client:** add the Netlify address
   (`https://<your-site>.netlify.app`) as an Authorised JavaScript origin.
   The redirect URI stays the Supabase project's own
   `https://<project-ref>.supabase.co/auth/v1/callback`.
7. **Fill in two places in the repo (one PR), then deploy:**
   - `public/js/config.mjs`: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`
     (both public by design; Row Level Security protects the data).
   - `netlify.toml`: replace `YOUR-PROJECT-REF` in the CSP `connect-src`
     with the Supabase project ref (the exact host, no wildcard). Until then
     the browser blocks calls to Supabase, so nobody can sign in.
8. **Make the admin.** The admin signs in once with Google on the live site;
   then run `supabase/manual/promote-super-admin.sql` in the Supabase SQL
   Editor; then set `SUPER_ADMIN_USER_ID` to the admin's user id and use
   "Retry deploy" so functions see it.
9. **Check the deploy log** of the first deploy with functions: both
   rate-limit rules (chat, job start) must be accepted (an invalid rule
   doesn't fail the deploy). Production deploys post no GitHub status:
   confirm on the Netlify dashboard.
10. **Make the project public:** project overview → Make public (otherwise
    every visitor needs a Netlify login).

Database: paste the files in `supabase/migrations/` into the Supabase SQL
Editor one at a time, in file-name order (done by hand; the CLI's migration
history is empty). Then run the Security Advisor.
`supabase/manual/promote-super-admin.sql` is run once, by hand. The Supabase
dashboard switches (Confirm email on, manual identity linking off, JWT expiry
900 s, refresh-token reuse detection on, sign-ups off until ready) are listed
in `docs/assignment-steps.md`.

## Environment variables

Set in Netlify (Project configuration → Environment variables). Functions read
them with `Netlify.env.get`. A missing variable makes the function return 503
and do nothing. On the Free plan every function and deploy context can read
every variable, so "Read by" is code discipline, not isolation; that is why
previews are off and each function also refuses to run outside production.

| Name | Secret? | Context | Read by | Purpose |
|---|---|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | production only | chat, agent job (background) | Claude API calls. Use a separate Claude Console workspace with a monthly spend limit and auto-reload off. |
| `GITHUB_TOKEN` | Yes | production only | approve, agent job (background) | Fine-grained personal access token for this repo only: Contents read and write (Metadata read is automatic), **no** Workflows permission, expiry within 90 days and shortly after grading, revoked afterwards. |
| `GITHUB_REPO` | No | production | approve, agent job (background) | Target repository as `owner/name` (strict format check). Keeps the owner name out of the code. |
| `JOB_TRIGGER_SECRET` | Yes | production only | job start, agent job (background) | 32 or more random bytes; signs the trigger that starts a background job (HMAC). |
| `SUPER_ADMIN_USER_ID` | No (never served) | production | every function (the guard) | The one admin's Supabase user id, a second check next to `profiles.role`. Set after the admin account exists, then redeploy. |
| `SUPABASE_URL` | No (public) | production | every function except the background one | Project URL, `https://<project-ref>.supabase.co`, used to verify the caller's token and read the role. |
| `SUPABASE_PUBLISHABLE_KEY` | No (public by design) | production | same as `SUPABASE_URL` | Publishable key (`sb_publishable_...`); safe only because Row Level Security is on every table. |
| `URL` | No | set by Netlify | job start | The site's production URL, used to start the background function. Never set by hand; never taken from the request's `Host` header. |

The production-only check reads the function's `context.deploy.context`, not
a `CONTEXT` environment variable, so there is nothing to set for it.

**The Supabase secret key (`sb_secret_...`, formerly `service_role`) is
intentionally not used anywhere**: not in Netlify, the repo or the code. The
role is read with the caller's own token through RLS. Likewise the Google
OAuth client secret lives only in Supabase, and the database password is not
stored anywhere in the project.

Never put a secret in browser code, `public/` or the repo. The browser copies
of the two Supabase values live in `public/js/config.mjs`.

## Functions (Agents page)

All need a signed-in `super_admin` and run only in the production context.

| Function | Route | Rate limit | Notes |
|---|---|---|---|
| `agents` | GET `/api/agents` | none | agent list |
| `chat` | POST `/api/chat` | 20 per 60 s per IP (rule 1 of 2) | streamed NDJSON, own 25 s deadline |
| `jobs-start` | POST `/api/jobs` | 20 per 60 s per IP (rule 2 of 2) | stores the job, triggers the background function |
| `jobs-status` | GET `/api/jobs/:id` | none | result deleted once read |
| `proposals` | GET, DELETE `/api/proposals/:id` | none | DELETE rejects the proposal |
| `approve` | POST `/api/approve` | none | one atomic GitHub commit |
| `agent-job-background` | `/.netlify/functions/agent-job-background` (no `config.path`) | none | up to 15 min; signed trigger only |

Variables each one needs (missing or malformed means 503): every function
(the guard) `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`SUPER_ADMIN_USER_ID`; `ANTHROPIC_API_KEY` for chat and the background
function; `GITHUB_TOKEN` and `GITHUB_REPO` for jobs-start, the background
function and approve; `JOB_TRIGGER_SECRET` (43 or more characters) for
jobs-start and the background function; `URL` for jobs-start. The background
function does not run the guard (it has no user token); it checks the signed
trigger instead.

Agents-page CSS in `public/agents/css/` is a frozen copy of `public/css/` (D29); re-sync by hand in a Claude Code PR.

## Step 13 check after the first deploy with functions
Open the deploy log and confirm that **both rate-limit rules** (chat and
`jobs-start`) were accepted. An invalid rule does not fail the deploy. Also
confirm that seven functions were packaged.

## Sharing finished work
- **Netlify:** "Make public" on the project overview, or visitors need a
  Netlify login.
- **GitHub:** Settings → Collaborators to invite a reviewer (the repo stays
  private), or Settings → General → Danger Zone → Change visibility to make
  it public. Check the history for secrets and anything personal first.

## Files
- `CLAUDE.md`: standing instructions for Claude Code sessions.
- `public/`: the site. Only this folder is deployed.
- `netlify/`: Netlify Functions and shared code for the Agents page (added in PR B).
- `netlify.toml`: publish folder, security headers and CSP, the `ignore`
  rule (and, with the functions, their directory and bundled files).
- `supabase/`: SQL migrations and one manual script, applied by hand.
- `docs/`: research, decisions and the team roster; `.claude/` and
  `knowledge/`: the agent team's definitions, skills and notes.
- `package.json`: scripts (`npm test`, `npm run test:e2e`); four function
  dependencies, installed in the build (`NODE_ENV=production`):
  `@anthropic-ai/sdk` (Claude API), `zod` (schemas for structured outputs;
  the SDK's peer), `@netlify/blobs` (job and proposal state) and
  `@supabase/supabase-js` (server-side token check; same version as the
  vendored browser bundle); two dev dependencies for the browser tests,
  `@playwright/test` and `@axe-core/playwright` (never installed in the
  build). All pinned exactly, 14+ days old; `overrides` pins five
  transitive packages that were newer than that.
- `.npmrc`: `ignore-scripts=true`, so installs never run a package's install
  script.
- `test/`: tests, run with Node's built-in test runner (HTML has no inline
  scripts or styles, CSP and headers in `netlify.toml`, nothing in `public/`
  names the repo owner or carries a personal email address, and more).
