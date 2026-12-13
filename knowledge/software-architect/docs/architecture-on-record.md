# Architecture on record (summary; the decision log wins on any conflict)

Source of truth: docs/decision-log.md (D1–D17) and docs/06-architecture-and-agent-console.md, as merged on 2026-12-13.
External facts behind each decision are in `platform-constraints.md` (official sources, e.g. https://docs.netlify.com/build/functions/configuration/).

- **Static site** in `public/` (plain HTML, CSS, ES modules). Responsive web app, not a PWA (D1).
- **KEV data**: browser fetches the GitHub mirror directly; no proxy function (D2). Rendered with `textContent`; strict CSP (D3).
- **Exposure checklist** (D15): Tier 1 product questions generated in the browser; Tier 2 condition questions as static JSON in `public/data/exposure/`, written by the vulnerability-analyst and published through Approve. Visitors cause no Claude calls, function runs or deploys.
- **Accounts**: Supabase Auth; sign-ups off until the admin setup is tested, then public sign-up as role `user` (D18, D16); only `super_admin` on the Agents page; `getUser` + role check in every function (D8, D19). `saved_stacks` table with owner-only RLS, opt-in (D15, Q21).
- **Agents page** (super_admin only): Netlify functions call Claude with each agent's prompt from `.claude/agents/` (bundled via `included_files`); short turns stream under a 25 s deadline, long ones run as background jobs with Blobs + polling (D5). Proposals are stored server-side; Approve makes one atomic GitHub commit after path, size and cap checks (D9).
- **Secrets**: production-only Netlify env vars marked secret; functions fail closed; previews and branch deploys off; nothing agent-writable in the build (D4, D6).
- **Anonymity**: nothing personal in `public/`; a test guards it (D7).
- Open questions that may change this: decision-log Q1–Q8, Q10–Q15, Q17, Q19, Q21, Q22.
