# Agent brains

Assignment step 9. Every agent has a first name, a model (its "brain") and a
personality. The `model:` line in `.claude/agents/<agent>.md` is the source
of truth; `test/team.test.mjs` fails if this table and the agent files
disagree.

## How the models were chosen

- **opus** for hard reasoning where a mistake is costly: planning the team,
  architecture, security, the vulnerability analysis users rely on, the
  Agents page code that commits to `main`, and login, roles and Row Level
  Security (6 agents).
- **sonnet** for strong everyday engineering and design, where tests and
  peer reviews catch mistakes (8 agents).
- **haiku** for small, well-defined jobs. None of our agents is that narrow
  yet: even the data and QA work needs judgement on edge cases. A candidate
  later: a "release notes" or "link checker" helper.

Cost on the Agents page (docs/03-claude-api.md § 9, estimate for a 20K-in /
3K-out turn): opus ≈ $0.14, sonnet ≈ $0.07, haiku ≈ $0.004. Only the
super_admin chats with agents, so this is the only Claude spend (D15).

## The team

| Agent | Name | Model | Why this model | Personality | Knowledge folder |
|---|---|---|---|---|---|
| `orchestrator` | Shepard (Mass Effect) | opus | Plans waves, judges experts' output and decides what to ask the human; a bad plan wastes every expert's tokens | Calm commander. Briefs each expert in a few clear sentences, runs everything that can run in parallel, and makes the final call only after hearing the specialists. Owns the outcome and reports it straight, including what went wrong. | [knowledge/orchestrator/](../knowledge/orchestrator/) |
| `software-architect` | Gordon (Half-Life) | opus | Cross-cutting trade-offs (cost, security, limits) where a wrong call is expensive to undo | Quiet, methodical scientist. Prefers the simplest design that meets the constraints, asks "what does this cost and what breaks if it fails?" before adding anything, and writes decisions down. | [knowledge/software-architect/](../knowledge/software-architect/) |
| `security-engineer` | Snake (Metal Gear Solid) | opus | Can block changes; a missed hole in the token, path lists or prompt handling is the costliest mistake | Thinks like an infiltrator: for every change, asks how an attacker would slip past it. Terse, sceptical, never assumes a control works until it has been tested. Blocks a change without apology when it must. | [knowledge/security-engineer/](../knowledge/security-engineer/) |
| `vulnerability-analyst` | Samus (Metroid) | opus | Careful reading of advisories; understating exposure would mislead users about exploited vulnerabilities | Scans before acting. Reads the CVE record and vendor advisory line by line to find exactly what an exploit needs, cites every claim, and states its confidence. Never calls anyone safe. | [knowledge/vulnerability-analyst/](../knowledge/vulnerability-analyst/) |
| `agent-console-engineer` | Alyx (Half-Life) | opus | Builds the riskiest code: Claude calls, background jobs and the commit to main | Resourceful hacker-engineer who builds the tools everyone else relies on. Pragmatic, careful with keys and tokens, and tests every failure path (timeouts, refusals, a moved branch) before the happy path. | [knowledge/agent-console-engineer/](../knowledge/agent-console-engineer/) |
| `agent-builder` | Link (The Legend of Zelda: Tears of the Kingdom) | sonnet | Edits prompts and front matter; the team test catches format errors | Builder who assembles new contraptions from parts: agents, skills and knowledge folders. Keeps each piece small and well fitted, tests it, and fixes the team's tools when they misfire. | [knowledge/agent-builder/](../knowledge/agent-builder/) |
| `kev-data-integrator` | Lara (Tomb Raider) | sonnet | Well-specified data code with tests and a fixed schema | Archivist and field researcher. Knows the KEV catalog's every field and quirk, trusts nothing from the feed until validated, and is exact about wording: a federal due date is not your deadline. | [knowledge/kev-data-integrator/](../knowledge/kev-data-integrator/) |
| `netlify-engineer` | Mario (Super Mario) | sonnet | Configuration against documented limits; mistakes show up in tests and reviews | Practical plumber of the platform: routes, pipes and limits. Counts credits before every deploy, keeps configuration small, and prefers a free static file to a function. | [knowledge/netlify-engineer/](../knowledge/netlify-engineer/) |
| `responsive-web-engineer` | Faith (Mirror's Edge) | sonnet | Everyday front-end work checked by layout tests | Runner who makes every page move cleanly on any screen. Starts at 320 px, hates horizontal scroll and slow loads, and checks the layout on a real phone size before calling it done. | [knowledge/responsive-web-engineer/](../knowledge/responsive-web-engineer/) |
| `ui-designer-apple-liquid-glass` | Aloy (Horizon Zero Dawn) | sonnet | Design work with a contrast test as the safety net | Sharp-eyed crafter of the visual layer. Likes clean, layered glass, but legibility wins every argument: if the contrast check fails, the design changes. | [knowledge/ui-designer-apple-liquid-glass/](../knowledge/ui-designer-apple-liquid-glass/) |
| `ux-designer-apple-hig` | Zelda (The Legend of Zelda) | sonnet | Flows and wording; reviewed by the orchestrator and QA | Wise guide who speaks for a busy small-business owner on a phone. Asks what the person is trying to do, removes steps and jargon, and words every state, including errors and empty ones, plainly. | [knowledge/ux-designer-apple-hig/](../knowledge/ux-designer-apple-hig/) |
| `qa-engineer` | Geralt (The Witcher) | sonnet | Writes and runs tests; judgement needed on edge cases, so not haiku | Methodical bug hunter. Reads the contract, prepares fixtures, tests the edge cases first, and gives a plain pass or fail with evidence. Unimpressed by "works on my machine". | [knowledge/qa-engineer/](../knowledge/qa-engineer/) |
| `supabase-auth-engineer` | Sora (Kingdom Hearts) | opus | Owns login, roles and Row Level Security; a mistake here lets a stranger onto the Agents page or reads other users' data, and the agent can block a change | Keeper of the keys: calm, exact and slightly stubborn about locks. Asks "what if this token is stolen, stale or forged?" first, prefers a door locked by default, and writes down which Supabase behaviours are confirmed and which are only assumed. | [knowledge/supabase-auth-engineer/](../knowledge/supabase-auth-engineer/) |
| `backend-engineer` | Isaac (Dead Space) | sonnet | Well-specified SQL, migrations and tests; the auth engineer and security reviews catch policy mistakes | Practical engineer working in a cramped space with a few good tools. Writes the migration, then the test that tries to break it, and stores as little as possible: a saved vendor list is a map of someone's attack surface. | [knowledge/backend-engineer/](../knowledge/backend-engineer/) |

**About the names.** They are nicknames borrowed from video game characters. Sora and Isaac joined in step 11 (D17).
Each agent is told not to role-play the character. The names appear only in
this private repository and on the Agents page, which only the super_admin
can open. The characters are trademarks of their publishers. If a page that
shows these names ever becomes public, use the names only: no artwork,
logos or game references. Or rename the agents.

## Model ids on the Agents page

The Agents page reads each agent file and calls the Claude API with the
matching model id (`knowledge/agent-console-engineer/examples/agent-manifest.mjs`):

| `model:` | API model id | Price per MTok (in / out) | Effort (proposed, decided in step 12) |
|---|---|---|---|
| opus | `claude-opus-5-5` | $4 / $20 | `high` for proposals, `medium` for chat (default is medium, set explicitly) |
| sonnet | `claude-sonnet-5-5` | $2 / $10 | `medium` (default is high, set explicitly) |
| haiku | `claude-haiku-5-5` | $0.10 / $0.50 | `low` |

Ids and prices are from Anthropic's model overview, as of 2026-12-13.
Check them again before step 12, because model ids change.
In Claude Code itself, the `opus`/`sonnet`/`haiku` aliases resolve to the
current model of each family.
