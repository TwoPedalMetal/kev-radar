# Architecture on record (summary; the decision log wins on any conflict)

Source of truth: docs/decision-log.md (D1–D28) and docs/06-architecture-and-agent-console.md, retrieved 2026-12-13.
External facts behind each decision are in `platform-constraints.md` (official sources, e.g. https://docs.netlify.com/build/functions/configuration/).

- **Static site** in `public/` (plain HTML, CSS, ES modules). Responsive web app, not a PWA (D1). Pages are separate HTML files (Radar, How it works, Resources, Account, Agents), no SPA router (D27).
- **KEV data**: browser fetches the GitHub mirror directly; no proxy function (D2). Rendered with `textContent`; strict CSP (D3).
- **KEV data layer** (D20): one pure module, `public/js/kev.mjs` (no DOM, injectable `fetch`), tested by `test/kev.test.mjs`. Defaults confirmed in D28: newest added first, cve.org link with NVD second, vendor-level picking with aliases. One Chrome/Chromium question that names Edge, Brave and Opera (D21).
- **Exposure checklist** (D15): Tier 1 product questions generated in the browser; Tier 2 condition questions as static JSON in `public/data/exposure/`, written by the vulnerability-analyst and published through Approve. Visitors cause no Claude calls, function runs or deploys.
- **Accounts**: Supabase Auth; sign-ups off until the admin setup is tested, then public sign-up as role `user` (D18, D16); only `super_admin` on the Agents page; `getUser` + role check in every function (D8, D19). `saved_stacks` table with owner-only RLS (D15); whether saving is opt-in is still open (Q21, default opt-in).
- **Browser auth** (D22): one pinned supabase-js browser bundle committed to `public/vendor/`, hash checked by a test; no build step.
- **No MFA** (D26): no `aal2` on Approve or job start. Remaining controls: `getUser` + role on every Approve, production-only gate, path allow-list (D23), server-side diff, `force: false` commit, Approve caps (D24). Residual risk: a stolen password or session can propose *and* Approve its own changes, up to 3 commits/day, to any allowed file under `public/` (including the Agents page HTML and modules it imports from outside `public/js/agents/`, so the console's code is not fully protected), until it is revoked.
- **Agents page** (super_admin only): Netlify functions call Claude with each agent's prompt from `.claude/agents/` (bundled via `included_files`); short turns stream under a 25 s deadline, long ones run as background jobs with Blobs + polling (D5). Proposals are stored server-side; Approve makes one atomic GitHub commit after path, size and cap checks (D9). Allow-list: `public/**` minus `public/js/agents/**`, `public/vendor/**`, `public/js/config.mjs`, plus `docs/**`, `test/**`, `README.md`; deny-list P7 still applies (D23). Caps: 3 Approves/day, 10/month (D24).
- **Secrets**: production-only Netlify env vars marked secret; functions fail closed; previews and branch deploys off; nothing agent-writable in the build (D4, D6).
- **Anonymity**: nothing personal in `public/`; a test guards it (D7).
- **CI** (D25): a GitHub Actions workflow runs `npm test` on PRs and pushes to `main`; added by hand at step 12 (agents can't edit `.github/`); sees no Netlify secrets.
- Open questions that may change this: decision-log Q1, Q2, Q5, Q7, Q8, Q10, Q12–Q15, Q19–Q22.
