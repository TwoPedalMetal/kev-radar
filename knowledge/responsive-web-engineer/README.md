# Knowledge: responsive-web-engineer

1. `docs/mdn-responsive-design.md`: viewport, mobile first, grid/flex, media features.
2. `docs/wcag-layout-criteria.md`: reflow, resize, text spacing, target size, focus not obscured.
3. `examples/results.html` + `results.css`: result cards (one column on phones, grid rows from 48rem), sticky header with `scroll-padding-top`, long tokens wrap.
4. `examples/check-reflow.manual.mjs`: run by hand (session's global Playwright). Checks 320–1440 px for horizontal scroll and targets under 24 px.
   Last run 2026-12-13: all six widths ok. Removing `overflow-wrap: anywhere` makes 320 px fail with scrollWidth 1003, which shows the check works.
