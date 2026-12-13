# Knowledge: security-engineer

1. `docs/owasp-dom-xss.md`: rendering untrusted data in the browser.
2. `docs/owasp-llm01-prompt-injection.md`: prompt injection and how the Agents page limits it.
3. `docs/tokens-and-secrets.md`: GitHub token scope, Netlify Free-plan secrets, Supabase keys.
4. `examples/path-policy.mjs` + test: the proposal allow/deny list (D23 with the D29 protected set, + P7), including case, encoding, traversal and ancestor-path cases.
5. `examples/untrusted-wrap.mjs` + test: wrapping untrusted text so it can't close its own tag.
Both example tests run with `npm test`. Threat model: docs/06-architecture-and-agent-console.md § 5.
