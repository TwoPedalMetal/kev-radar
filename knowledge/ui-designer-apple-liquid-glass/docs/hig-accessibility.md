# Apple HIG: Accessibility (visual parts)

Source: Apple Human Interface Guidelines, Accessibility https://developer.apple.com/design/human-interface-guidelines/accessibility (cached 2026-12-13; retrieved 2026-12-13, summary).

- Support larger text: layouts adapt when people increase text size. On the web: `rem` units, no fixed-height text boxes.
- Sufficient contrast between foreground and background, in light and dark appearance, and when "Increase Contrast" is on (web: `prefers-contrast: more`).
- Don't rely on colour alone to convey information; pair it with text or a shape.
- Controls need a comfortable hit area. Apple's long-standing figure is 44×44 pt; WCAG 2.2's minimum is 24×24 CSS px. We use 44 px.
- Respect Reduce Motion (web: `prefers-reduced-motion: reduce`): replace movement with fades or nothing.
- Respect Reduce Transparency (web: `prefers-reduced-transparency: reduce`): solid backgrounds instead of glass.
