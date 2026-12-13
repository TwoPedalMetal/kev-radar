# KEV feed and schema

Sources (retrieved 2026-12-13): the feed https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json;
the schema https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities_schema.json;
the README https://raw.githubusercontent.com/cisagov/kev-data/main/README.md. Full research: docs/01-kev-catalog.md.

- Updated shortly after cisa.gov, typically weekdays in US Eastern business hours; CC0 licence.
- Headers: `content-type: text/plain; charset=utf-8` (use `response.json()`), `access-control-allow-origin: *`, `cache-control: max-age=300`, ETag present.
- ~1.9 MB, 1,826 entries (catalog 2026.12.11).
- Top level (required): `catalogVersion`, `dateReleased`, `count`, `vulnerabilities`.
- Entry, required: `cveID` (`^CVE-[0-9]{4}-[0-9]{4,19}$`; six-digit numbers exist, e.g. CVE-2026-125350), `vendorProject`, `product`, `vulnerabilityName`, `dateAdded`, `shortDescription`, `requiredAction`, `dueDate`.
- Entry, optional: `knownRansomwareCampaignUse` (`Known`/`Unknown`), `forensicTriage` (`Yes`/`No`, added with BOD 26-04), `notes` (URLs separated by ` ; `, always includes an NVD link today), `cwes` (array of `CWE-N`, 175 empty).
- 305 vendors, 765 vendor/product pairs. Chrome appears as `Google` / `Chromium V8`, `Chromium`, `Chrome` and others, so picking works at vendor level with aliases.
- `requiredAction` is free text; some older entries still mention BOD 22-01.
