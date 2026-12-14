# Step 12 build plan (orchestrator)

Request: [step-12-request.md](step-12-request.md). Rules: skill
`team-protocol`, review gates in [expert-roster.md](expert-roster.md) § 5.
All experts work in one checkout on the working branch. **Only the
orchestrator commits, branches and opens PRs**; experts edit only the files
they own below and leave everything else alone (ask the orchestrator in the
report if another file needs a change).

## Delivery

- **PR A** (`claude/step12-radar`): the Radar, sign-in pages and callback,
  How it works, Resources, `netlify.toml`, Playwright/axe tests.
- **PR B** (`claude/step12-agents`, stacked on A): the Agents page
  (`public/agents/` except `callback/`) and `netlify/functions`, `netlify/lib`.

## Waves

| Wave | Experts (parallel) | Needs |
|---|---|---|
| 1 | Zelda (UX spec), Aloy (tokens + components), Lara (picker/paging logic, exposure loader), Samus (exposure data), Sora (sign-in + callback + vendored supabase-js), Isaac (saved lists), Mario (`netlify.toml` A) | request + docs only |
| 2 | Faith (Radar page, How it works, Resources), QA (Playwright/axe harness) | wave 1 |
| 3 | Reviews in parallel: Snake, Sora, Lara + Zelda, Samus + Snake, Aloy, Mario, Gordon; QA runs the suite → fixes → PR A | wave 2 |
| 4 | Alyx (Agents page + functions), Sora (guard `netlify/lib/auth.mjs`, the name in docs/06 § 5 and docs/09 § 1), Mario (`netlify.toml` B) | PR A committed |
| 5 | Reviews: Snake (can block), Sora (can block), Mario, Gordon; QA tests with fake GitHub/Supabase → fixes → PR B | wave 4 |

## File ownership (PR A)

| Owner | Files |
|---|---|
| Zelda (ux-designer-apple-hig) | `docs/design/ux-spec.md` (flows, states, microcopy for every page incl. the Agents page, How it works and Resources text) |
| Aloy (ui-designer-apple-liquid-glass) | `public/css/tokens.css`, `public/css/components.css` |
| Lara (kev-data-integrator) | `public/js/kev.mjs`, `public/js/picker.mjs`, `public/js/paging.mjs`, `public/js/exposure.mjs`, `test/kev.test.mjs`, `test/picker.test.mjs`, `test/paging.test.mjs`, `test/exposure.test.mjs` |
| Samus (vulnerability-analyst) | `public/data/exposure/**`, `test/exposure-data.test.mjs` |
| Sora (supabase-auth-engineer) | `public/js/config.mjs`, `public/js/auth.mjs`, `public/vendor/**`, `public/account/**`, `public/agents/callback/**`, `test/auth*.test.mjs`, `test/vendor.test.mjs` |
| Isaac (backend-engineer) | `public/js/saved-lists.mjs`, `test/saved-lists.test.mjs`, `supabase/**` (only if a migration change is needed; say so) |
| Mario (netlify-engineer) | `netlify.toml`, `test/netlify-config.test.mjs`, `README.md` (deploy + env var section) |
| Faith (responsive-web-engineer) | `public/index.html`, `public/js/radar.mjs`, `public/css/layout.css`, `public/how-it-works/**`, `public/resources/**`; removes `public/app.js`, `public/style.css` |
| QA (qa-engineer) | `package.json`, `package-lock.json`, `playwright.config.mjs`, `e2e/**`, `test/site.test.mjs` |

Playwright specs live in `e2e/*.spec.mjs` (run with `npm run test:e2e`),
not in `test/`: `node --test` runs everything under `test/`, and CI has no
browser yet (D25: the owner adds the CI lines).

## Interfaces (so wave 1 can work in parallel)

- `config.mjs`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (placeholders until
  step 13; a placeholder means "sign-in not configured", never a crash),
  `CALLBACK_PATH = "/agents/callback/"`.
- `auth.mjs`: `getSupabase()` (client or `null` when not configured),
  `currentUser()`, `onAuthChange(cb)`, `signUp`, `signIn`, `signOut`,
  `sendPasswordReset`, `updatePassword`, `signInWithGoogle`. Every call that
  takes a redirect passes `location.origin + CALLBACK_PATH` (P15).
- `saved-lists.mjs`: `createSavedLists({ storage, supabase, user })` →
  `list()`, `save(name, picks)`, `remove(id)`, `deleteMyData()`,
  `isOptedIn()`, `setOptIn(bool)`; errors carry a user-facing `message`
  (P17, size-cap message per Snake F4).
- `picker.mjs`: search-first matching (≤ 30 shown plus "N more"), "Most
  common" vendors, newest entries; built on `kev.mjs` `vendorIndex`/`searchVendors`.
- `paging.mjs`: render cap 25, "Show 25 more", "Showing X of N" (D50).
- `exposure.mjs`: Tier 1 from `kev.mjs` `tier1Questions`; Tier 2 lazily from
  `public/data/exposure/tier2/<vendor-slug>.json` via `parseTier2` (D56).
- CSS: Aloy's `tokens.css` and `components.css` define classes; Faith's
  `layout.css` does page layout only. Pages link all three.

## File ownership (PR B, branch `claude/step12-agents`)

| Owner | Files |
|---|---|
| Sora (supabase-auth-engineer) | `netlify/lib/auth.mjs` (the guard, docs/09 § 3), `test/guard.test.mjs` |
| Alyx (agent-console-engineer) | `public/agents/**` except `callback/`, `netlify/functions/**`, `netlify/lib/**` except `auth.mjs`, `test/agents-*.test.mjs`, `test/functions-*.test.mjs`, `e2e/agents*.spec.mjs` |
| Mario (netlify-engineer) | `netlify.toml`, `package.json`, `package-lock.json` (function dependencies), `test/netlify-config.test.mjs`, `README.md` |

Guard interface (Sora; Alyx codes against it): `export async function
requireSuperAdmin(request, { env = process.env, createClient, context, log, timeoutMs } = {})`
returns `{ ok: true, user }` or `{ ok: false, response }` (a `Response`
with the status from docs/09 § 3 and a generic JSON body). `createClient`
is injectable so tests use a fake Supabase. Every function passes the handler's Netlify `context`: the production check (D6) reads `context.deploy.context`, never an env var (docs/09 § 3).
