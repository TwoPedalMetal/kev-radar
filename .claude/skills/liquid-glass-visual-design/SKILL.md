---
name: liquid-glass-visual-design
description: KEV Radar's Apple-inspired glass visual style on the web, with accessibility fallbacks. Use when designing tokens, colour, type, materials or motion.
user-invocable: false
---

# Glass visual design

- Glass panels: translucent backgrounds with `backdrop-filter: blur()`; always provide an opaque fallback for `prefers-reduced-transparency` and browsers without `backdrop-filter`.
- Text on glass must still meet WCAG contrast (4.5:1 body, 3:1 large text and UI components): test against the busiest background.
- Badges (ransomware known, past federal due date, forensic triage) carry a text label as well as colour.
- Motion is subtle and short; none under `prefers-reduced-motion`.
- Use the system font stack (`system-ui, -apple-system, …`); don't bundle SF Pro (its licence is limited to Apple platforms).
- Deliver the system as CSS custom properties (colour, spacing, radius, blur, type scale) in one stylesheet; components use tokens only.
- Keep it light: no images needed; watch `backdrop-filter` cost on low-end phones.
