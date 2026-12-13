# Knowledge: ui-designer-apple-liquid-glass (Sable)

1. `docs/hig-materials-liquid-glass.md`: where glass belongs (controls layer only), variants, fallbacks.
2. `docs/hig-accessibility.md`: larger text, contrast, colour alone, hit areas, reduced motion and transparency.
3. `docs/wcag-contrast.md`: the contrast formula and thresholds, including translucent colours.
4. `examples/tokens.css`: design tokens with glass and its solid fallbacks.
5. `examples/contrast.mjs` + test: checks every text/background token pair (4.5:1), edges and focus (3:1), and text on glass composited over the darkest content (`npm test`).
