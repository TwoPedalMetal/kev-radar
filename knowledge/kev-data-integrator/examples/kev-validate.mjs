// Worked example: validate KEV entries, extract safe links, match vendors.
// Pure functions (no DOM, no fetch) so node --test can check them.
// Rules come from the KEV JSON schema (cisagov/kev-data) and docs/01-kev-catalog.md.

const CVE_RE = /^CVE-[0-9]{4}-[0-9]{4,19}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REQUIRED = ["cveID", "vendorProject", "product", "vulnerabilityName",
  "dateAdded", "shortDescription", "requiredAction", "dueDate"];

export function validateEntry(v) {
  if (!v || typeof v !== "object") return "not an object";
  for (const k of REQUIRED) {
    if (typeof v[k] !== "string" || v[k].trim() === "") return `missing ${k}`;
  }
  if (!CVE_RE.test(v.cveID)) return "bad cveID";
  if (!DATE_RE.test(v.dateAdded) || !DATE_RE.test(v.dueDate)) return "bad date";
  return null;
}

// Keep good entries, count bad ones; never fail the whole catalog for one entry.
export function parseCatalog(json) {
  if (!json || !Array.isArray(json.vulnerabilities)) throw new Error("not a KEV catalog");
  const entries = [];
  const dropped = [];
  for (const v of json.vulnerabilities) {
    const reason = validateEntry(v);
    if (reason) { dropped.push({ cveID: v?.cveID, reason }); continue; }
    entries.push({
      ...v,
      knownRansomwareCampaignUse: v.knownRansomwareCampaignUse === "Known" ? "Known" : "Unknown",
      forensicTriage: v.forensicTriage === "Yes" ? "Yes" : "No",
      cwes: Array.isArray(v.cwes) ? v.cwes : [],
    });
  }
  return { catalogVersion: json.catalogVersion, entries, dropped };
}

// Links from `notes` (separated by ";"): https only, normalised by URL().
export function safeLinks(notes) {
  if (typeof notes !== "string") return [];
  const out = [];
  for (const part of notes.split(";")) {
    try {
      const u = new URL(part.trim());
      if (u.protocol === "https:") out.push(u.href);
    } catch { /* not a URL: skip */ }
  }
  return out;
}

// The CVE link is built from a validated id, never taken from the feed.
export function cveLink(cveID) {
  if (!CVE_RE.test(cveID)) throw new Error("bad cveID");
  return `https://www.cve.org/CVERecord?id=${cveID}`;
}

// Vendor picking with a small alias table: "Google Chrome" covers the Chromium products.
export const ALIASES = {
  "Google Chrome": { vendor: "Google", productIncludes: ["Chrom"] },
};
export function matches(entry, pick) {
  const alias = ALIASES[pick];
  if (alias) {
    return entry.vendorProject === alias.vendor &&
      alias.productIncludes.some((s) => entry.product.includes(s));
  }
  return entry.vendorProject === pick;
}

// Default order (decision Q3 default): newest added first, then CVE id.
export function newestFirst(a, b) {
  return b.dateAdded.localeCompare(a.dateAdded) || a.cveID.localeCompare(b.cveID);
}
