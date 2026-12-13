---
name: responsive-layout
description: Responsive layout rules for KEV Radar from small phones to desktop, and loading the 1.9 MB feed well. Use when designing or reviewing layout, breakpoints or loading behaviour.
user-invocable: false
---

# Responsive layout

Research: docs/07-testing-accessibility.md § 5.

- Mobile first. Test at 320×568, 390×844 and 1280×800 (D47).
- Results: one card list (`ul`/`li`/`article`), one column on phones, grid rows with a column-header row from 48rem; not a `<table>`. Main max width ~72rem; `overflow-wrap: anywhere` on cards (D49).
- Render cap: nothing until a vendor is picked, then 25 results and "Show 25 more" ("Showing 25 of N"), reset on filter change; no infinite scroll or virtualisation (D50).
- Most common mistake: rendering the whole catalog at once. The download (212 KB gzip) and parse (~17 ms desktop) are not the problem (D50).
- Picker: search-first, at most ~30 matches plus "N more, keep typing", removable chips, no nested scroll box (D51).
- No horizontal scrolling at 320 CSS px wide, also at 200% text (WCAG reflow), except code in the diff view.
- Touch targets at least 24×24 CSS px (WCAG 2.5.8); primary controls at least 44×44 (D49).
- Header: static on phones, sticky only from 48rem with `scroll-padding-top`, so it never covers focus (WCAG 2.4.11, D52).
- Not a PWA: no manifest install prompt, no service worker, no offline cache.
- Feed: static `role="status"` loading text, fetch once per visit, parse once, then filter in memory; no feed copy in storage; error state with a 44 px Retry. No Web Worker unless the throttled test shows a long task (D54, D30).
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.
