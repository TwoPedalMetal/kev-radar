# Responsive design basics (MDN)

Source: MDN, Responsive web design https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Responsive_Design (cached 2026-12-12; retrieved 2026-12-13, summary).

- `<meta name="viewport" content="width=device-width, initial-scale=1">` is required, or phones render a zoomed-out desktop page. Never disable zoom (`user-scalable=no`, `maximum-scale=1`).
- Mobile first: base styles for the narrowest screen, then `@media (min-width: …)` adds layout for wider ones.
- Flexbox and grid are responsive by default (`repeat(auto-fit, minmax(…, 1fr))`, `flex-wrap`); fewer breakpoints are needed.
- Fluid type with `clamp()`; size with `rem` so user font settings apply.
- Images and media: `max-width: 100%`.
- Media queries can also test `prefers-reduced-motion`, `prefers-color-scheme`, `prefers-contrast`, `(hover: hover)`, `(pointer: coarse)`.
