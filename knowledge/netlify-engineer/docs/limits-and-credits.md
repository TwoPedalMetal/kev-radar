# Netlify limits, credits and the Free plan

Sources (retrieved 2026-12-13 unless noted; full notes in docs/02-netlify.md):
- Functions configuration and limits https://docs.netlify.com/build/functions/configuration/ (cached 2026-12-12)
- Functions API https://docs.netlify.com/build/functions/api/
- Rate limiting https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/
- Pricing https://www.netlify.com/pricing/
- How credits work https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/

| Item | Value | Rule for us |
|---|---|---|
| Synchronous / streamed function | 60 s documented, ~29–30 s measured (CLAUDE.md) | Own deadline 25 s |
| Background function | 15 min, 202 at once, retried after 1 and 2 min on error | Idempotent handlers |
| Background request payload | 256 KB | Send only a job id |
| Buffered payload / streamed response | 6 MB / 20 MB | |
| Memory | 1024 MB | |
| Code-based rate-limit rules | 2 per project on Free; `windowSize` ≤ 180 s; set in function `config`, not `netlify.toml` | One for job start, one for status polling |
| Credits | 300/month hard limit on Free | |
| Production deploy | 15 credits (Deploy Previews free, but off for us) | Batch merges; use the `ignore` rule |
| Compute | 10 credits per GB-hour (~6 function-minutes per credit at 1 GB) | |
