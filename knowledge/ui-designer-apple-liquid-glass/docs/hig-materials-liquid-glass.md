# Apple HIG: Materials and Liquid Glass

Source: Apple Human Interface Guidelines, Materials https://developer.apple.com/design/human-interface-guidelines/materials (cached 2026-12-13; retrieved 2026-12-13, summary).

- Liquid Glass is a material for the **controls and navigation layer** that floats above content (tab bars, toolbars, sidebars, sheets). Don't use it in the content layer: our result cards stay solid.
- Use it sparingly; too many glass elements distract from content.
- Two variants: **regular** (adaptive, blurs and adjusts for legibility, the default) and **clear** (more transparent, only over media-rich backgrounds with a dimming layer for legible content). KEV Radar uses regular only.
- Legibility comes first: system settings that reduce transparency or increase contrast make glass more opaque or frosted, and designs must hold up in those modes.
- On the web: `backdrop-filter: blur() saturate()` with a semi-opaque background colour, and a solid fallback under `@supports not (backdrop-filter: blur(1px))` and `@media (prefers-reduced-transparency: reduce)`.
- Apple's look, not Apple's assets: no SF Pro font files, SF Symbols or Apple logos on our site (licences limit them to Apple platforms).
