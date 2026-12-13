# WCAG 2.2 contrast

Source: WCAG 2.2 https://www.w3.org/TR/WCAG22/ (cached 2026-12-13): SC 1.4.3 Contrast (Minimum), SC 1.4.11 Non-text Contrast, and the definitions of "contrast ratio" and "relative luminance".

- Body text: at least **4.5:1**. Large text (≥ 24 px, or ≥ 18.66 px bold): **3:1**. UI component boundaries and focus indicators: **3:1** against adjacent colours.
- Contrast ratio = (L1 + 0.05) / (L2 + 0.05), L1 the lighter relative luminance.
- Relative luminance L = 0.2126 R + 0.7152 G + 0.0722 B, where each sRGB channel c (0–1) is linearised: c ≤ 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055)^2.4. (WCAG 2.2 corrected the old 0.03928 threshold to 0.04045; results are the same for 8-bit colours.)
- Translucent colours: composite over the real background first. For glass, test against both the lightest and darkest content that can scroll underneath.
- 1.4.1 Use of Colour: a red badge must also say what it means.
