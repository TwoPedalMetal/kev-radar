---
name: kev-catalog
description: CISA KEV feed facts, schema, validation rules, vendor matching and the required wording about BOD 26-04 due dates. Use for any work that reads, displays or explains KEV data.
user-invocable: false
---

# KEV catalog

Full research: docs/01-kev-catalog.md.

**Feed** `https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json`: ~1.9 MB, CORS `*`, `max-age=300`, served as `text/plain` (parse with `response.json()`). Top level: `catalogVersion`, `dateReleased`, `count`, `vulnerabilities[]`.

**Entry fields.** Required: `cveID` (`^CVE-[0-9]{4}-[0-9]{4,19}$`), `vendorProject`, `product`, `vulnerabilityName`, `dateAdded` and `dueDate` (`YYYY-MM-DD`), `shortDescription`, `requiredAction`. Optional: `knownRansomwareCampaignUse` (`Known`/`Unknown`; treat anything else as `Unknown`), `forensicTriage` (`Yes`/`No`), `notes` (URLs separated by ` ; `), `cwes` (array, may be empty).

**Validation.** Check each entry; drop and count malformed ones instead of failing the page. Build CVE links from a validated `cveID`, not from `notes`. Only `https:` URLs from `notes`, built with `URL()`, `rel="noopener noreferrer"`. Render every field with `textContent`.

**Matching.** Pick by `vendorProject`; product names don't match common usage (Chrome is `Google` / `Chromium V8`, `Chromium`, `Chrome` and more). Keep a small, tested alias table.

**Wording (required).**
- The due date is a **CISA federal due date** under **BOD 26-04** (BOD 22-01 was revoked on 2026-06-10). It binds US federal civilian agencies, not private businesses. Say "past the federal due date", never "overdue" for the business.
- Almost all due dates are already past, so don't present the list as a to-do list ranked by deadline.
- KEV lists vendor and product, not versions or configurations: say an entry "may affect you if you run this product" and point to the vendor advisory.
- CISA recommends every organisation prioritise KEV entries; the KEV is not the only list that matters.
