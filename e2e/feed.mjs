// Deterministic KEV feed fixtures for the browser tests. No randomness from
// the clock or Math.random: the same call always returns the same feed.
//
// Shape matches the live CISA feed (docs/01-kev-catalog.md). Everything is
// synthetic (CVE-2098-*), so nothing here can be mistaken for a real entry.

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n, w = 2) => String(n).padStart(w, "0");
const isoFromDay = (day) => new Date(Date.UTC(2021, 10, 3) + day * 86_400_000).toISOString().slice(0, 10);

// Named vendors the specs rely on (counts are exact; see FIXED below).
export const FIXED = {
  Fortinet: { count: 95, products: ["FortiOS", "FortiWeb", "FortiClient EMS"] },
  Microsoft: { count: 300, products: ["Windows", "Exchange Server", "Office"] },
  Google: { count: 60, products: ["Chromium V8", "Chromium", "Chrome"] },
  // Exactly 3 entries: "fewer than 25" case.
  Tinyvendor: { count: 3, products: ["Widget"] },
  // Long unbreakable strings: overflow-wrap test (D49).
  Longname: { count: 2, products: ["P".repeat(90)] },
};
export const LONG_VENDOR = "Longname";
export const BIG_COUNT = 1826;

function entry(rand, i, vendor, product, forced = {}) {
  const added = 5 + Math.floor(rand() * 1850);       // days since 2021-11-03
  const dueFuture = i % 97 === 0;                     // a few due dates in the future
  const dueDay = dueFuture ? 1900 : added + 21;
  return {
    cveID: `CVE-2098-${pad(1000 + i, 4)}`,
    vendorProject: vendor,
    product,
    vulnerabilityName: `${vendor} ${product} synthetic flaw ${i}`,
    dateAdded: isoFromDay(added),
    shortDescription: `Synthetic description ${i} for ${vendor} ${product}.`,
    requiredAction: "Apply mitigations per vendor instructions or discontinue use of the product if mitigations are unavailable.",
    dueDate: isoFromDay(dueDay),
    knownRansomwareCampaignUse: rand() < 0.2 ? "Known" : "Unknown",
    ...(i % 5 === 0 ? { forensicTriage: i % 10 === 0 ? "Yes" : "No" } : {}),
    notes: `https://example.com/advisory/${i} ; https://nvd.nist.gov/vuln/detail/CVE-2098-${pad(1000 + i, 4)}`,
    cwes: i % 7 === 0 ? [] : [`CWE-${100 + (i % 50)}`],
    ...forced,
  };
}

// Vendor name pool for the long tail: more than 30 contain "a" so the picker
// cap (30 + "N more") can be tested.
const TAIL_WORDS = ["Acme", "Banyan", "Cobalt", "Dynamo", "Ember", "Falcon", "Garnet", "Harbor", "Indigo", "Juniper",
  "Kestrel", "Lantern", "Mariner", "Nimbus", "Orchard", "Paragon", "Quartz", "Ridgeway", "Saffron", "Tamarack",
  "Umbra", "Vantage", "Willow", "Xenon", "Yarrow", "Zephyr"];

// n entries, deterministic. FIXED vendors first, then a long tail of vendors
// with 1-6 entries each, until the total is n. Entries are shuffled by date
// order the way the live feed is not: the page must sort for itself.
export function generateFeed(n = BIG_COUNT) {
  const rand = prng(20261213);
  const list = [];
  let i = 0;
  for (const [vendor, { count, products }] of Object.entries(FIXED)) {
    for (let k = 0; k < count && list.length < n; k++) list.push(entry(rand, i++, vendor, products[k % products.length]));
  }
  let v = 0;
  while (list.length < n) {
    const word = TAIL_WORDS[v % TAIL_WORDS.length];
    const vendor = `${word} Systems ${pad(Math.floor(v / TAIL_WORDS.length) + 1)}`;
    const count = 1 + Math.floor(rand() * 6);
    for (let k = 0; k < count && list.length < n; k++) list.push(entry(rand, i++, vendor, `Product ${k + 1}`));
    v++;
  }
  return wrap(list);
}

export function wrap(vulnerabilities) {
  return {
    title: "CISA Catalog of Known Exploited Vulnerabilities (synthetic test data)",
    catalogVersion: "2098.01.01",
    dateReleased: "2026-12-10T15:00:00.000Z",
    count: vulnerabilities.length,
    vulnerabilities,
  };
}

// Small feed with the edge cases from the testing-node-playwright skill.
export function smallFeed() {
  const rand = prng(7);
  const list = [
    entry(rand, 1, "Fortinet", "FortiOS", { knownRansomwareCampaignUse: "Known", forensicTriage: "Yes", dueDate: "2025-01-01" }),
    entry(rand, 2, "Fortinet", "FortiWeb", { knownRansomwareCampaignUse: "Unknown", dueDate: "2099-01-01" }),
    entry(rand, 3, "<img src=x onerror=alert(1)>", "<b>bold</b>", { vulnerabilityName: "<script>alert(1)</script>" }),
    entry(rand, 4, "Tinyvendor", "Widget", { cwes: [], notes: "not a url ; javascript:alert(1) ; https://example.com/ok" }),
  ];
  // A malformed entry: dropped and counted, never fatal.
  list.push({ cveID: "not-a-cve", vendorProject: "Broken" });
  return wrap(list);
}
