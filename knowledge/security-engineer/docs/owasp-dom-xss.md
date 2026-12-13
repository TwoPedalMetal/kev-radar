# DOM XSS prevention (OWASP)

Source: OWASP Cheat Sheet Series, DOM based XSS Prevention, https://cheatsheetseries.owasp.org/cheatsheets/DOM_based_XSS_Prevention_Cheat_Sheet.html (retrieved 2026-12-13, summary).

- Treat untrusted data (here: every KEV field, advisory text, chat, repo files) as displayable text only.
- Populate the DOM with safe properties such as `textContent`, not `innerHTML`.
- Avoid code-executing sinks with untrusted data: `eval()`, `document.write()`, event-handler attributes, `setTimeout`/`setInterval` with strings.
- URL contexts need validation as well as encoding: we allow only `https:` URLs parsed with `URL()` (no `javascript:`).
- If markup ever must be rendered, use a vetted HTML sanitiser; KEV Radar never needs to.
- Our CSP (`script-src 'self'`, no inline) is a second layer, not a replacement.
