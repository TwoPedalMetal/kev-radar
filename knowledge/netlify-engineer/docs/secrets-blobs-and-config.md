# Secrets, Blobs and netlify.toml

Sources (retrieved 2026-12-13 unless noted):
- Environment variables https://docs.netlify.com/build/environment-variables/overview/
- Secrets Controller https://docs.netlify.com/build/environment-variables/secrets-controller/
- Deploy Previews https://docs.netlify.com/deploy/deploy-types/deploy-previews/
- Netlify Blobs https://docs.netlify.com/build/data-and-storage/netlify-blobs/ (cached 2026-12-12)
- File-based configuration, `[functions] included_files` https://docs.netlify.com/build/configure-builds/file-based-configuration/ (search excerpt)

- Free plan: no per-scope or per-context secret limits, so previews and branch deploys can read every secret. KEV Radar turns them off (D-log) and every function checks `context.deploy.context === "production"`.
- Mark `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` secret: write-only after creation, masked in logs; secret scanning fails a build that leaks one.
- Env changes apply only to deploys started afterwards ("Retry deploy").
- Read env in functions with `Netlify.env.get("NAME")` (or `process.env`). Missing → 503, fail closed.
- Blobs: `getStore(name)` is site-wide across contexts; `getDeployStore()` is per deploy. Eventual consistency (≤ 60 s) unless `consistency: "strong"`. `set(..., {onlyIfNew})` and `{onlyIfMatch: etag}` give create-once and compare-and-swap. Key ≤ 600 bytes, metadata ≤ 2 KB.
- `[functions] included_files = [".claude/agents/*.md", ".claude/skills/**"]` bundles the agent prompts into functions without making them public (they stay outside `public/`).
- Function rate limits go in each function's exported `config.rateLimit`.
