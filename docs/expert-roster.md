# KEV Radar — Expert roster (agent team)

Assignment step 6 [S44]. Decided 2026-12-13: the assignment's required
roles, with the mobile/PWA expert replaced by a **responsive-web expert**
because KEV Radar is not a PWA (D12), plus a **vulnerability analyst** that
works out what a vulnerability needs before it can be exploited (D13). A
separate backend engineer is not added yet (D14).

> **Architecture on record:** a static front end on Netlify. The browser
> fetches CISA's KEV JSON directly from the GitHub mirror (no key, CORS `*`).
> Netlify Functions exist only for the Agent Console (Claude API, GitHub
> commits, job status), and every function checks the Supabase token and the
> super_admin role first and fails closed. No other servers. See
> [06-architecture-and-agent-console.md](06-architecture-and-agent-console.md).

These agents will live in `.claude/agents/` (step 7) and their shared skills
in `.claude/skills/`. Names, models and personalities are in
[agent-brains.md](agent-brains.md) (step 9); the models below match it. The
Agents page in the deployed app lists these same agents.

## 1. The team at a glance

| # | Agent (file name) | Proposed model | One-line job |
|---|---|---|---|
| 1 | `orchestrator` | opus | Runs the team: splits goals into tasks, launches every ready expert in parallel, routes hand-offs and reviews, decides when work is done. |
| 2 | `agent-builder` (meta agent) | sonnet | Builds and improves the other agents and skills: front matter, prompts, skill files, knowledge-folder layout. |
| 3 | `software-architect` | opus | Owns the overall design and module boundaries, and keeps the app "static + a few functions". |
| 4 | `kev-data-integrator` | sonnet | Owns the KEV feed: fetch, schema validation, vendor/product matching and aliases, sorting, and accurate BOD 26-04 wording. |
| 5 | `responsive-web-engineer` | sonnet | Makes every page work from a small phone to desktop: layout, touch targets, loading the 1.9 MB feed quickly; no PWA features. |
| 6 | `security-engineer` | opus | Threat-models and reviews anything touching secrets, auth, GitHub, CSP, the path lists or prompt injection; can block a change. |
| 7 | `agent-console-engineer` | opus | Builds the Agents page: agent list, streamed chat, background jobs, proposals and diffs, Approve → atomic GitHub commit. |
| 8 | `ui-designer-apple-liquid-glass` (**Aloy**) | sonnet | Owns the look: tokens, colour, type, glass materials, badges, while keeping contrast and legibility. |
| 9 | `ux-designer-apple-hig` (**Zelda**) | sonnet | Owns the flows: vendor picking, reading results, explaining due dates, error states, the review-and-approve experience. |
| 10 | `qa-engineer` | sonnet | Owns tests and the quality gate: Node tests, Playwright with mocks at three viewports, axe scans, function tests with fakes. |
| 11 | `netlify-engineer` | sonnet | Owns `netlify.toml`, headers/CSP, functions config and limits, Blobs, env vars, deploy settings and the credit budget. |
| 12 | `vulnerability-analyst` | opus | Reads a KEV entry's advisories and CVE record to work out exposure preconditions (affected versions, features or settings that must be on, network reach, authentication, user interaction) and the quick checks a small business can do. |
| 13 | `supabase-auth-engineer` | opus | **Added in step 11:** sign-in (email/password, Google), the `profiles` role table with RLS, and the per-request token-and-role check. |
| 14 | `backend-engineer` | sonnet | **Added in step 11** (D17): the `saved_stacks` table, migrations, RLS tests and data deletion for the exposure checklist. |

### Roles considered and not added

| Considered | Covered by | Why not separate |
|---|---|---|
| Accessibility specialist | QA (axe gate) + Zelda + Aloy | WCAG 2.2 AA is a shared skill; QA enforces it |
| Content / technical writer | kev-data-integrator (How it works wording) + each agent for its own docs | The How it works and Resources pages are small |
| Product manager | You + orchestrator | Product decisions stay with you |

## 2. Agent profiles and skills

Skill IDs refer to § 3. Each agent preloads exactly these skills through its
`skills:` front matter. Only the orchestrator delegates; every hand-off goes
through it.

1. **`orchestrator`**: plans, delegates, sequences hand-offs, enforces the
   definition of done, reports to you.
   Skills: `kev-radar-context`, `change-proposal-protocol`, `team-protocol`,
   `claude-code-agent-authoring`, `github-workflow`
2. **`agent-builder`**: creates and tunes agents and skills; turns mistakes
   into prompt or skill fixes.
   Skills: `kev-radar-context`, `change-proposal-protocol`, `team-protocol`,
   `claude-code-agent-authoring`, `kev-claude-api`
3. **`software-architect`**: system design, file layout, cross-cutting
   reviews.
   Skills: `kev-radar-context`, `change-proposal-protocol`, `kev-catalog`,
   `web-platform-vanilla`, `netlify-functions-blobs`, `netlify-config-deploy`,
   `kev-claude-api`, `secure-by-design`
4. **`kev-data-integrator`**: the data layer and its wording.
   Skills: `kev-radar-context`, `change-proposal-protocol`, `kev-catalog`,
   `web-platform-vanilla`, `testing-node-playwright`,
   `vulnerability-exposure-analysis`
5. **`responsive-web-engineer`**: layouts and performance on every screen
   size.
   Skills: `kev-radar-context`, `change-proposal-protocol`,
   `responsive-layout`, `web-platform-vanilla`, `apple-hig`,
   `accessibility-wcag22`, `testing-node-playwright`
6. **`security-engineer`**: threat model and blocking reviews.
   Skills: `kev-radar-context`, `change-proposal-protocol`, `secure-by-design`,
   `agent-console-security`, `github-workflow`, `netlify-functions-blobs`,
   `netlify-config-deploy`, `kev-claude-api`, `vulnerability-exposure-analysis`,
   `supabase-auth`
7. **`agent-console-engineer`**: the Agents page end to end.
   Skills: `kev-radar-context`, `change-proposal-protocol`, `kev-claude-api`,
   `claude-code-agent-authoring`, `github-workflow`, `agent-console-security`,
   `secure-by-design`, `netlify-functions-blobs`, `web-platform-vanilla`,
   `accessibility-wcag22`, `testing-node-playwright`, `supabase-auth`
8. **`ui-designer-apple-liquid-glass` (Aloy)**: visual system as CSS custom
   properties and components.
   Skills: `kev-radar-context`, `change-proposal-protocol`,
   `liquid-glass-visual-design`, `apple-hig`, `accessibility-wcag22`,
   `responsive-layout`, `web-platform-vanilla`
9. **`ux-designer-apple-hig` (Zelda)**: flows, information architecture,
   wording of states.
   Skills: `kev-radar-context`, `change-proposal-protocol`, `apple-hig`,
   `accessibility-wcag22`, `kev-catalog`, `responsive-layout`,
   `liquid-glass-visual-design`, `vulnerability-exposure-analysis`
10. **`qa-engineer`**: test pyramid and release gate.
    Skills: `kev-radar-context`, `change-proposal-protocol`,
    `testing-node-playwright`, `accessibility-wcag22`, `kev-catalog`,
    `responsive-layout`, `agent-console-security`
11. **`netlify-engineer`**: platform config and deploy.
    Skills: `kev-radar-context`, `change-proposal-protocol`,
    `netlify-config-deploy`, `netlify-functions-blobs`, `secure-by-design`,
    `github-workflow`
12. **`vulnerability-analyst`**: exposure preconditions per CVE, with
    sources and a confidence level; never declares a business "not
    affected".
    Skills: `kev-radar-context`, `change-proposal-protocol`, `kev-catalog`,
    `vulnerability-exposure-analysis`, `agent-console-security`
13. **`supabase-auth-engineer` (Sora)** (step 11): who may open the Agents
    page: sign-in, `profiles` + RLS, the sign-up trigger, redirect URLs and the
    per-request check spec; can block a change.
    Skills: `kev-radar-context`, `change-proposal-protocol`,
    `supabase-auth`, `agent-console-security`, `netlify-functions-blobs`,
    `secure-by-design`
14. **`backend-engineer` (Isaac)** (step 11, D17): `saved_stacks`, migrations,
    RLS tests and data deletion; hands auth and role questions to Sora.
    Skills: `kev-radar-context`, `change-proposal-protocol`, `supabase-auth`,
    `secure-by-design`, `testing-node-playwright`

## 3. Skill catalog

Each skill becomes `.claude/skills/<skill-id>/SKILL.md`. Skills hold the
shared how-to, so two agents never carry two versions of the same rule.
Source material is the research in `docs/` (doc numbers in brackets).

| Skill ID | What it contains | Shared by |
|---|---|---|
| `kev-radar-context` | Product brief, architecture on record, glossary (KEV, BOD 26-04, CVE, CWE), links into `docs/` | All agents |
| `change-proposal-protocol` | How to propose code: small diffs, allowed paths only, tests included, summary format; never commit directly; Approve is human-only | All agents |
| `team-protocol` | Hand-off format, who reviews what (§ 4), definition of done, when to ask you | orchestrator, agent-builder |
| `claude-code-agent-authoring` | `.claude/agents` front matter, skill format, knowledge-folder layout, prompt style | orchestrator, agent-builder, agent-console-engineer |
| `kev-claude-api` | Models and aliases, effort, tool use (`auto` + `strict`), structured outputs, streaming, stop reasons, refusals, errors, spend (doc 03) | agent-builder, architect, security, agent-console |
| `kev-catalog` | Feed URL and headers, schema, validation rules, vendor aliases, edge cases, BOD 26-04 wording for small businesses (doc 01) | architect, kev-data, Zelda, QA |
| `web-platform-vanilla` | HTML/CSS/ES module conventions, no framework, `fetch` + `AbortController`, `textContent` only, no inline scripts/styles | architect, kev-data, responsive-web, agent-console, Aloy |
| `responsive-layout` | Breakpoints, table-to-card pattern, touch targets, no horizontal scroll, loading states, feed parse performance (doc 07 § 5) | responsive-web, Aloy, Zelda, QA |
| `netlify-config-deploy` | `netlify.toml`, headers and CSP, `ignore` rule, deploy contexts, previews off, credits (doc 02) | netlify, architect, security |
| `netlify-functions-blobs` | v2 functions, 25 s deadline, streaming, background jobs, Blobs with strong consistency, rate-limit rules, `included_files` (doc 02) | netlify, agent-console, architect, security, supabase-auth |
| `github-workflow` | Fine-grained PAT scope, Git Database API atomic commit, Approve checks, branch/PR rules (doc 04) | agent-console, security, netlify, orchestrator |
| `secure-by-design` | Secrets only in env vars, fail closed, least privilege, input validation, logging without secrets, anonymity of the served site | security, agent-console, architect, netlify, supabase-auth, backend |
| `agent-console-security` | Path allow/deny lists, approve and usage caps, production-context check, prompt-injection handling, untrusted-data wrapping | security, agent-console, QA, supabase-auth |
| `apple-hig` | Human Interface Guidelines points that apply on the web: layout, navigation, feedback, touch targets | Zelda, Aloy, responsive-web |
| `liquid-glass-visual-design` | Glass materials with `backdrop-filter`, fallbacks for reduced transparency/motion, contrast rules, system fonts | Aloy, Zelda |
| `accessibility-wcag22` | WCAG 2.2 AA checklist for this app: contrast, target size, focus, colour-not-alone badges, live regions (doc 07 § 4) | Zelda, Aloy, QA, responsive-web, agent-console |
| `testing-node-playwright` | `node --test` with mocks and fake timers, Playwright route mocks and fixtures, axe scans, function fakes; nothing runs in the Netlify build (doc 07) | QA, kev-data, responsive-web, agent-console, backend |
| `vulnerability-exposure-analysis` | How to read a CVE/NVD record, CVSS vector and vendor advisory for exploitation preconditions; output format; confidence levels; wording rules | vulnerability-analyst, kev-data, security, Zelda |
| `supabase-auth` | Keys, sign-in flows, `profiles` + RLS, `saved_stacks`, `getUser` + role check (doc 05, D19, D34, D44) | supabase-auth-engineer, backend-engineer, security, agent-console |

That is 19 skills (the 19th, `supabase-auth`, joined in step 11; Beach Day
had 25). The KEV
work needs no separate scoring, PWA or install-behaviour skills.

### Skill matrix

Columns: **Orc** orchestrator · **Meta** agent-builder · **Arch** architect ·
**KEV** kev-data-integrator · **RW** responsive-web · **Sec** security ·
**AC** agent-console · **Aloy** UI · **Zelda** UX · **QA** · **Net** netlify ·
**VA** vulnerability-analyst · **Auth** supabase-auth-engineer ·
**BE** backend-engineer (Auth and BE added in step 11)

| Skill | Orc | Meta | Arch | KEV | RW | Sec | AC | Aloy | Zelda | QA | Net | VA | Auth | BE |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| kev-radar-context | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| change-proposal-protocol | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| team-protocol | ● | ● | | | | | | | | | | | | |
| claude-code-agent-authoring | ● | ● | | | | | ● | | | | | | | |
| kev-claude-api | | ● | ● | | | ● | ● | | | | | | | |
| kev-catalog | | | ● | ● | | | | | ● | ● | | ● | | |
| web-platform-vanilla | | | ● | ● | ● | | ● | ● | | | | | | |
| responsive-layout | | | | | ● | | | ● | ● | ● | | | | |
| netlify-config-deploy | | | ● | | | ● | | | | | ● | | | |
| netlify-functions-blobs | | | ● | | | ● | ● | | | | ● | | ● | |
| github-workflow | ● | | | | | ● | ● | | | | ● | | | |
| secure-by-design | | | ● | | | ● | ● | | | | ● | | ● | ● |
| agent-console-security | | | | | | ● | ● | | | ● | | ● | ● | |
| apple-hig | | | | | ● | | | ● | ● | | | | | |
| liquid-glass-visual-design | | | | | | | | ● | ● | | | | | |
| accessibility-wcag22 | | | | | ● | | ● | ● | ● | ● | | | | |
| testing-node-playwright | | | | ● | ● | | ● | | | ● | | | | ● |
| vulnerability-exposure-analysis | | | | ● | | ● | | | ● | | | ● | | |
| supabase-auth | | | | | | ● | ● | | | | | | ● | ● |

## 4. How the team works

1. **You → orchestrator**: a goal ("add a 'ransomware only' filter").
2. **Orchestrator** splits it and launches ready experts in parallel, e.g.
   Zelda (flow) and kev-data-integrator (data) together → Aloy (visuals) →
   responsive-web → QA → security (if secrets, functions, headers or paths
   are touched) → netlify (config).
3. Code changes follow `change-proposal-protocol`. In Claude Code sessions
   that means a PR; on the live Agents page it means `propose_change` → you
   review the diff → **Approve** commits. Agents never hold the GitHub token.
4. **agent-builder** turns repeated mistakes into prompt or skill fixes,
   through the same review path.

## 5. Mandatory review gates

| A change touches… | Must be reviewed by |
|---|---|
| `netlify/**`, `netlify.toml`, headers/CSP, env vars | security-engineer + netlify-engineer |
| Agent Console auth, path lists, caps, GitHub code | security-engineer (can block) |
| Supabase sign-in, the role check, `profiles`/RLS SQL, redirect URLs, `supabase/**` | supabase-auth-engineer + security-engineer (can block); `saved_stacks` changes also backend-engineer, who re-runs the SQL harness |
| KEV parsing, aliases, due-date or ransomware wording | kev-data-integrator + Zelda |
| Exposure notes or any wording about who is affected | vulnerability-analyst + security-engineer |
| Visual tokens and components | Aloy + QA accessibility scan |
| Layout breakpoints | responsive-web-engineer + QA viewport tests |
| `.claude/agents/**`, `.claude/skills/**`, `knowledge/**` | agent-builder + orchestrator (and never via the live Agents page) |
| Anything merging to `main` | QA green; you merge |
