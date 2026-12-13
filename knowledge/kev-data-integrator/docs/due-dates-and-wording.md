# Due dates and required wording

Sources (retrieved 2026-12-13): CISA KEV page https://www.cisa.gov/known-exploited-vulnerabilities;
BOD 26-04 https://www.cisa.gov/news-events/directives/bod-26-04-prioritizing-security-updates-based-risk;
its implementation guidance (updated 2026-12-10); BOD 22-01 (revoked) page. Details: docs/01-kev-catalog.md § 4.

- BOD 22-01 was revoked on 2026-06-10 and replaced by BOD 26-04.
- CISA now calculates each `dueDate` from BOD 26-04's timeline table (exposure, automatable, technical impact); e.g. publicly exposed + total impact + automatable → 3 days.
- Directives bind US federal civilian agencies, not private businesses. CISA still urges every organisation to prioritise KEV entries.
- On 2026-12-13 only 9 of 1,826 entries had a due date still ahead.

| Say | Don't say |
|---|---|
| "CISA federal due date" | "Your deadline" |
| "Past the federal due date" | "Overdue" |
| "May affect you if you run this product" | "You are affected" / "not affected" |
| "Used in ransomware campaigns (CISA confirmed)" | "Ransomware: no" for `Unknown` |
| "CISA requires federal agencies to check for compromise" (forensicTriage Yes) | "You've been hacked" |
