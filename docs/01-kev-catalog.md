# 01 — The CISA KEV catalog: data, schema and intended use

Researched 2026-12-13. Source IDs in square brackets (`[S1]`) point to
[sources.md](sources.md), which gives the URL and the date each source was read.
Anything not confirmed in an official source is marked **[UNVERIFIED]**.

## 1. What the catalog is

- CISA maintains the Known Exploited Vulnerabilities (KEV) catalog as "the
  authoritative source of vulnerabilities that have been exploited in the
  wild" and "strongly recommends all organizations review and monitor" it
  [S4].
- A vulnerability is added when it meets three thresholds: it has a CVE ID;
  there is reliable evidence of active exploitation in the wild; and there is a
  clear remediation action, such as a vendor update [S4]. The BOD 26-04 FAQ
  adds a fourth condition: it "carries significant risk to U.S. government
  information systems" [S6].
- Scanning, security research and a proof of concept do **not** count as
  active exploitation; attempted exploitation (including on a honeypot) does
  [S4].
- CISA "aims to update the KEV within 24 hours" of identifying a new in-scope
  vulnerability [S6]. Entries are removed only rarely, for an error or similar
  problem, and are usually restored later [S6].
- An old CVE being added does not mean CISA is seeing exploitation right now
  [S6].

## 2. The data source we'll use: the GitHub mirror

`https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json`

- The `cisagov/kev-data` repository holds the KEV data files (JSON and CSV)
  and the current JSON schema. It is updated "shortly after the canonical
  source at cisa.gov is updated, which typically happens weekdays during
  normal US Eastern business hours"; the two should be in sync "within minutes
  of each other" [S2].
- Licence: CC0 (public domain), "identical to the licensing found at"
  cisa.gov [S2]. No attribution is legally required; we'll still credit CISA on
  the Resources page.
- The schema file is "not expected to be updated frequently (perhaps a few
  times per year)" [S2].

### Fetch check (2026-12-13, from this session) [S1]

| Item | Observed |
|---|---|
| HTTP status | 200 |
| Size | 1,937,523 bytes (about 1.9 MB) |
| `access-control-allow-origin` | `*` (browser can fetch it directly) |
| `cache-control` | `max-age=300` |
| `content-type` | `text/plain; charset=utf-8` (so call `response.json()`, don't rely on the MIME type) |
| `etag` | present (conditional requests possible **[UNVERIFIED]** that raw.githubusercontent.com honours `If-None-Match`) |
| `x-content-type-options` | `nosniff` |
| `catalogVersion` / `dateReleased` | `2026.12.11` / `2026-12-11T20:18:40.5654Z` |
| `count` | 1,826 (matches the array length) |

Rate limits on `raw.githubusercontent.com` are not documented in the sources
read here **[UNVERIFIED]**. Each visitor fetches once per visit and the browser
caches for 5 minutes, so traffic per visitor is small.

## 3. Schema [S3]

Top level (all required): `catalogVersion` (string), `dateReleased`
(date-time), `count` (integer), `vulnerabilities` (array).

Each vulnerability:

| Field | Type | Required | Meaning (schema description) |
|---|---|---|---|
| `cveID` | string, pattern `^CVE-[0-9]{4}-[0-9]{4,19}$` | yes | The CVE ID; the number part can be more than 4 digits |
| `vendorProject` | string | yes | Vendor or project name |
| `product` | string | yes | Product |
| `vulnerabilityName` | string | yes | Name of the vulnerability |
| `dateAdded` | date `YYYY-MM-DD` | yes | Date added to the catalog |
| `shortDescription` | string | yes | Short description |
| `requiredAction` | string | yes | The required action |
| `dueDate` | date `YYYY-MM-DD` | yes | Date the required action is due |
| `knownRansomwareCampaignUse` | string | no | `Known` if used in a ransomware campaign; `Unknown` if CISA lacks confirmation |
| `forensicTriage` | string | no | `Yes` if forensic triage is required per BOD 26-04, else `No` |
| `notes` | string | no | Additional notes (in practice: reference URLs separated by ` ; `) |
| `cwes` | array of `CWE-N` strings | no | CWE codes |

**New since the field list in the project brief:** `forensicTriage`. It was
added with BOD 26-04 (§4). All 136 entries with `Yes` were added on or after
2026-06-10 [S1].

### What the live data looks like (computed from [S1], 2026-12-13)

- `knownRansomwareCampaignUse`: 364 `Known`, 1,462 `Unknown`. Only those two
  values occur. Treat anything else as `Unknown`.
- `requiredAction` is free text. The four most common strings cover 1,684 of
  1,826 entries; newer ones refer to BOD 26-04 and "Forensics Triage
  Requirements" and can be several sentences long.
- `notes` is never empty and always contains an `nvd.nist.gov` link; other
  links (vendor advisories, BOD 26-04) are separated by ` ; `.
- `cwes`: 175 entries have an empty array.
- Vendors: 305 distinct `vendorProject` values, 765 distinct vendor+product
  pairs. No case or whitespace duplicates in vendor names today.
- Example counts: Microsoft 395 (118 ransomware-known), Google 77, Fortinet 33.
- **Product names don't match how people talk.** There is no product called
  "Google Chrome": Chrome entries are `Google` / `Chromium V8` (41),
  `Chromium` (7), `Chromium Mojo`, `Chrome`, `Chrome Blink` and others. A
  picker should work at vendor level, with optional product filtering and a
  small alias table ("Chrome" → Google products containing "Chrom", plus the
  exact names `Dawn` and `Skia`, D31; not Brotli, Pixel or Microsoft Edge).
- **Due dates are almost all in the past.** On 2026-12-13 only 9 of 1,826
  entries have `dueDate` today or later (1 of 395 Microsoft entries). Ranking
  "by due date" shows a list that is nearly all past the federal due date. See decision D28 in
  [decision-log.md](decision-log.md).
- Gap between `dateAdded` and `dueDate`: for entries added before 2026-06-10
  it is mostly 21 days (1,025), 14 (254) or about 6 months (238). For the 209
  entries added since 2026-06-10 it is 3 days (164) or 14 days (45), which
  matches the BOD 26-04 timelines (§4).

## 4. Due dates: BOD 22-01 is revoked; BOD 26-04 applies

The project brief says due dates apply under **BOD 22-01**. That is out of
date:

- **BOD 22-01 was revoked on 2026-06-10** and "is superseded by BOD 26-04"
  [S7]. BOD 26-04 "supersedes and hereby revokes BOD 19-02 ... and BOD 22-01"
  [S5]. The kev-data README now cites BOD 26-04 as the authority for KEV
  additions [S2].
- BOD 26-04, *Prioritizing Security Updates Based on Risk*, was issued
  2026-06-10. It "carries forward the KEV catalog criteria from BOD 22-01"
  [S4].
- Under BOD 26-04 the remediation deadline depends on four variables: whether
  the asset is publicly exposed, whether the CVE is in the KEV, whether
  exploitation is automatable, and whether technical impact is partial or
  total [S5]. The table itself is published as an image [S5]; the text gives
  one fixed point: "if CISA determines that the vulnerability is present in a
  publicly exposed asset, the technical impact is total, and that it is
  automatable by an adversary, the KEV's due date will reflect a 3-day
  patching deadline" [S6].
- **How the KEV `dueDate` is set now:** "CISA calculates the due date
  according to the Vulnerability Response Timeline Table using available data
  to determine whether there is evidence that the vulnerability is present in
  a publicly exposed asset" [S6]. So it is one date per CVE, based on CISA's
  view of the federal estate, not of any particular organisation.
- "& forensic triage" means the agency must remediate within the timeline
  (three days) and check whether the system was compromised [S5]. That is what
  `forensicTriage: "Yes"` flags.
- Under the old BOD 22-01 the default was 6 months for CVEs assigned before
  2021 and two weeks for others [S7].

### Who must follow it

- A BOD is "a compulsory direction to federal, executive branch, departments,
  and agencies"; it does not apply to national security systems [S5]. It
  "does not apply to contractors" unless the contract says so [S5].
- "Although not bound by BOD 26-04, every organization, including those in
  state, local, tribal, and territorial (SLTT) governments and private
  industry can significantly strengthen their security and resilience posture
  by prioritizing the remediation of the vulnerabilities listed in the KEV
  catalog" [S4].
- CISA recommends organisations "use the KEV catalog as an input to their
  vulnerability management prioritization framework", for example SSVC [S4],
  and says the KEV is **not** the only list to worry about [S6].

### What this means for a small business (how the app should say it)

1. The due date is a **federal deadline**, not a legal deadline for a private
   business. Label it "CISA federal due date" and explain it on the How it
   works page. Don't call an item "overdue" for the business; say "past the
   federal deadline".
2. The useful signals are: "this is being exploited in the wild" (every KEV
   entry), "used by ransomware" (`Known`), and how recently it was added.
   CISA's own advice is to address KEV entries immediately [S4].
3. A business can't tell from the KEV whether it is affected: KEV lists vendor
   and product, not versions or configurations. The app must say "may affect
   you if you run this product; check the vendor advisory linked in Notes".
4. Embedded products: if a listed component is inside another vendor's
   product, contact that vendor [S6]. Worth one line on How it works.
5. The app is a prioritisation aid, not a scanner, and doesn't replace patch
   management. CISA itself says the KEV is not the only list to track [S6].

## 5. The CVE link

Each entry already includes an NVD link in `notes` [S1]. The cisa.gov catalog
page links each CVE to `https://www.cve.org/CVERecord?id=<CVE ID>` (seen in
search results for the catalog page, 2026-12-13) [S8]. Build the link from
`cveID` (validated against the schema pattern) rather than from `notes`, so no
upstream URL is ever placed in an `href` unchecked. Decision D28 picks cve.org,
with NVD as a second link.

## 6. Security notes for the front end

- Feed text is untrusted: render every field with `textContent` (CLAUDE.md).
- Validate before use: `cveID` against the schema pattern; `dueDate` and
  `dateAdded` as `YYYY-MM-DD`; treat a missing optional field as absent. Drop
  (and count) entries that fail, rather than failing the whole page.
- Links from `notes` (if shown at all): `safeNoteLinks` returns
  `{ url, host, label }` (D31). Only `https:` URLs built with `URL()`; no
  credentials, IP literals or single-label hosts (localhost); at most 20 links
  from the first 8 KiB / 64 parts. UI contract: always show `host` as visible
  text next to the label (e.g. "BOD 26-04 (www.cisa.gov)"); put the label in its
  own element with `dir="auto"` and CSS `unicode-bidi: isolate`; `textContent`
  only; set `href` only from `url`; add `rel="noopener noreferrer"`. A part may
  be `Label: https://...` (CISA labels the BOD 26-04 and Forensics Triage
  links); labels that look like a URL, scheme or domain are dropped to null.
  `safeLinks` now accepts those parts too (a behaviour change for
  `parseTier2`: only the URL is kept, still https-only).
- Wording (D31): the due date reads "CISA federal due date: DATE (for federal
  agencies)" with no countdown; `DUE_DATE_EXPLANATION` and `PRIORITISE_TEXT`
  explain it. `requiredAction` is CISA's text; entries citing BOD 22-01 get
  `BOD_22_01_CAVEAT`. Ransomware "Unknown" reads "CISA has not confirmed
  ransomware use. That doesn't rule it out." (quiet text, not a badge).
- CSP: add `https://raw.githubusercontent.com` to `connect-src` only.
- Keep the picked vendors in `localStorage` only; nothing about the user's
  stack leaves the browser. Say so on the page (it is the business's attack
  surface).
