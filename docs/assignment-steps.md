# Assignment steps: what's left and how to do each one

This is our own summary of the course assignment "Build Any App With Your Own
AI Agent Team" (steps 1–16) [S44], adapted to KEV Radar. It exists so every new
Claude Code session knows the remaining steps without the course page. The
course's example app is Beach Day (github.com/fenago/BeachDay) [S45]; where it
differs from KEV Radar, this file says what we do instead.

**How we differ from the course, everywhere:**
- KEV Radar is a responsive web app, **not a PWA**: no install prompt, service worker or offline mode (D1).
- Changes land as PRs, not pushes to `main` (D11). While Netlify isn't
  connected, merges are free, and Claude may merge its own PRs once `npm test`
  passes. Once Netlify is connected, every merge to `main` is a 15-credit
  production deploy, so batch merges (CLAUDE.md, "Netlify").
- Deploy Previews and branch deploys are off for this project, because on the
  Free plan a preview could read the secrets (D6). Test locally with fakes.
- Agents have video-game-character names (docs/agent-brains.md). The course's
  names (Rowan, Vera, Kai…) don't apply.
- Extra feature beyond the course: the exposure checklist and saved vendor
  lists (docs/08-exposure-checklist.md, D15), with Samus (vulnerability-analyst).

## Status

| Step | What | Status |
|---|---|---|
| 1–4 | Technique, idea + API, repo, open in Claude Code | Done |
| 5 | Research from official docs → `docs/01–07` | Done (PR #1) |
| 6 | Decide the roles → `docs/expert-roster.md` | Done (PR #2) |
| 7 | Agents and skills → `.claude/agents`, `.claude/skills` | Done (PR #3) |
| — | Exposure checklist design → `docs/08` | Done (PR #4) |
| 8 | Knowledge folders → `knowledge/<agent>/` | Done (PR #5) |
| 9 | Brains and personalities → `docs/agent-brains.md` | Done (PR #6) |
| 10 | Interview the experts | **Interviews done** (Gordon, Lara, Snake, Faith); screenshots to take |
| 11 | Login: Supabase email/password + Google, one super admin | **Done** (PR #26; SQL applied and admin promoted 2026-12-13). Left: the `rls_auto_enable` revoke, and Site URL/redirect URLs (step 13) |
| 12 | Orchestrator builds the app | **Done** (PR #30 Radar and sign-in, PR #31 Agents page and functions; plan: [step-12-plan.md](step-12-plan.md)). Playwright tests run in CI since PR #33. Left for you: keyboard and screen-reader pass |
| 13 | Deploy on Netlify, add keys | **Live** at kev-radar.netlify.app (PR #34): sign-in, super_admin and the 14 agents work; a normal account gets "No access" (D67); sign-ups on (D66). Live chat checked 2026-12-14 (one Send turn to Zelda streamed a reply). Left: README step 9 rate-limit log check, and the remaining live checks (a background job, Approve) |
| 14 | Test on phone and desktop | To do |
| 15 | Change the live app from the Agents page | To do |
| 16 | Hand in | To do |

Update this table as steps finish.

## Hand-in checklist

Everything the course needs from you by hand, in order. Tick items off
here (edit this file, or tell Claude) as you go. Claude can't do these.

- [ ] **Step 10:** screenshot each interview question and its full answer in
      the **Claude Code session** (the app's Agents page doesn't exist until
      step 12). All four answered on 2026-12-13 (Gordon, Lara, Snake,
      Faith); Samus is optional. Prompts and tips:
      [step-10-interviews.md](step-10-interviews.md).
- [x] **Step 10:** list the decisions the experts asked for. Answered on
      2026-12-13 and recorded as D22–D57; only Q15 is still open.
- [x] **Q10 (D38):** Anthropic workspace spend limit $20/month, auto-reload
      off. Done by you in the Claude Console.
- [ ] **Step 11:** Supabase and Google setup by hand (Part B below), including
      JWT expiry 900 s with reuse detection (D33), exact redirect URLs (D39),
      the sign-up trigger check (D44) and Google 2-step verification on the
      admin's Google account (D34). Mostly done; see "Setup done by hand"
      below for what is left.
- [ ] **Step 12:** add the GitHub Actions workflow that runs `npm test` on
      PRs and pushes to `main` (D25; agents can't edit `.github/`), with
      read-only permissions (D40), and the branch ruleset on `main` (D26).
      Workflow added in PR #28 (2026-12-13; first run passed). The ruleset
      is not available on a private Free repo (GitHub answers "Upgrade to
      GitHub Pro or make this repository public"); add it only if the repo
      goes public in step 16, blocking force pushes and deletions only.
- [ ] **Step 12:** before hand-in, one manual keyboard pass and one
      VoiceOver or NVDA pass over the Radar (axe catches only part).
- [ ] **Step 13:** connect Netlify, add the keys (incl. `GITHUB_REPO`,
      `JOB_TRIGGER_SECRET`, `SUPER_ADMIN_USER_ID`), turn off Deploy Previews,
      branch deploys and the Netlify Drawer; check the rate-limit rules (D35).
- [ ] **Step 13:** right after the first production deploy, check the KEV
      feed loads (CSP `connect-src`, D53); route-mocked tests can't catch it.
- [ ] **Step 13:** make the Netlify project public (the hand-in needs a
      public URL).
- [ ] **Step 14:** test on a phone and a desktop (screenshots optional, but
      useful if something needs reporting).
- [ ] **Step 15:** screenshot the agent chat, the diff and the live result
      after Approve, this time on the **live app's Agents page**.
- [ ] **Step 15:** after each Approve, read the commit before running
      `npm test` locally (D40).
- [ ] **Step 16:** check the repo history for secrets and anything personal,
      then invite the reviewer or make the repo public.
- [ ] **Step 16:** submit the live URL in Canvas. It is Canvas's only field
      ("Submitting: a website url").
- [ ] **Step 16:** ask the instructor how to deliver the repo and the step 10
      and step 15 screenshots. The guide's hand-in lists them, but Canvas has
      no field for them. Options: invite them as a collaborator, make the repo
      public, or add the screenshots to `docs/hand-in/` (outside `public/`,
      so never deployed).
- [ ] **After grading:** teardown (D37, D45): revoke the GitHub token and the
      Anthropic key, delete the Netlify site and the Supabase project.
- [ ] **Every screenshot:** no email address, key, account name or other
      detail that identifies you.

---

## Setup done by hand (logged 2026-12-13)

Done outside the repo. No keys, IDs or account names are recorded here.

**Google sign-in (step 11, D34)**
- [x] Admin Google account: a university-managed Google Workspace account,
      with organisation SSO and MFA enforced (this serves as the D34
      2-step verification).
- [x] Google Cloud project `kev-radar`, Google Auth Platform: audience
      External, publishing status **Testing**, admin account added as a test
      user.
- [x] Web OAuth client: JavaScript origin `http://localhost:8888` plus the
      Supabase callback URL as redirect URI. Client ID and secret are only in
      Supabase.
- [x] Live Google sign-in tested: the Workspace did not block it, and it
      created the Google-only admin user in Supabase. The admin's user id is
      saved by the owner for `SUPER_ADMIN_USER_ID` (step 13).
- [ ] Step 13: add the Netlify address as a JavaScript origin.

**Supabase project `kev-radar` (step 11, Part B)**
- [x] Project created: default Postgres, Data API on, "Enable RLS on new
      tables automatically" on, GitHub integration off.
- [x] "Allow new users to sign up" off (D18); Email provider on with
      "Confirm email" on (D42); manual identity linking off (D34).
- [x] JWT expiry 900 s; refresh-token reuse detection on (D33).
- [x] Project URL and publishable key noted for Netlify. The secret key is
      not used (D44).
- [ ] Site URL still the default `http://localhost:3000`. At step 13, set it
      to the exact callback URL `https://<site>.netlify.app/agents/callback/`
      (P15) and the redirect URLs to exactly that, plus
      `http://localhost:8888/agents/callback/` only while developing (D39,
      README "Sign-in").
- [ ] Step 13: check one live `getUser` response has `identities` with
      `provider` exactly `"google"` for the admin (docs/09 § 4).
- [ ] After sign-ups open: confirm the admin still has exactly one identity
      (`select provider from auth.identities where user_id = '<id>'`).
- [x] Ran the three migrations in `supabase/migrations/` in file-name order,
      without errors (2026-12-13). `create trigger ... on auth.users` was
      allowed.
- [x] Sign-up trigger check (D44): `private.handle_new_user` is SECURITY
      DEFINER with `search_path ''`, inserts the literal `'user'` and never
      reads user metadata; `profiles` has only the "read own row" policy.
- [x] Dashboard: "Allow anonymous sign-ins" is **off**, and Data API →
      Exposed schemas lists only `public` (and `graphql_public`), not
      `private`.
- [ ] Security Advisor (2026-12-13): 0 errors. Three warnings, none from our
      migrations:
      - two on `public.rls_auto_enable()`, Supabase's own event-trigger
        function behind "Enable RLS on new tables automatically", which
        `anon` and `authenticated` could execute. Fix, by hand in the SQL
        Editor: `revoke execute on function public.rls_auto_enable() from
        public, anon, authenticated;` (the event trigger keeps working;
        check by creating a throwaway table and seeing RLS is on). **Still
        to do**, then rerun the Advisor; tick this item after that;
      - "Leaked password protection disabled": usually a Pro-plan feature
        ([UNVERIFIED]); affects only future email/password users, not the
        Google-only admin. Turn it on if the plan allows.
- [x] Admin promoted with `supabase/manual/promote-super-admin.sql`; the id
      it showed is kept by the owner for `SUPER_ADMIN_USER_ID` (step 13).
      Delete the filled-in query from the SQL Editor's history (it holds the
      admin email).
- [x] Sign-up test (D18), 2026-12-13: a second Google account trying to
      sign in was sent back with `error=access_denied` (to the default Site
      URL, `localhost:3000`, as expected until step 13). Confirm it was
      Supabase refusing the sign-up, not Google blocking a non-test user:
      the URL's `error_description` says sign-ups are not allowed, and
      `select count(*) from auth.users;` is still 1. If Google blocked it,
      repeat with the account added as a Google test user.
- [x] Google provider in Supabase: Callback URL, OAuth Client ID and Client
      Secret filled in (secret only in Supabase).

**GitHub and Netlify**
- [x] Repo Settings → Actions → Workflow permissions: read-only, and "Allow
      GitHub Actions to create and approve pull requests" off (D40).
- [x] Netlify GitHub App has access to the repo. Netlify isn't connected yet
      (step 13).
- [x] Step 12: the CI workflow file (D25), PR #28. The `main` ruleset (D26)
      needs a public repo or GitHub Pro; skipped while private.

**Anthropic**
- [x] Workspace, API key and $20/month spend limit with auto-reload off (D38).

---

## Step 10: Talk to your agents before you build

**Goal:** ask the key experts hard questions while problems are still cheap to
fix. Each expert answers and ends with the decisions it needs from you.
Nothing is built and no files change.

**Why a new session:** agents created or edited during a session may not
load until the next one. Start a new Claude Code session on this repo. Typing
`@agent-` shows the agent list. Check that the names match docs/agent-brains.md.

**Interviews** (one at a time, same chat, each says "Don't change any files").
Copy-paste prompts and screenshot tips: [step-10-interviews.md](step-10-interviews.md).
1. `@agent-software-architect` (Gordon): a text diagram of the whole system
   (browser, KEV feed, Supabase Auth + `saved_stacks`, Netlify Functions +
   Blobs, Claude API, GitHub, Netlify redeploy), the folders and files to
   create, the three biggest risks and how to reduce each.
2. `@agent-kev-data-integrator` (Lara): fetch the live feed. Show the URL and
   headers, sample entries, how vendor picking and aliases work, and how due
   dates and ransomware use are worded for a small business.
3. `@agent-security-engineer` (Snake): how strangers are stopped from changing
   the app or spending API credits (sign-up opens to everyone later, D16/D18). Rules in order of
   importance, every environment variable and where it is set, and the things
   only you can do by hand.
4. `@agent-responsive-web-engineer` (Faith): the checklist for a small phone
   and a desktop with a 1.9 MB feed, and the most common mistake.
   (Replaces the course's "will it install on my phone?" PWA interview.)
5. Optional, `@agent-vulnerability-analyst` (Samus): write the exposure
   questions for one real KEV entry with sources and confidence, and say what
   it needs (web access, Q20) to cover a whole vendor.

**Hand-in:** take **screenshots of each question and answer** in the Claude
Code session (needed in step 16). The guide's own step 10 examples are Claude
Code screenshots; only step 15 is screenshotted in the app.

**Done when:** every expert has answered, and you have a list of their
decisions to answer in step 11. Open questions still on record are
docs/decision-log.md Q5, Q15, Q19, Q21 and Q22 (the security review's
answers are D32–D45).

---

## Step 11: Add login: email, Google and one super admin

**Goal:** only you can use the agents. Sign-ups stay off while you set up
your admin account (D18); later anyone may create an account (D16), but only
the `super_admin` role can open the Agents page, chat, or Approve.

**Part A: one message to the orchestrator.** Answer the step 10 decisions
at the top, then ask for:
- Supabase Auth with email/password (sign up, log in, log out, forgot
  password) and Continue with Google (`signInWithOAuth`, provider `google`).
- A `profiles` table linked to `auth.users` with `role` (default `user`), RLS
  so people read only their own row and can never change their role.
- The `saved_stacks` table with owner-only RLS (docs/08 § 5).
- The sign-up trigger inserts the literal role `'user'` and never reads
  `user_metadata`; `profiles` has no insert/update/delete policies and those
  grants are revoked from `anon` and `authenticated` (D44).
- `saved_stacks` gets size `CHECK`s and a per-user row cap (D44).
- Every Netlify Function checks the Supabase access token with
  `getUser` and reads the role on every request (D19); the Agents-page
  functions also check `user.id === SUPER_ADMIN_USER_ID` and that the user
  has exactly one identity, Google (D34; an extra linked identity fails closed). Only the project URL and publishable key are
  used, never the secret key.
- agent-builder adds `supabase-auth-engineer` and `backend-engineer` (D17),
  each with skills, a knowledge folder with sourced notes and tested examples,
  a game-character name, and a row in docs/agent-brains.md.
- Update the roster, decision log, security docs and build plan. Run
  independent experts in parallel. Don't build the app yet.

Expected output: SQL migrations in `supabase/migrations/`, a
`supabase/manual/promote-super-admin.sql` script, the new agents, and updated
docs, merged as a PR.

**Part B: setup you do by hand (about 15 minutes, once).** Claude can't do
these; never paste secrets into a chat.

Supabase (supabase.com dashboard):
1. New project: name it (nothing personal), generate a database password and
   keep it in your password manager, enable "automatic RLS on new tables".
2. SQL Editor: paste and run the three files in `supabase/migrations/`, one at a time in file-name order. Expect
   "Success. No rows returned."
3. Authentication → URL Configuration: Site URL = your Netlify address (after
   step 13; until then leave the default). Redirect URLs: **exact URLs only,
   no `**` wildcards** (D39): the production callback page the team names in
   the README (`https://<your-site>.netlify.app/agents/callback/`), plus the
   same path on `http://localhost:8888` only while developing. Remove the
   localhost URL once development is done.
4. Authentication → Sign In / Providers → Google: copy the **Callback URL**.
5. Authentication → Sign In / Providers → Email: keep "Confirm email" on
   and turn **"Allow new users to sign up" off** (D18). Your admin account
   is a **Google-only** account (D34): don't create it with email/password.
   It is made the first time a sign-in page runs (locally in step 12 or live
   in step 15, item 1): turn sign-ups on for that one sign-in, off again
   straight away, then run `supabase/manual/promote-super-admin.sql` and keep
   the user id it shows for `SUPER_ADMIN_USER_ID` (step 13). While sign-ups
   are off, test that a second, new Google account is refused (D18;
   **[UNVERIFIED]** that the switch covers first-time Google sign-ins). Sign-ups stay
   off until a second, normal account has been shown to get "no access" on
   the Agents page; you turn them on before step 14.
6. Sessions (D33): set the JWT (access token) expiry to **900 s** and turn
   **refresh-token reuse detection on** (Authentication / JWT settings; menu
   names may differ). Time-boxed sessions may need Pro; not required. Sign
   out after admin work.
7. Sign-up trigger check (D44): in the SQL Editor, read the trigger function
   the migration created. It must insert the literal `'user'` and never read
   `raw_user_meta_data`/`user_metadata`; `profiles` must have no insert,
   update or delete policies.
8. Run the Security Advisor after each migration (CLAUDE.md).

Google Cloud (console.cloud.google.com):
1. Create a project, then Google Auth Platform → Get started: app name,
   support email, audience **External**, agree, Create.
   **Anonymity:** the consent screen shows the app name and support email to
   anyone who signs in with Google. Use a non-personal address (for example a
   separate Gmail made for this project) if the site must stay anonymous.
2. Clients → Create client → Web application. Authorised JavaScript origins:
   your Netlify address and `http://localhost:8888`. Authorised redirect URI:
   the Supabase Callback URL. Create.
3. Back in Supabase's Google provider: enable it, paste the Client ID and
   Client secret, Save. The client secret goes only into Supabase.
4. Audience → Test users: add the Google account you'll sign in with. While
   the app is in "Testing", only listed users can use Google sign-in. Email
   sign-up works for everyone else.
5. Turn on **Google 2-step verification** for the admin's Google account
   (myaccount.google.com → Security). It is the admin's MFA (D34). If Google
   sign-in ever breaks, you fix access by hand in the Supabase SQL Editor.

**Done when:** the PR is merged, the migrations ran without errors, and Google
is enabled in Supabase.

---

## Step 12: Ask the orchestrator to build it

**Goal:** one request; the orchestrator plans waves, runs ready experts in
parallel, has them review each other, and produces a deploy-ready app.

**The request** (to `@agent-orchestrator`). Adapt the course's prompt to KEV Radar:
1. **The Radar:**
   - vendor/product picker with saved lists (localStorage for visitors,
     `saved_stacks` when signed in and opted in);
   - KEV results with required action, ransomware use, CISA federal due date
     wording and a CVE link;
   - the exposure checklist (Tier 1 product questions; Tier 2 files where they
     exist);
   - responsive from 320 px to desktop; no PWA.
2. **The Agents page:**
   - lists every agent from `.claude/agents` with its name, model, personality
     and knowledge;
   - chat with any agent through a Netlify Function, using that agent's own
     prompt, knowledge and model;
   - long turns run as background jobs;
   - proposals are shown as a diff and committed to GitHub only on Approve
     (one atomic commit), which triggers a Netlify redeploy;
   - super_admin only;
   - lives entirely in `public/agents/` (`public/agents/index.html`, served
     at `/agents/`, scripts under `public/agents/`) and loads every
     subresource only from `public/agents/**`, `public/vendor/**` and
     `public/js/config.mjs`; helpers it needs (auth/session, DOM) are its own
     copies there, and a test checks every `<script src>`, `import`,
     `<link href>`, `<img src>` and CSS `url(...)`/`@import` stays in that
     set; `public/agents.html` is protected too; links use `/agents/` (D29);
   - `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` only in Netlify environment variables.
3. **Other pages:**
   - How it works;
   - Resources: every link the project relies on (official docs, the GitHub
     repo, CISA KEV, the API directory if used);
   - both linked in the header or footer.
4. **Ownership:** Aloy and Zelda own the look and flow. Samus writes the
   first batch of Tier 2 exposure questions for the vendors you pick (Q22).
5. **Testing:** QA tests in a real browser with mocked network: phone and
   desktop layouts, axe accessibility, and the Approve flow against a fake
   GitHub and fake Supabase (test plan below, D47).
6. **Delivery:**
   - `netlify.toml` (functions, `included_files`, CSP with the KEV feed and
     Supabase hosts, the `ignore` rule);
   - sign-in in the browser through one pinned supabase-js browser bundle in
     `public/vendor/` (exact version, at least 14 days old, hash checked by a
     test; no build step, D22);
   - run it locally to prove it works (`netlify build --offline`; see
     CLAUDE.md for session quirks);
   - a README with deploy steps and every environment variable;
   - merge to main.
7. **Report:** which expert did what, which ran in parallel, and where they
   handed work to each other.

**Already done (D20):** the Radar's data layer, `public/js/kev.mjs` with
`test/kev.test.mjs`. Tell the orchestrator to build the UI on it rather than
write a second one.

**Radar front end (D47–D57, Faith's plan, decided 2026-12-13).** Give these
to the orchestrator with the request:
- **Loading (D54):** one fetch and one parse per visit; no copy of the feed
  in `localStorage`/`sessionStorage`; static `role="status"` loading text in
  the HTML; error states with a 44 px Retry button; no Web Worker unless the
  throttled test shows a long task (D30).
- **Render cap (D50):** nothing until a vendor is picked, then 25 results,
  "Show 25 more" with "Showing 25 of N"; reset to 25 on a filter change;
  focus stays on the button or moves to the first new card. No infinite
  scroll or virtualisation, never the full catalog (the most common mistake).
- **Empty state and picker (D51):** vendor search, "Most common", optionally
  the 10 newest; search-first, at most ~30 matches plus "N more, keep
  typing", removable chips, no nested scroll box.
- **Layout (D49):** card list (`ul`/`li`/`article`), one column on phones,
  grid rows with a column-header row from 48rem, not a `<table>`; max width
  ~72rem; `overflow-wrap: anywhere`; no horizontal scroll at 320 px, also at
  200% text; targets ≥ 24 px, primary controls ≥ 44 px.
- **Header (D52):** static on phones, sticky from 48rem, `scroll-padding-top`.
- **Fields (D48):** `requiredAction` in `<details>`/`<summary>`;
  `forensicTriage` badge plus the D31 hint.
- **Saving (D55):** opt-in; saved lists never delay the feed or loading state.
- **Tier 2 (D56):** fetched lazily for picked vendors after the feed renders.
- **Performance budget (D57):** set after the first CPU-throttled run.

**Test plan (D47).** Add `@playwright/test` and `@axe-core/playwright` (exact
versions ≥ 14 days old, lockfile committed, `ignore-scripts` kept; never in
the Netlify build).
- Unit tests (`node --test`) for any new pure logic (render cap paging,
  picker matching).
- Playwright with route mocks at 320×568, 390×844 and 1280×800: no
  horizontal scroll (also at 200% text), 25-result cap and "Show 25 more",
  focus after "Show more", static header on phones and sticky from 48rem
  without covering focus, loading and error/Retry states.
- axe on each state (empty, results, error).
- CPU throttling (4–6×) with a generated 1,826-entry fixture, to set the
  budget (D57) and decide on a Worker (D54).

**CSP (D53).** In the same PR, netlify-engineer adds
`https://raw.githubusercontent.com` to `connect-src`; security-engineer
reviews. Route mocks can't catch a missing host and Deploy Previews are off,
so check the feed loads on production right after the step-12 deploy.

**Before hand-in:** one manual keyboard pass and one VoiceOver or NVDA pass.

**By hand (agents can't edit `.github/`, D25):** add the GitHub Actions
workflow that runs `npm test` on pull requests and on pushes to `main`. Ask
the team for the file's contents, then commit it yourself on a branch with
a PR. It sees no Netlify secrets. Rules (D40): `permissions: contents: read`,
every action pinned by full commit SHA, no `pull_request_target`. Also set
GitHub → Settings → Actions → General → Workflow permissions to **read
repository contents** only, and add the branch ruleset on `main` (D26) if the repo is public: it is not
available on a private Free repo (checked 2026-12-13).

The build order in docs/06 § 6 suggests the Radar first (no secrets, no
functions), then the Agents page. Doing it as two stacked PRs is fine.

**Done when:** main has `public/`, `netlify/functions/`, `supabase/migrations/`,
tests passing, and a README listing every environment variable.

---

## Step 13: Deploy on Netlify and add your keys

**Goal:** Netlify builds from GitHub. Secret keys live only in Netlify.
From here on, **every merge to main costs 15 of 300 monthly credits**.

1. Give the Netlify GitHub App access to this repo (GitHub → Settings →
   Applications → Netlify → Configure).
2. Make sure the CSP's Supabase host is the real project URL, not a
   placeholder. Ask the orchestrator if it isn't.
3. Netlify → Add new project → Import from Git → GitHub → this repo. Use a
   project name with nothing personal in it. `netlify.toml` fills in the build
   settings. Importing publishes main straight away.
4. Project configuration → Environment variables:
   - `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (Supabase → Settings → API
     Keys; starts with `sb_publishable_`). Public by design.
   - `ANTHROPIC_API_KEY`: from console.anthropic.com, in the **separate
     KEV Radar workspace** (its $20/month spend limit with auto-reload off is
     already set, D38). Tick "Contains secret values"; production context only.
   - `GITHUB_TOKEN`: github.com/settings/personal-access-tokens/new.
     Fine-grained, only this repo, Contents: Read and write, no Workflows
     permission, expiry shortly after grading, at most 90 days (D37). Mark it
     secret; production context only.
   - `GITHUB_REPO`: `owner/name` of this repo (D44). Production context only.
   - `JOB_TRIGGER_SECRET`: a long random value (e.g. `openssl rand -hex 32`)
     that signs background-job triggers (D32). Mark it secret; production
     context only.
   - `SUPER_ADMIN_USER_ID`: your admin account's user id from
     `promote-super-admin.sql` (D34). If the account doesn't exist yet, add
     it after step 15 item 1 and Retry deploy (one more production deploy,
     15 credits). Until it is set, every Agents-page function answers 503
     (fails closed).
   - `URL` is set by Netlify itself; don't add it.
   - Any others the README lists.
5. **Turn off Deploy Previews and branch deploys** (Project configuration →
   Build & deploy → Branches and deploy contexts) before any PR is opened
   against the connected site (D6).
6. Disable the Netlify Drawer (Project configuration → Developer settings →
   Continuous deployment → Collaboration tools). Our CSP blocks it.
7. Deploys → Trigger deploy (or Retry deploy), so the functions pick up the keys.
8. Decide whether to make the project public ("Make public" on the project
   overview). Until then, every visitor needs a Netlify login.
9. In Supabase, set the Site URL to the Netlify address and add the exact
   production callback URL as a redirect URL (step 11, Part B, item 3; D39).
10. Check the deploy log (or the project's rate-limiting page) shows the
    two code-based rate-limit rules (D35): 20 requests/60 s each for chat
    and job start (Free allows 2). If they don't show up, tell the
    orchestrator.

**Never paste a key into a chat, prompt or code.** If one leaks, revoke it and
make a new one.

**Done when:** the site loads at its Netlify address, the deploy log shows
the functions deployed and the rate-limit rules are active.

---

## Step 14: Test it on your phone and desktop

**Goal:** the live app works for real users. (The course's install and offline
checks don't apply: KEV Radar is not a PWA.)

1. On a phone and a desktop, open the site:
   - pick a few vendors;
   - check the results, links and wording;
   - run the exposure checklist;
   - sign up with email;
   - save a list, reload, and see it come back.
2. Continue with Google works for your test-user account.
3. A normal account opening the Agents page sees "no access".
4. Phone layout: no sideways scrolling; the buttons are easy to tap.
5. Optional: on iPhone, Safari → Share → Add to Home Screen gives a shortcut.
   It's a bookmark, not an installed app.

**Done when:** all of the above work. Report problems to the orchestrator in
a Claude Code session (each fix is a PR and a deploy, so batch them).

---

## Step 15: Change your live app by talking to your agents

**Goal:** the loop the course is about: chat → diff → Approve → commit → redeploy.

1. **Make yourself super admin (once):** sign in on the live site **with
   Google** (D34; if your account doesn't exist yet, see step 11 Part B
   item 5); the Agents page says "no access". In Supabase → SQL Editor, run
   `supabase/manual/promote-super-admin.sql`: first look up your account,
   then promote it. Reload the Agents page; every agent appears with its
   name, model and personality.
2. Ask an agent for a small change. For example, ask Lara: "Add a filter
   that shows only entries CISA marks as used in ransomware." Or ask Zelda to
   reword an empty state.
3. Review the diff and click Approve. GitHub gets one commit; Netlify
   redeploys (15 credits). Check the change is live.
4. Approved changes to `test/**` or `public/js/**` are code that runs on
   your PC and in CI: read the commit before you pull it and run `npm test`
   (D40). Sign out when you're done (D33).

**Hand-in:** take **screenshots of the chat, the diff and the live result**.

**Cost reminder:** each chat turn costs Claude API credit (about $0.07–$0.14,
docs/agent-brains.md) and each Approve costs a deploy.

---

## Step 16: Hand in

The guide's "What to hand in" asks for the three items below. We checked
this against a saved copy of the full guide on 2026-12-13; it asks for
nothing else, such as a write-up or a video. Canvas itself only collects
item 1, the URL, so ask the instructor how they want items 2 and 3.
1. The live Netlify URL (the project must be public, see step 13 item 8).
2. The GitHub repo containing `docs/`, `.claude/agents`, `.claude/skills`,
   `knowledge/` and `docs/agent-brains.md`. It is private: either invite the
   reviewer (Settings → Collaborators) or make it public. Before making it
   public, check the history for secrets and anything personal (CLAUDE.md).
3. Screenshots of your step 10 questions and one step 15 change.

**After grading: teardown** (D37, D45). Revoke the GitHub token and the
Anthropic key, delete the Netlify site and delete the Supabase project
(optionally the Google Cloud OAuth client too). The accepted risk in D41
rests on this.

Step 16 in the course also suggests repeating the process with a new idea.
For that, start from the TwoPedalMetal/claude-template repo.
