---
name: web-platform-vanilla
description: Front-end conventions for KEV Radar (plain HTML, CSS and ES modules, no framework). Use when writing or reviewing anything under public/.
user-invocable: false
---

# Front-end conventions

- Plain HTML, CSS and ES modules in `public/`; no framework and no build step unless the architect agrees and a PR says why.
- No inline `<script>`, `<style>`, `style=` or `on*=` attributes: the CSP is `script-src 'self'`, `style-src 'self'` (`test/site.test.mjs` enforces this).
- Build DOM with `document.createElement` and set text with `textContent`. Never `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write` with data.
- Links: build with `URL()`, allow only `https:`, add `rel="noopener noreferrer"` to external links.
- `fetch` with an `AbortController` timeout and a visible error state with a retry button.
- Keep user choices (selected vendors) in `localStorage` only; nothing about a visitor's stack leaves the browser.
- Semantic HTML first: `<header>`, `<nav>`, `<main>`, lists of `<article>` cards for results (not a `<table>`, D49), real `<button>`s.
- Pure logic (validation, matching, sorting) in modules with no DOM access, so `node --test` can test it.
- New allowed hosts need a CSP `connect-src` change in `netlify.toml` (netlify-engineer + security-engineer review).
