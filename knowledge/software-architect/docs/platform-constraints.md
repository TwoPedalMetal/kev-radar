# Platform constraints that shape the architecture

Each line cites the official source (retrieved 2026-12-13 unless noted). Detail: docs/01–05.

| Constraint | Value | Source |
|---|---|---|
| KEV feed | CORS `*`, `max-age=300`, ~1.9 MB, 1,826 entries, CC0 | https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json |
| Netlify sync/streamed function | 60 s documented; ~30 s observed (CLAUDE.md) → 25 s own deadline | https://docs.netlify.com/build/functions/configuration/ (cached 2026-12-12) |
| Netlify background function | 15 min, 256 KB request, retried on error | https://docs.netlify.com/build/functions/background-functions/ |
| Netlify Blobs | eventual (≤ 60 s) unless strong; shared across deploy contexts | https://docs.netlify.com/build/data-and-storage/netlify-blobs/ (cached 2026-12-12) |
| Netlify Free secrets | no per-context scoping → previews off | https://docs.netlify.com/build/environment-variables/overview/ |
| Netlify credits | 300/month; 15 per production deploy; 10 per GB-hour | https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/ |
| Netlify rate limits | 2 code-based rules on Free | https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/ |
| Claude prices per MTok | Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Haiku 5.5 $0.10/$0.50 | https://platform.claude.com/docs/en/about-claude/models/overview |
| Claude Opus 5.5 | thinking always on; effort default medium; forced tool_choice → 400 | https://platform.claude.com/docs/en/models/opus-5-5/overview |
| GitHub commit | Git Database API, `force: false` ref update | https://docs.github.com/en/rest/git/trees?apiVersion=2026-03-10 |
| Supabase | publishable key public, RLS on every table; functions check users with `getUser()` on every request (D19) | https://supabase.com/docs/guides/database/postgres/row-level-security, https://supabase.com/docs/reference/javascript/auth-getuser |
| CVSS | can't encode configuration preconditions (score assumes the vulnerable config) | https://www.first.org/cvss/v4-0/specification-document |
