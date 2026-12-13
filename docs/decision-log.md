# Decision log

Status: **Decided** (rule already set, usually from CLAUDE.md or the brief),
**Proposed** (my recommendation, needs your OK), **Open** (needs your input).

## Decided

| # | Decision | Reason / source |
|---|---|---|
| D1 | Responsive web app, not a PWA (no install prompt, service worker or offline mode) | Brief |
| D2 | Browser fetches the KEV JSON directly from the GitHub mirror; no proxy function | CORS `*`, no key, saves credits [S1] |
| D3 | Feed data rendered with `textContent` only; strict CSP, no inline scripts | CLAUDE.md |
| D4 | API keys and tokens only in Netlify env vars (production, secret); functions fail closed | CLAUDE.md |
| D5 | Sync/streamed calls finish within 25 s with our own deadline; longer agent work in a background function + Blobs + polling | CLAUDE.md (~30 s observed) [S9][S11] |
| D6 | Deploy Previews and branch deploys off; production-context check in every function; nothing agent-writable runs in the build | CLAUDE.md; Free plan can't scope secrets per context [S13][S17] |
| D7 | Served site stays anonymous; `test/anonymity.test.mjs` guards `public/` | CLAUDE.md |
| D8 | Supabase Auth (email/password + Google), single super_admin role, RLS on every table | Brief; [S38] |
| D9 | Code changes are committed only after a human clicks Approve | Brief |
| D10 | The agent team lives in this repo (`.claude/agents`, `.claude/skills`, `knowledge/`, `docs/agent-brains.md`); no separate repo | Assignment steps 6–9 and hand-in list [S44] |
| D11 | Each assignment step lands as a PR to `main`, not a direct push as the assignment shows | CLAUDE.md |
| D12 | Roster: the assignment's required roles only, with the mobile/PWA expert replaced by a responsive-web expert; no optional extras (decided 2026-12-13, was Q9) | You; see [expert-roster.md](expert-roster.md) |
| D13 | Add a `vulnerability-analyst` agent (opus) that reads a KEV entry's CVE record and vendor advisories to list exposure preconditions (versions, features or settings that must be enabled, network reach, authentication, user interaction) with sources and a confidence level. It never says a business is "not affected"; KEV entries are exploited in the wild regardless | You, 2026-12-13 |
| D14 | No separate backend engineer yet: the database is one `profiles` table with RLS, owned by supabase-auth-engineer. **Trigger to add one:** any second table or server-side data feature (saved vendor lists per user, stored exposure notes in Postgres, an audit log, scheduled jobs) | 2026-12-13 |
| D15 | **Exposure checklist and saved vendor lists** ([08](08-exposure-checklist.md)): browser-only yes/no questions (Tier 1 generated from the feed, Tier 2 authored by the analyst as reviewed static files); only "No" sets an entry aside; signed-in users can save vendor lists and answers in Supabase with owner-only RLS. Visitors never trigger Claude calls, functions or deploys | You, 2026-12-13 |
| D16 | Public sign-up on (role `user`), once the admin work is done (D18); only `super_admin` uses the Agents page (was Q18) | Needed for per-user saved lists |
| D17 | A `backend-engineer` agent joins in step 11 (D14 trigger met by the `saved_stacks` table) | 2026-12-13 |
| D18 | **Sign-ups stay off until the admin work is done.** "Allow new users to sign up" is off from the day the Supabase project is created. You turn it on by hand (D16) only after your super_admin account exists, ~~MFA is on~~ (MFA dropped, see D26), and a second, normal account has been shown to get "no access" on the Agents page. At the latest before step 14's sign-up test | You, 2026-12-13 |
| D19 | **Functions check the user with `supabase.auth.getUser(token)` on every request**, then read `profiles.role`. `getClaims` is not used. Supabase says `getUser` "should always be used when checking for user authorization on the server": it asks the Auth server, so a signed-out, deleted or banned user is refused at once. `getClaims` only checks the signature locally and trusts the token until it expires. The extra round trip (well under a second) doesn't matter: only the super_admin calls functions | 2026-12-13 [S41][S66] |
| D20 | **KEV data layer built ahead of step 12** as one pure ES module, `public/js/kev.mjs` (no DOM, no network except an injectable `fetch`), tested by `test/kev.test.mjs`. It covers fetch (own 20 s deadline, 16 MB and 20,000-entry caps, `credentials: "omit"`, errors with a `kind` the UI can word), validation (real calendar dates, duplicate CVE ids dropped, only known fields copied), vendor index and aliases, filters, sorts, BOD 26-04 wording, Tier 1 questions, Tier 2 file validation and the answer rules of docs/08 § 4. It applies the current defaults of Q3 (newest first; due date as an option), Q4 (cve.org, NVD as second link) and Q6 (vendor picking with aliases); each is a one-line change if you choose otherwise. No page uses it yet and `netlify.toml` (CSP) is unchanged; step 12 wires the UI to it | 2026-12-13, done while you were offline; needs no secrets or backend |
| D21 | **One Chrome/Chromium question that names other browsers** (was P13): "Do you use Google Chrome or another Chromium-based browser (for example Microsoft Edge, Brave or Opera)?" covers every Google KEV product whose name contains "Chrom". Naming Edge, Brave and Opera makes a mistaken "No" less likely, since Chromium bugs usually reach them too. Already implemented in `public/js/kev.mjs` | You, 2026-12-13 |
| D22 | **supabase-js in the browser without a build step:** commit one pinned supabase-js browser bundle to `public/vendor/` (exact version, at least 14 days old, reason stated), with a test that checks its hash against the pinned version. Rejected: hand-written `fetch` calls to Supabase Auth (we would own token refresh and OAuth/PKCE code); an esbuild build step (a build tool and a build that runs repo code) | You, 2026-12-13. Trade-off: updates are manual (replace file, update hash); the test catches a silent change |
| D23 | **Approve path allow-list:** `public/**` minus `public/agents/**`, `public/agents.html` (was `public/js/agents/**`, refined by D29), `public/vendor/**` and `public/js/config.mjs`, plus `docs/**`, `test/**` and `README.md`; everything else refused, and the P7 deny-list still applies (was P7). The console can't rewrite its own code, the vendored library or the config, but can still change the public site, so the step-15 demo works. Rejected: a narrower data-only list | You, 2026-12-13. Trade-off: an approved proposal can still change any other page or script under `public/`, so the human diff review stays the main control |
| D24 | **Approve caps: 3 per day, 10 per month** (≈ 150 of the 300 Free credits at 15 per deploy), instead of the 5/day, 14/month default (was Q11) | You, 2026-12-13. Leaves room for merges from Claude Code sessions; a busy month may hit the cap |
| D25 | **CI:** a GitHub Actions workflow runs `npm test` on PRs and on pushes to `main` (was Q17). You add it by hand at step 12; agents can't edit `.github/`. It sees no Netlify secrets | You, 2026-12-13. Tests run outside sessions too; the workflow file is one more thing to keep pinned |
| D26 | **No MFA (`aal2`) on Approve or job start** (rejected; recommended in the architecture review). Reason: overengineered for a class project. Controls that remain: fresh `getUser` + role check on every Approve (D19); `super_admin` role not self-updatable; production-only gate (D6); path allow-list with the D23 exclusions as refined by D29 (`public/agents/**`, `public/agents.html`, `public/vendor/**`, `public/js/config.mjs`); diff computed server-side; `force: false` commit with the stored base SHA (P5); token without Workflows permission (P6); Approve caps (D24); branch ruleset on `main` (**[UNVERIFIED]** on a private Free repo, see [04](04-github-rest-api.md) § 5). Supersedes the MFA part of D18 | You, 2026-12-13. **Residual risk:** a stolen password or session can propose *and* Approve its own changes, up to 3 commits/day (D24), to any allowed file under `public/` (since D29 not the Agents page itself, but any Radar/Account script under `public/js/**`, which shares the origin and can read the stored session), until it is revoked; human diff review is the main remaining control. Can be revisited (e.g. before the repo or site gets wider use) |
| D27 | **Pages are separate HTML files** (Radar, How it works, Resources, Account, Agents (`public/agents/`, D29)), no SPA router | You, 2026-12-13. Simpler, works with plain links and the CSP; shared header/nav is repeated per file |
| D28 | **`kev.mjs` defaults confirmed** (D20): newest added first, due date as a sort option (was Q3); CVE link to cve.org with NVD as a second link (was Q4); vendor-level picking with aliases (was Q6, P2) | You, 2026-12-13. No code change needed |
| D29 | **The Agents page lives entirely in a protected folder, `public/agents/`** (refines D23 and D27; replaces `agents.html` and `public/js/agents/**` from the earlier file plan). The page is `public/agents/index.html` (served at `/agents/`) with its scripts under `public/agents/`. Every subresource it loads comes only from the protected set: `public/agents/**`, `public/vendor/**` (pinned supabase-js, D22) and `public/js/config.mjs`; it imports nothing else from `public/js/**`, so any helper it needs (auth/session, DOM helpers) is its own copy under `public/agents/`. A test, added when the page is built, checks that every `<script src>`, `import`, `<link href>` (stylesheets, icons, manifest), `<img src>`, and `url(...)`/`@import` in its CSS under `public/agents/**` resolves inside the protected set (so an approved CSS change can't hide diff lines). Links to the page always use `/agents/` with the trailing slash. D23's protected list becomes `public/agents/**`, `public/agents.html`, `public/vendor/**`, `public/js/config.mjs` (matched case-insensitively; `public/agents.html` because Netlify might serve it for `/agents` before `agents/index.html`, serving order **[UNVERIFIED]**); the protected folders and every folder above them (`public/agents`, `public/vendor`, `public`, `public/js`) are refused as whole-tree targets, while files beside them such as `public/index.html` stay allowed (reference: knowledge/security-engineer/examples/path-policy.mjs). Found by security-engineer: under D23 an approved change could rewrite the Agents page HTML or a module it imports from outside `public/js/agents/` | You, 2026-12-13. Trade-off: a little duplicated helper code. **Residual risk:** all pages share one origin, so an approved change to any other allowed page or script under `public/` (e.g. a Radar or Account script under `public/js/**`) can still read the Supabase session from `localStorage` when the admin visits those pages (a service worker registered from an allowed script can't take over `/agents/`: the CSP sets `worker-src 'none'` and `child-src 'none'`, D30). D29 stops the console itself being rewritten but does not close same-origin session theft; human diff review stays the main control. Can be revisited |
| D30 | **CSP sets `worker-src 'none'` and `child-src 'none'`**: no service workers or web workers on the site (KEV Radar is not a PWA and uses none). Closes the D29 gap where an approved script could register a service worker with scope `/` and serve its own `/agents/` page and scripts on later visits (in browsers that support `worker-src`; `child-src 'none'` covers older ones). `netlify.toml` and `_headers` are on the P7 deny-list and a `<meta>` CSP can only add restrictions, so Approve can't undo it; `test/site.test.mjs` checks every CSP in `netlify.toml`. Function responses don't get these headers **[UNVERIFIED]**, so functions send JSON with their own `default-src 'none'; sandbox` CSP. Found by security-engineer | You, 2026-12-13. Trade-off: a worker (e.g. for offline use or parsing the feed off the main thread) would need a new decision and a narrower `worker-src` |

## Proposed

| # | Proposal | Why |
|---|---|---|
| P1 | Describe due dates as **CISA federal due dates under BOD 26-04** (not BOD 22-01, which was revoked 2026-06-10) | [S5][S7] |
| P2 | ~~Pick by vendor~~: decided, see D28 | |
| P3 | Show `forensicTriage` as a badge ("CISA requires forensic triage for federal agencies") | New field [S3] |
| P4 | CVE link built from validated `cveID` | Avoids trusting URLs from `notes` |
| P5 | Commit via the Git Database API (one atomic commit per Approve) with `force: false` | [S34] |
| P6 | Fine-grained PAT: this repo only, Contents R/W only, no Workflows, 90-day expiry | [S33] |
| P7 | Path allow/deny list for proposals; deny `netlify/**`, `netlify.toml`, `.github/**`, `package*.json`, `.npmrc`, `CLAUDE.md`, agent prompts. Allow-list decided in D23; this deny-list still applies | Token can otherwise write function code |
| P8 | Role in `profiles.role`, no JWT hook; check role server-side on every request (token check: D19) | [S38][S41] |
| P9 | ~~Sign-ups disabled~~: superseded by D16 and D18 (off until the admin work is done, then on) | |
| P10 | Blobs with strong consistency for jobs and proposals; idempotent background job | [S11][S12] |
| P11 | 2 Netlify rate-limit rules (chat/jobs start; status) + own counters in Blobs | Free plan cap [S16] |
| P12 | No Supabase secret key in Netlify at all (role read with the user's own token) | Fewer secrets |
| P13 | ~~Chrome question wording~~: decided, see D21 | |

## Open (decisions needed from you)

| # | Question | Options / my default |
|---|---|---|
| Q1 | Netlify plan: stay on **Free** (secrets visible to all contexts → previews off) or Pro (per-context scopes)? | Default: Free, previews off |
| Q2 | Accept the BOD 26-04 correction and the "federal due date, not your legal deadline" wording? | Default: yes |
| Q3 | ~~Default ranking~~ | Resolved: D28 |
| Q4 | ~~CVE link target~~ | Resolved: D28 |
| Q5 | Show `forensicTriage` and the long `requiredAction` text in full or collapsed? | Default: badge + collapsed text |
| Q6 | ~~Vendor-level picking~~ | Resolved: D28 |
| Q7 | Role storage: `profiles.role` (simpler) or `user_roles` + JWT hook (matches our supabase-template)? | Default: `profiles.role` |
| Q8 | Google sign-in needed at launch, or email/password + TOTP first? | Default: both, as briefed; Google adds an OAuth app to manage |
| Q9 | ~~Roster~~ | Resolved: D12 |
| Q10 | Monthly spend limit for the `kev-radar` workspace (same Console organization as AuditSwarm, new workspace and key). Models are chosen per agent in step 9 | Default: $20/month, auto-reload off |
| Q11 | ~~Approve caps~~ | Resolved: D24 |
| Q12 | Site-wide compute budget for background jobs (e.g. 180 function-minutes/month ≈ 30 credits)? | Default: 180 min |
| Q13 | GitHub token expiry (30/60/90 days) | Default: 90 |
| Q14 | Repo private or public? (A public repo means agents' read tools need no token, but history must be checked first) | Default: private |
| Q15 | Credit CISA on the Resources page and link the KEV tip address, or no contact addresses on the site at all? | Default: credit CISA, link the KEV page, no email addresses |
| Q16 | ~~Assignment text~~ | Resolved: you shared the page [S44] |
| Q17 | ~~Tests in GitHub Actions~~ | Resolved: D25 |
| Q18 | ~~Sign-up policy~~ | Resolved: D16, D18 |
| Q19 | New dev dependencies for tests: `@playwright/test` and `@axe-core/playwright` (pinned, ≥ 14 days old) | Default: yes, added in step 12 |
| Q20 | ~~Where exposure notes appear~~ | Resolved: D15 (reviewed static files, batched). Whether the live analyst may fetch advisories from the web: step 8 showed that configuration preconditions come from vendor advisories, not CVSS vectors, so the analyst needs advisory text. Proposed: a fetch tool limited to an allow-list (cvelistV5 on raw.githubusercontent.com, vendor PSIRT sites added per vendor), responses size-capped and wrapped as untrusted data. Your call |
| Q21 | Saving for signed-in users: on by default or opt-in? | Default: opt-in |
| Q22 | Which CVEs get Tier 2 condition questions first? | Default: ransomware-known, then added in the last 12 months, then your vendors |
