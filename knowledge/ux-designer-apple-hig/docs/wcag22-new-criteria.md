# WCAG 2.2: criteria that affect flows

Sources (retrieved 2026-12-13): What's new in WCAG 2.2 https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ (cached 2026-12-13); WCAG 2.2 https://www.w3.org/TR/WCAG22/ (cached 2026-12-13).

WCAG 2.2 (2023-10-05) added nine success criteria and removed 4.1.1 Parsing. Level A and AA ones:

| SC | Level | KEV Radar flow rule |
|---|---|---|
| 2.4.11 Focus Not Obscured (Minimum) | AA | Sticky header never hides the focused result or question |
| 2.5.7 Dragging Movements | AA | No drag-only interactions (vendor ordering, if ever, has buttons) |
| 2.5.8 Target Size (Minimum) | AA | Targets ≥ 24×24 CSS px; we use 44 |
| 3.2.6 Consistent Help | A | "How it works" link in the same place on every page |
| 3.3.7 Redundant Entry | A | The checklist never asks for the same answer twice; saved answers prefill |
| 3.3.8 Accessible Authentication (Minimum) | AA | Sign-in allows paste and password managers; no puzzles |

Also central: 4.1.3 Status Messages (announce result counts and "Set aside by your answers" changes in a live region), 3.3.1/3.3.3 error identification and suggestion.
