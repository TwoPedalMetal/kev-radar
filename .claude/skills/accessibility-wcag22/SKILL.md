---
name: accessibility-wcag22
description: WCAG 2.2 AA checklist for KEV Radar. Use when designing, building, testing or reviewing any page or component.
user-invocable: false
---

# WCAG 2.2 AA for KEV Radar

Research: docs/07-testing-accessibility.md § 4.

- Contrast 4.5:1 for body text, 3:1 for large text and UI components (1.4.3, 1.4.11).
- Colour is never the only signal: badges have text (1.4.1).
- Structure: headings in order, landmarks, results as a real table with header cells or a list with headings (1.3.1).
- Keyboard: everything works with the keyboard, focus is visible and not covered by sticky headers (2.1.1, 2.4.7, 2.4.11).
- Targets at least 24×24 CSS px or spaced (2.5.8).
- Reflow at 320 CSS px without horizontal scrolling (1.4.10).
- Status messages through a polite live region: "Loading catalog…", "42 vulnerabilities for 3 vendors", chat replies (4.1.3).
- Forms: visible labels; sign-in allows paste and password managers (3.3.8).
- Help (How it works) in the same place on every page (3.2.6).
- Automated: axe via `@axe-core/playwright` in every UI state; plus one manual keyboard and screen-reader pass before hand-in.
