# Sources

All accessed **2026-12-13** unless noted. "Page date" is the last-updated
date the page itself shows, or the date of the cached copy we read when the
live site was blocked from this session (cisa.gov was read through the
Firecrawl scraper because the session's network blocks it).

## CISA KEV

| ID | Source | URL | Page date / notes |
|---|---|---|---|
| S1 | KEV catalog JSON (GitHub mirror), fetched with curl: headers and full body analysed | https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json | catalogVersion 2026.12.11, released 2026-12-11 |
| S2 | `cisagov/kev-data` README | https://raw.githubusercontent.com/cisagov/kev-data/main/README.md | Read 2026-12-13 |
| S3 | KEV JSON schema | https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities_schema.json | Read 2026-12-13 |
| S4 | CISA, Known Exploited Vulnerabilities Catalog (about page) | https://www.cisa.gov/known-exploited-vulnerabilities | Cached copy of 2026-12-11 |
| S5 | CISA, BOD 26-04: Prioritizing Security Updates Based on Risk | https://www.cisa.gov/news-events/directives/bod-26-04-prioritizing-security-updates-based-risk | Issued 2026-06-10 |
| S6 | CISA, BOD 26-04 Implementation Guidance | https://www.cisa.gov/news-events/directives/bod-26-04-implementation-guidance-prioritizing-security-updates-based-risk | Updated 2026-12-10 |
| S7 | CISA, BOD 22-01 (Revoked) | https://www.cisa.gov/news-events/directives/bod-22-01-reducing-significant-risk-known-exploited-vulnerabilities-revoked | Revoked 2026-06-10 |
| S8 | CVE record URL pattern used by the catalog | https://www.cve.org/CVERecord?id= | Seen in catalog page links |

## Netlify

| ID | Source | URL | Page date / notes |
|---|---|---|---|
| S9 | Functions: configuration and default limits | https://docs.netlify.com/build/functions/configuration/ | Cached 2026-12-12 |
| S10 | Functions API reference (Request/Context, streaming, config) | https://docs.netlify.com/build/functions/api/ | Read 2026-12-13 |
| S11 | Background functions | https://docs.netlify.com/build/functions/background-functions/ | Read 2026-12-13 |
| S12 | Netlify Blobs | https://docs.netlify.com/build/data-and-storage/netlify-blobs/ | Cached 2026-12-12 |
| S13 | Environment variables overview (contexts, scopes, limits) | https://docs.netlify.com/build/environment-variables/overview/ | Read 2026-12-13 |
| S14 | Secrets Controller | https://docs.netlify.com/build/environment-variables/secrets-controller/ | Read 2026-12-13 |
| S15 | Deploy Previews (turning them off) | https://docs.netlify.com/deploy/deploy-types/deploy-previews/ | Read 2026-12-13 |
| S16 | Rate limiting | https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/ | Read 2026-12-13 |
| S17 | Netlify pricing (plan feature table) | https://www.netlify.com/pricing/ | Read 2026-12-13 |
| S18 | How credits work | https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/ | Read 2026-12-13 |
| S19 | Netlify changelog (credit pricing announcement) | https://www.netlify.com/changelog/ | Older figure (5 credits/GB-hour), superseded by S18 |

## Claude API (platform.claude.com, read as Markdown)

| ID | Source | URL | Page date / notes |
|---|---|---|---|
| S20 | Models overview | https://platform.claude.com/docs/en/about-claude/models/overview | Read 2026-12-13 |
| S21 | Claude Opus 5.5 overview | https://platform.claude.com/docs/en/models/opus-5-5/overview | Read 2026-12-13 |
| S22 | Effort | https://platform.claude.com/docs/en/build-with-claude/effort | Read 2026-12-13 |
| S23 | Tool use overview | https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview | Read 2026-12-13 |
| S24 | Strict tool use | https://platform.claude.com/docs/en/agents-and-tools/tool-use/strict-tool-use | Read 2026-12-13 |
| S25 | Structured outputs | https://platform.claude.com/docs/en/build-with-claude/structured-outputs | Read 2026-12-13 |
| S26 | Errors | https://platform.claude.com/docs/en/api/errors | Read 2026-12-13 |
| S27 | Messages API: create a message | https://platform.claude.com/docs/en/api/messages/create | Read 2026-12-13 |
| S28 | Anthropic's `claude-api` reference skill bundled with Claude Code (Opus 5.5 breaking changes: forced `tool_choice` and disabled thinking return 400; refusal fallbacks) | — | Cached 2026-11-03 |
| S29 | Streaming messages | https://platform.claude.com/docs/en/build-with-claude/streaming | Read 2026-12-13 |
| S30 | Rate limits and spend limits | https://platform.claude.com/docs/en/api/rate-limits | Read 2026-12-13 |

## GitHub REST API

| ID | Source | URL | Page date / notes |
|---|---|---|---|
| S31 | Repository contents (create or update a file) | https://docs.github.com/en/rest/repos/contents?apiVersion=2026-03-10 | Cached 2026-12-12 |
| S32 | API versions | https://docs.github.com/en/rest/about-the-rest-api/api-versions?apiVersion=2026-03-10 | Read 2026-12-13 |
| S33 | Managing personal access tokens (fine-grained) | https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens | Cached 2026-12-12 |
| S34 | Git trees (and the commits/refs flow) | https://docs.github.com/en/rest/git/trees?apiVersion=2026-03-10 | Read 2026-12-13 |

## Supabase

| ID | Source | URL | Page date / notes |
|---|---|---|---|
| S35 | API keys (publishable / secret) | https://supabase.com/docs/guides/getting-started/api-keys | Updated 2026-11-18 |
| S36 | Login with Google | https://supabase.com/docs/guides/auth/social-sign-in/auth-google | Updated 2026-12-10 |
| S37 | Auth general configuration (allow new sign-ups) | https://supabase.com/docs/guides/auth/general-configuration | Search excerpt only |
| S38 | Row Level Security | https://supabase.com/docs/guides/database/postgres/row-level-security | Updated 2026-12-07 |
| S39 | Custom claims and role-based access control | https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac | Updated 2026-11-26 |
| S40 | Custom access token hook | https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook | Read 2026-12-13 |
| S41 | JavaScript reference: `auth.getClaims()` | https://supabase.com/docs/reference/javascript/auth-getclaims | Read 2026-12-13 |

## Examples and prior work

| ID | Source | URL | Notes |
|---|---|---|---|
| S44 | Course assignment: "Build Any App With Your Own AI Agent Team" (steps 1–16), saved page provided by you | claude.ai artifact (not publicly readable) | Screenshots dated November 2026; read 2026-12-13 |
| S45 | Beach Day example project (course example): README, docs/README.md, 03-architecture-netlify, 04-agent-console, 05-claude-api, expert roster | https://github.com/fenago/BeachDay | Read 2026-12-13 |
| — | Our own AuditSwarm repo (`test/functions.test.mjs`: local Anthropic SSE mock) | https://github.com/TwoPedalMetal/auditswarm | Prior art, not an official source |
| — | Our own `supabase-template` repo (`netlify/lib/auth.mjs`, `user_roles` migration) | private | Prior art, not an official source |
| — | CLAUDE.md "Netlify" section: ~30 s observed cutoff for streamed functions | this repo | Our measurement, not Netlify documentation |

## Testing and accessibility

| ID | Source | URL | Page date / notes |
|---|---|---|---|
| S46 | Node.js `node:test` API docs | https://nodejs.org/api/test.html | Last modified 2026-12-09 |
| S47 | Playwright: Mock APIs | https://playwright.dev/docs/mock | Cached 2026-12-13 |
| S48 | W3C, WCAG 2.2 Recommendation | https://www.w3.org/TR/WCAG22/ | Cached 2026-12-13 |
| S49 | W3C WAI, What's New in WCAG 2.2 | https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ | Cached 2026-12-13 |
| S50 | Playwright: Accessibility testing (`@axe-core/playwright`) | https://playwright.dev/docs/accessibility-testing | Cached 2026-12-12 |
| S51 | Netlify file-based configuration: `[functions] included_files` | https://docs.netlify.com/build/configure-builds/file-based-configuration/ | Search excerpt, 2026-12-13 |

## Claude Code

| ID | Source | URL | Page date / notes |
|---|---|---|---|
| S52 | Claude Code: Create custom subagents (front matter, tools, skills preload, nesting) | https://code.claude.com/docs/en/sub-agents | Cached 2026-12-13 |
| S53 | Claude Code: Extend Claude with skills (SKILL.md format, front matter, supporting files) | https://code.claude.com/docs/en/skills | Cached 2026-12-13 |

## Step 8 knowledge folders (`knowledge/`)

| ID | Source | URL | Page date / notes |
|---|---|---|---|
| S54 | FIRST, CVSS v3.1 Specification ("specific configurations should not impact" the Base Score) | https://www.first.org/cvss/v3.1/specification-document | Read 2026-12-13 |
| S55 | FIRST, CVSS v4.0 Specification (same rule; Attack Requirements metric) | https://www.first.org/cvss/v4-0/specification-document | Read 2026-12-13 |
| S56 | CVE Program, cvelistV5 (CVE JSON 5 records, CNA and ADP containers) | https://github.com/CVEProject/cvelistV5 | Records for CVE-2024-21762 and CVE-2024-55591 read 2026-12-13 |
| S57 | NVD vulnerability pages (NVD's own CVSS scores, which can differ from the CNA's) | https://nvd.nist.gov/vuln/detail/CVE-2024-21762 | Read through Firecrawl 2026-12-13 (NVD API blocked from this session) |
| S58 | FortiGuard PSIRT FG-IR-24-015 (FortiOS SSL-VPN out-of-bounds write) | https://fortiguard.fortinet.com/psirt/FG-IR-24-015 | Read 2026-12-13 |
| S59 | FortiGuard PSIRT FG-IR-24-535 (FortiOS/FortiProxy authentication bypass) | https://fortiguard.fortinet.com/psirt/FG-IR-24-535 | Read 2026-12-13 |
| S60 | Apple HIG, Materials (Liquid Glass) | https://developer.apple.com/design/human-interface-guidelines/materials | Cached 2026-12-13 |
| S61 | Apple HIG, Accessibility | https://developer.apple.com/design/human-interface-guidelines/accessibility | Cached 2026-12-13 |
| S62 | Apple HIG, Writing | https://developer.apple.com/design/human-interface-guidelines/writing | Page changed 2025-12-16; cached 2026-12-12 |
| S63 | OWASP Cheat Sheet, DOM based XSS Prevention | https://cheatsheetseries.owasp.org/cheatsheets/DOM_based_XSS_Prevention_Cheat_Sheet.html | Cached 2026-12-12 |
| S64 | OWASP Gen AI Security Project, LLM01:2025 Prompt Injection | https://genai.owasp.org/llmrisk/llm01-prompt-injection/ | Modified 2025-04-17 |
| S65 | MDN, Responsive web design | https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Responsive_Design | Cached 2026-12-12 |
| S66 | JavaScript reference: `auth.getUser()` | https://supabase.com/docs/reference/javascript/auth-getuser | Read 2026-12-13 |
