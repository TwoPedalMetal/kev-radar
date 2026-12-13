# Worked example: wave plan for "add a ransomware-only filter"

Request: "Let users show only KEV entries CISA marks as used in ransomware."
Waves computed by `waves.mjs` (test: `waves.test.mjs`).

| Wave | Expert (in parallel) | Hand-off | Output |
|---|---|---|---|
| 1 | ux-designer-apple-hig (Zelda) | Where the filter lives, its label, the empty state, status message. Skills: apple-hig, accessibility-wcag22 | Flow + microcopy |
| 1 | kev-data-integrator | Filter function on normalised `knownRansomwareCampaignUse` (`Known` only; never treat `Unknown` as "no") + unit tests on the fixture | `filterRansomware()` + tests |
| 2 | ui-designer-apple-liquid-glass (Aloy) | Toggle style using tokens; contrast for on/off states | CSS tokens/component |
| 3 | responsive-web-engineer | Build the toggle at 320 px–desktop, wire it to the filter, live-region count | Change proposal |
| 4 | qa-engineer, security-engineer, Zelda (a11y) | Tests and reviews in parallel per docs/expert-roster.md § 5 | Pass / findings |

Questions for the human, collected once: should the filter be remembered (localStorage / saved list)? Default off?
Final report: who did what, which ran in parallel (waves 1 and 4), test results, open questions.
