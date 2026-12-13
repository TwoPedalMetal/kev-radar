---
name: responsive-layout
description: Responsive layout rules for KEV Radar from small phones to desktop, and loading the 1.9 MB feed well. Use when designing or reviewing layout, breakpoints or loading behaviour.
user-invocable: false
---

# Responsive layout

Research: docs/07-testing-accessibility.md § 5.

- Mobile first. Test at three widths: small phone (~375 px), large phone (~430 px), desktop (≥ 1024 px).
- Results: cards on phones, a table on wide screens, from the same data and in the same reading order.
- No horizontal scrolling at 320 CSS px wide (WCAG reflow), except code in the diff view.
- Touch targets at least 24×24 CSS px (WCAG 2.5.8); aim for 44×44 on primary actions.
- Sticky headers must not cover the focused element (WCAG 2.4.11).
- Not a PWA: no manifest install prompt, no service worker, no offline cache.
- Feed: show a loading state at once, fetch once per visit, parse once, then filter in memory. Measure parse and render on a throttled CPU before adding a Web Worker.
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.
