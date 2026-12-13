# WCAG 2.2 criteria that shape layout

Sources (retrieved 2026-12-13): WCAG 2.2 https://www.w3.org/TR/WCAG22/ (cached 2026-12-13);
What's new in WCAG 2.2 https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ (cached 2026-12-13).

| SC | Requirement | KEV Radar layout rule |
|---|---|---|
| 1.4.10 Reflow (AA) | Content works at 320 CSS px wide without two-dimensional scrolling (data tables are an allowed exception) | Results are cards below 48rem; long tokens wrap (`overflow-wrap: anywhere`) |
| 1.4.4 Resize Text (AA) | Text can be zoomed to 200% without loss | `rem` sizes, no fixed heights on text containers |
| 1.4.12 Text Spacing (AA) | No loss with line-height 1.5, paragraph spacing 2em, letter 0.12em, word 0.16em | No clipped boxes (`overflow: hidden` on text) |
| 2.5.8 Target Size (Minimum) (AA, new in 2.2) | Targets ≥ 24×24 CSS px, or enough spacing | Checkboxes, chips, buttons min 44px tall anyway (Apple HIG) |
| 2.4.11 Focus Not Obscured (Minimum) (AA, new in 2.2) | Focused element isn't fully hidden by sticky content | `scroll-padding-top` equal to the sticky header height |
| 1.3.4 Orientation (AA) | Works in portrait and landscape | No orientation lock |
