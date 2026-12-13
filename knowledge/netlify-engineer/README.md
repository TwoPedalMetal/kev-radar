# Knowledge: netlify-engineer

1. `docs/limits-and-credits.md`: time limits, payload caps, rate-limit rules, credits.
2. `docs/secrets-blobs-and-config.md`: Free-plan secrets, Blobs consistency, `included_files`.
3. `examples/netlify.toml.example`: the intended config once functions exist (parsed with tomllib 2026-12-13).
4. `examples/fail-closed-function.mjs` + test: production-only gate and missing-secret 503, with a fake context.
Live repo config: `netlify.toml`. Background: docs/02-netlify.md.
