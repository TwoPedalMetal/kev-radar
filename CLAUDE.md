# Working with me on this repo

## About me
I'm the only person working on this project. I'm technical but not a
software developer by trade:
- Strong: computers, networking, Linux, tech stacks, and security (OSCP).
  Skip basics in these areas and use technical terms freely.
- Still learning: git, the software development lifecycle, and coding best
  practices (project structure, testing, code quality, dependency management).

What I need most is for you to follow those development best practices on my
behalf, and briefly explain the reasoning when it isn't obvious, so I pick
them up over time.

## Code quality
- Follow standard conventions for the language and framework in use.
- Add tests for new functionality where practical, and run them before pushing.
- Keep changes focused: one logical change per PR.
- Pin dependencies and note why any new dependency was added. For npm:
  exact versions (`--save-exact`), at least two weeks old, with
  `package-lock.json` committed. `npm view <pkg> time --json` lists release
  dates; pick the newest version older than 14 days.
- `.npmrc` sets `ignore-scripts=true`, so installs never run a package's
  install script (supply-chain guard). If a dependency truly needs one, say
  so and why before changing it.
- Tests use Node's built-in runner (`npm test` runs `node --test`), so
  there's nothing to install. Tests go in `test/` as `*.test.mjs`.
- Write code with security in mind; call out security-relevant decisions.

## Git workflow
- Real code changes: work on a new branch (`claude/<short-description>`),
  push it, and open a pull request against `main`. Merge it only when I say
  so (via the REST API); otherwise I review and merge on GitHub.
- Commit straight to `main` only when I say so. When unsure, use a PR.
- Always push before ending a session. Unpushed work is lost when the cloud
  container shuts down.
- Write clear commit messages that say what changed and why.
- Never force-push, rewrite history, or delete branches without asking me first.
- Branch deletion is blocked in these sessions. Merged PR branches are removed
  by GitHub's "Automatically delete head branches" setting (Settings →
  General → Pull Requests). If it's off in a new repo, remind me to turn it
  on; for PRs closed without merging, remind me to delete the branch.
- Don't commit secrets: passwords, API keys, tokens, `.env` files.
- The stop hook asks for commits whenever files change, even mid-task. Commit
  work in progress to the working branch only (say "WIP" in the message),
  never to `main`.
- To save production deploys, changes can be stacked: branch B is built on
  branch A, both get PRs, and merging B alone lands both in one deploy
  (GitHub then marks A merged). Say so in B's PR description.

## Pull requests
- Open PRs with the REST API (`gh api repos/{owner}/{repo}/pulls -X POST ...`).
  `gh pr create` doesn't work in these sessions.
- In the PR description, summarize in plain English what changed, why, and
  anything I should check before merging.

## Session environment quirks
- New repos usually start empty. If a clone was empty, git won't track
  `origin/*` branches; fix with
  `git config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*' && git fetch origin`.
- The stop hook may flag merge commits made on GitHub (committer
  `noreply@github.com`) as unverified. Check with
  `gh api repos/{owner}/{repo}/commits/<sha> --jq .commit.verification`;
  if `verified` is true, ignore the warning. Never rewrite `main` to satisfy it.
- Outbound network is restricted; external APIs and my deployed sites are
  usually unreachable. Test against mocked responses (e.g. Playwright route
  mocks) and tell me what couldn't be tested live.
- Plain web fetches are usually blocked, but the Firecrawl search and scrape
  tools work for reading docs and public pages (including a public Netlify
  site). Private Netlify projects and Deploy Previews sit behind a Netlify
  login ("Team protection") and can't be read from here.
- Netlify CLI in these sessions (install it in the scratchpad, pinned):
  `netlify build --offline` works and proves the build and function
  bundling; `netlify dev`/`serve` fail setting up Edge Functions (blocked
  Deno download); running functions locally needs `env -u NODE_OPTIONS`
  (the session's NODE_OPTIONS is rejected by Netlify's worker threads).

## Web projects
- I deploy static sites on Netlify from `main`; PRs get deploy previews.
- Keep site files in `public/` and set `publish = "public"` in
  `netlify.toml`, so repo files (README, CLAUDE.md) are never served.
- I keep deployed sites anonymous: no names, usernames, emails or other
  personal details in anything that gets served. Flag anything that could
  identify me.
- Set security headers (CSP, nosniff, referrer policy) in `netlify.toml`, and
  render API data with `textContent`, not `innerHTML`.

## Netlify
- Credits: each production deploy (every merge to `main`) costs 15
  credits; Deploy Previews on PRs are free. Test on the preview, and treat
  merging as the step that spends credits. When opening a PR, wait for the
  `deploy-preview` commit status and give me the preview link.
- Production deploys don't post a GitHub status, so check the Netlify
  dashboard to confirm one published. From a session, a public site can be
  checked instead: the hashed bundle name in `index.html` changes when a new
  build is live.
- Skip builds that ship nothing: the `ignore` rule in `netlify.toml`
  (commented out by default) makes a merge that touches only docs or tests
  free. Keep its path list equal to what the build reads or publishes.
- **Function time limit:** Netlify documents 60 s, but in practice streamed
  functions were cut off at ~29–30 s (measured with a heartbeat function).
  Size every synchronous call to finish in under 25 s and enforce our own
  deadline, so a slow call ends with a clear error instead of a dropped
  connection. Longer work (e.g. one big model call) goes in a **background
  function** (`-background` file name, up to 15 min): the browser starts it
  with a random job id, the function writes its result to Netlify Blobs, and
  the browser polls a small status function that deletes the result once read.
- **Deploy Previews and secrets:** previews are free and are our default test
  step. But on the Free plan secrets can't be limited to production, so a
  preview build and its functions can read every secret. If a project holds a
  secret that can *change* something (e.g. a GitHub token with write access,
  or anything agents can trigger), turn Deploy Previews and branch deploys
  off, add a production-context check in code, test locally with fakes, and
  batch merges (stacked PRs, `ignore` rule) to keep credits down. Never run
  agent-writable code (tests, scripts) in the build: the build sees every
  secret too.
- The Netlify GitHub App has access to selected repos only. A new repo
  must be added (GitHub → Settings → Applications → Netlify → Configure)
  before Netlify can import it.
- Importing a repo publishes `main` straight away. A PR opened before the
  site was connected gets no preview until it receives a new commit.
- To pause production builds during early development, add
  `[context.production]` with `ignore = "exit 0"` to `netlify.toml`
  (skipped builds are free). It doesn't stop the first build on import.
- Environment variable changes only apply to deploys started afterwards;
  use "Retry deploy" after adding one.
- The Netlify Drawer (preview review toolbar) is blocked by our CSP and
  shows as a broken bar. Disable it under Project configuration → Developer
  settings → Continuous deployment → Collaboration tools; don't loosen the
  CSP for it.
- New projects start Private; "Make public" on the project overview is a
  separate step.

## Secrets and backends
- API keys never go in browser code. Keep them in Netlify environment
  variables (marked secret) and call the API from Netlify Functions in
  `netlify/functions/`. If a required variable is missing, fail closed
  (return an error) rather than running unprotected.
- Any public endpoint that spends money on an outside API needs a gate
  (at minimum a shared password checked in constant time).
- When serving files fetched from elsewhere from our own origin: allow-list
  content types, cap sizes, and send `X-Content-Type-Options: nosniff` plus
  `Content-Security-Policy: default-src 'none'; sandbox`, so nothing
  upstream can be served as a page on our site.
- Supabase: the publishable key (`sb_publishable_...`, formerly "anon") is
  public by design and is only safe with Row Level Security enabled on every
  table; the secret key (`sb_secret_...`, formerly `service_role`) bypasses
  RLS and is server-side only, like any other secret (avoid it if you can).
  Keep roles in a `profiles` table whose `role` column users can't update
  themselves, check the role server-side on every request, and run the
  dashboard's Security Advisor after each migration.
- Saved results that users can reopen later (e.g. paid API output): Netlify
  Blobs under a random retrieval code (60+ bits), as in simple-suno and
  AuditSwarm. Validate the code's format before any store lookup, and say
  plainly what is stored and who can read it.

## Claude API
- A Claude subscription (Pro/Max) does not pay for API calls: the API key
  bills prepaid credits in the Claude Console. Use a separate workspace for
  each app with a monthly spend limit, and keep auto-reload off.
- Rate limits: `max_tokens` doesn't count toward them. Fast mode
  (`speed: "fast"`) has its own, much smaller limit on new accounts, so don't
  make it the default. Retry 429/529 with backoff, honouring `retry-after`,
  and show the API's error text (it names the limit that was hit).
- Use structured outputs (zod schema) for anything code consumes, check
  `stop_reason` (refusal, max_tokens) before using the answer, and set
  `output_config.effort` explicitly. Model ids and API shapes change: check
  the `claude-api` skill rather than memory.
- Treat user- or agent-supplied text in prompts as untrusted data: wrap it in
  tags it can't close and tell the model it is data, not instructions.

## Template
- This repo was created from `TwoPedalMetal/claude-template`. When we learn
  something that would help future projects (a workflow rule, a session
  quirk, a setup default), offer to add it to the template via a PR there.
- On a new repo from the template, remind me to:
  - enable "Automatically delete head branches";
  - create a separate Anthropic workspace with a spend limit if the project
    calls the Claude API;
  - update the README, the meta description in `public/index.html`, and
    the CSP `connect-src` in `netlify.toml`;
  - give the Netlify GitHub App access to the new repo;
  - decide whether to make the Netlify project public.

## Sharing finished work
- Netlify: "Make public" on the project overview (otherwise every visitor,
  previews included, needs a Netlify login).
- GitHub: invite a reviewer via Settings → Collaborators (repo stays
  private), or Settings → General → Danger Zone → Change visibility to make
  it public. Before making a repo public, check its history for secrets and
  anything personal.

## Explaining to me
- After pushing or opening a PR, tell me what you did and give me the link.
- If something goes wrong (failed push, conflict), explain what happened
  and what my options are before doing anything risky.

## Agent team (KEV Radar)
- This repo has a team of Claude Code subagents in `.claude/agents/`, with
  shared skills in `.claude/skills/`. Roster, skills and review gates:
  `docs/expert-roster.md`. Product and architecture: `docs/README.md`.
- Course progress and the remaining steps (10–16, with manual setup):
  `docs/assignment-steps.md`. Update its status table as steps finish.
- Talk to the team through `@agent-orchestrator`. It plans work in waves and
  runs every expert whose inputs are ready **in parallel**; it waits only when
  one expert needs another's output.
- Experts can't start other agents (`disallowedTools: Agent`). They hand work
  back to the orchestrator, which passes it to the next expert and runs the
  peer reviews. All hand-offs go through the orchestrator.
- `npm test` includes `test/team.test.mjs`, which checks every agent's and
  skill's front matter. Agents added or changed during a session may not load
  until the next session.
