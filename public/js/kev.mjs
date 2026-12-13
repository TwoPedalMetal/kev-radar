// KEV Radar data layer: fetch, validate, pick, filter, sort, word and
// apply exposure answers to the CISA KEV catalog.
//
// Pure functions with no DOM access, so `node --test` can check every rule
// (skill web-platform-vanilla). The UI imports this module; it never touches
// the raw feed itself.
//
// Rules come from docs/01-kev-catalog.md (feed, schema, wording) and
// docs/08-exposure-checklist.md (Tier 1/Tier 2 questions, answer rules).
// Feed text is untrusted: callers render every string with textContent.

export const FEED_URL =
  "https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json";

// Limits. The feed is ~1.9 MB with ~1,830 entries (2026-12); the caps leave
// room for years of growth while stopping a hostile or broken response from
// exhausting a phone's memory.
export const FETCH_TIMEOUT_MS = 20_000;
export const MAX_FEED_BYTES = 16 * 1024 * 1024;
export const MAX_ENTRIES = 20_000;

const CVE_RE = /^CVE-[0-9]{4}-[0-9]{4,19}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const REQUIRED = ["cveID", "vendorProject", "product", "vulnerabilityName",
  "dateAdded", "shortDescription", "requiredAction", "dueDate"];
const DAY_MS = 86_400_000;

// ---------------------------------------------------------------- dates

// A real calendar date in YYYY-MM-DD form (rejects 2026-02-30).
export function isIsoDate(s) {
  const m = typeof s === "string" && DATE_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// Today's date as YYYY-MM-DD in the visitor's local time zone. Tests pass a
// fixed `today` string to every date-dependent function instead.
export function localToday(now = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// Whole days from `from` to `to` (both YYYY-MM-DD); negative if `to` is earlier.
export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function addDays(date, n) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- validation

// Returns null for a usable entry, or a short reason it was dropped.
export function validateEntry(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "not an object";
  for (const k of REQUIRED) {
    if (typeof v[k] !== "string" || v[k].trim() === "") return `missing ${k}`;
  }
  if (!CVE_RE.test(v.cveID)) return "bad cveID";
  if (!isIsoDate(v.dateAdded) || !isIsoDate(v.dueDate)) return "bad date";
  return null;
}

// Copies only the known fields, so nothing unexpected from upstream rides
// along into the UI, and normalises the optional ones.
function normalise(v) {
  return {
    cveID: v.cveID,
    vendorProject: v.vendorProject.trim(),
    product: v.product.trim(),
    vulnerabilityName: v.vulnerabilityName,
    dateAdded: v.dateAdded,
    dueDate: v.dueDate,
    shortDescription: v.shortDescription,
    requiredAction: v.requiredAction,
    // Only "Known" is a confirmation; anything else (including odd values) is Unknown.
    knownRansomwareCampaignUse: v.knownRansomwareCampaignUse === "Known" ? "Known" : "Unknown",
    forensicTriage: v.forensicTriage === "Yes" ? "Yes" : "No",
    notes: typeof v.notes === "string" ? v.notes : "",
    cwes: Array.isArray(v.cwes) ? v.cwes.filter((c) => typeof c === "string" && /^CWE-\d{1,6}$/.test(c)) : [],
  };
}

// Keeps good entries and lists the dropped ones; one bad entry never fails
// the page. Throws only when the document isn't a KEV catalog at all.
// Duplicate cveIDs keep the first copy.
export function parseCatalog(json) {
  if (!json || typeof json !== "object" || !Array.isArray(json.vulnerabilities)) {
    throw new Error("not a KEV catalog");
  }
  if (json.vulnerabilities.length > MAX_ENTRIES) throw new Error("catalog too large");
  const entries = [];
  const dropped = [];
  const seen = new Set();
  for (const v of json.vulnerabilities) {
    let reason = validateEntry(v);
    if (!reason && seen.has(v.cveID)) reason = "duplicate cveID";
    if (reason) {
      dropped.push({ cveID: typeof v?.cveID === "string" ? v.cveID.slice(0, 40) : null, reason });
      continue;
    }
    seen.add(v.cveID);
    entries.push(normalise(v));
  }
  return {
    catalogVersion: typeof json.catalogVersion === "string" ? json.catalogVersion : "",
    dateReleased: typeof json.dateReleased === "string" ? json.dateReleased : "",
    entries,
    dropped,
  };
}

// ---------------------------------------------------------------- fetching

// Fetches and parses the feed. `fetchImpl` is injectable so tests use a fake.
// The feed is served as text/plain, so parse the text ourselves rather than
// trusting the MIME type. Errors carry a `kind` the UI maps to plain wording:
// "timeout", "network", "http", "too-large", "invalid".
export async function fetchCatalog({ fetchImpl = globalThis.fetch, url = FEED_URL,
  timeoutMs = FETCH_TIMEOUT_MS, signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("timeout")), timeoutMs);
  const onAbort = () => ctrl.abort(signal.reason);
  signal?.addEventListener("abort", onAbort, { once: true });
  const fail = (kind, message) => Object.assign(new Error(message), { kind });
  try {
    let res;
    try {
      res = await fetchImpl(url, { signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    } catch {
      throw ctrl.signal.aborted && !signal?.aborted
        ? fail("timeout", "The KEV feed took too long to load.")
        : fail("network", "The KEV feed could not be reached.");
    }
    if (!res.ok) throw fail("http", `The KEV feed returned HTTP ${res.status}.`);
    const declared = Number(res.headers?.get?.("content-length"));
    if (declared > MAX_FEED_BYTES) throw fail("too-large", "The KEV feed is larger than expected.");
    let text;
    try {
      text = await res.text();
    } catch {
      throw ctrl.signal.aborted && !signal?.aborted
        ? fail("timeout", "The KEV feed took too long to load.")
        : fail("network", "The KEV feed download was interrupted.");
    }
    if (text.length > MAX_FEED_BYTES) throw fail("too-large", "The KEV feed is larger than expected.");
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw fail("invalid", "The KEV feed is not valid JSON.");
    }
    try {
      return parseCatalog(json);
    } catch (e) {
      throw fail("invalid", `The KEV feed is not in the expected format (${e.message}).`);
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

// ---------------------------------------------------------------- links

// The CVE link is built from a validated id, never taken from the feed (P4).
// cve.org is the default target (Q4 default); NVD goes in the details.
export function cveLink(cveID) {
  if (!CVE_RE.test(cveID)) throw new Error("bad cveID");
  return `https://www.cve.org/CVERecord?id=${cveID}`;
}

export function nvdLink(cveID) {
  if (!CVE_RE.test(cveID)) throw new Error("bad cveID");
  return `https://nvd.nist.gov/vuln/detail/${cveID}`;
}

// Links from `notes` (separated by ";"): https only, normalised by URL(),
// no credentials in the URL, duplicates removed.
export function safeLinks(notes) {
  if (typeof notes !== "string") return [];
  const out = [];
  for (const part of notes.split(";")) {
    try {
      const u = new URL(part.trim());
      if (u.protocol !== "https:" || u.username || u.password) continue;
      if (!out.includes(u.href)) out.push(u.href);
    } catch { /* not a URL: skip */ }
  }
  return out;
}

// ---------------------------------------------------------------- picking

// Aliases: names people use that don't match vendorProject/product (P2, Q6).
// Each alias covers a vendor's products whose name contains one of the
// listed substrings. Keep the table small and tested.
export const ALIASES = Object.freeze({
  "Google Chrome": Object.freeze({
    vendor: "Google",
    productIncludes: Object.freeze(["Chrom"]),
    question: "Do you use Google Chrome or another Chromium-based browser (for example Microsoft Edge, Brave or Opera)?",
  }),
});

// The picker's options: every vendor in the feed plus the aliases whose
// vendor is present, sorted case-insensitively, with entry counts.
export function vendorIndex(entries) {
  const counts = new Map();
  for (const e of entries) counts.set(e.vendorProject, (counts.get(e.vendorProject) ?? 0) + 1);
  const out = [...counts].map(([name, count]) => ({ name, count, alias: false }));
  for (const name of Object.keys(ALIASES)) {
    const count = entries.filter((e) => matchesPick(e, name)).length;
    if (count > 0) out.push({ name, count, alias: true });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name, "en", { sensitivity: "base" }));
}

// Case-insensitive search of the picker options; empty query returns all.
export function searchVendors(index, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return index;
  return index.filter((v) => v.name.toLowerCase().includes(q));
}

export function matchesPick(entry, pick) {
  const alias = Object.hasOwn(ALIASES, pick) ? ALIASES[pick] : null;
  if (alias) {
    return entry.vendorProject === alias.vendor &&
      alias.productIncludes.some((s) => entry.product.includes(s));
  }
  return entry.vendorProject === pick;
}

// Entries for any of the picked vendors/aliases.
export function selectEntries(entries, picks) {
  const list = [...new Set(picks ?? [])];
  if (list.length === 0) return [];
  return entries.filter((e) => list.some((p) => matchesPick(e, p)));
}

// ---------------------------------------------------------------- filters and sorts

// filters: { ransomwareOnly, addedWithinDays, forensicTriageOnly, products }
// `products` (optional) is a list of exact product names to keep.
export function filterEntries(entries, filters = {}, today = localToday()) {
  const { ransomwareOnly, addedWithinDays, forensicTriageOnly, products } = filters;
  const since = Number.isInteger(addedWithinDays) && addedWithinDays >= 0
    ? addDays(today, -addedWithinDays) : null;
  const productSet = Array.isArray(products) && products.length ? new Set(products) : null;
  return entries.filter((e) =>
    (!ransomwareOnly || e.knownRansomwareCampaignUse === "Known") &&
    (!forensicTriageOnly || e.forensicTriage === "Yes") &&
    (!since || e.dateAdded >= since) &&
    (!productSet || productSet.has(e.product)));
}

// Default order (Q3 default): newest added first, then CVE id for a stable order.
export function newestFirst(a, b) {
  return b.dateAdded.localeCompare(a.dateAdded) || a.cveID.localeCompare(b.cveID);
}

// Optional order: by CISA federal due date, latest first (the few still ahead
// come first; almost all are already past, docs/01 § 3).
export function dueDateLatestFirst(a, b) {
  return b.dueDate.localeCompare(a.dueDate) || newestFirst(a, b);
}

export const SORTS = Object.freeze({ newest: newestFirst, dueDate: dueDateLatestFirst });

export function sortEntries(entries, sort = "newest") {
  const cmp = Object.hasOwn(SORTS, sort) ? SORTS[sort] : newestFirst;
  return [...entries].sort(cmp);
}

// ---------------------------------------------------------------- wording

// The due date is a CISA federal due date under BOD 26-04, not the
// business's own deadline. Never "overdue" (kev-catalog skill).
export function dueDateText(entry, today = localToday()) {
  const d = daysBetween(today, entry.dueDate);
  if (d < 0) return { past: true, text: `Past the CISA federal due date (${entry.dueDate})` };
  if (d === 0) return { past: false, text: `CISA federal due date: today (${entry.dueDate})` };
  return { past: false, text: `CISA federal due date: ${entry.dueDate} (in ${d} day${d === 1 ? "" : "s"})` };
}

// Only a CISA confirmation is shown; "Unknown" is never shown as "no".
export function ransomwareText(entry) {
  return entry.knownRansomwareCampaignUse === "Known"
    ? "Used in ransomware campaigns (CISA confirmed)" : null;
}

export function forensicTriageText(entry) {
  return entry.forensicTriage === "Yes"
    ? "CISA requires federal agencies to check for compromise" : null;
}

export const MAY_AFFECT_TEXT =
  "May affect you if you run this product. Check the vendor advisory for affected versions.";

// Entries added after the user's last review (docs/08 § 4).
export function newSince(entries, lastReviewed) {
  if (!isIsoDate(lastReviewed)) return [];
  return entries.filter((e) => e.dateAdded > lastReviewed);
}

// ---------------------------------------------------------------- exposure checklist

export const ANSWERS = Object.freeze(["yes", "no", "unsure"]);
const QUESTION_ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

// Stable, storage-safe id for a Tier 1 question: lowercase slug of the
// vendor and product (or alias), prefixed so it can't collide with Tier 2.
function slug(s) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

// Tier 1 questions, generated from the feed (docs/08 § 3): one "Do you use
// <product>?" per KEV product of each picked vendor. Products covered by an
// alias are folded into the alias's single question.
export function tier1Questions(entries, picks) {
  const selected = selectEntries(entries, picks);
  const byId = new Map();
  for (const e of selected) {
    const aliasName = Object.keys(ALIASES).find((n) => matchesPick(e, n));
    const [id, text] = aliasName
      ? [`t1-${slug(aliasName)}`, ALIASES[aliasName].question]
      : [`t1-${slug(e.vendorProject)}--${slug(e.product)}`, `Do you use ${e.vendorProject} ${e.product}?`];
    if (!byId.has(id)) byId.set(id, { id, tier: 1, text, vendor: e.vendorProject, setsAsideWhenNo: [] });
    byId.get(id).setsAsideWhenNo.push(e.cveID);
  }
  return [...byId.values()].sort((a, b) => a.text.localeCompare(b.text, "en", { sensitivity: "base" }));
}

// Validates a Tier 2 file (public/data/exposure/<vendor>.json, docs/08 § 3).
// Bad questions are dropped with a reason; a file that isn't the right shape
// yields no questions. Text stays plain text for textContent.
export function parseTier2(json) {
  const errors = [];
  if (!json || typeof json !== "object" || typeof json.vendor !== "string" || !Array.isArray(json.questions)) {
    return { vendor: null, reviewed: null, questions: [], errors: ["not an exposure file"] };
  }
  if (!isIsoDate(json.reviewed)) errors.push("missing or bad reviewed date");
  const questions = [];
  const ids = new Set();
  for (const q of json.questions.slice(0, 500)) {
    const id = q?.id;
    const bad = (why) => errors.push(`${typeof id === "string" ? id.slice(0, 80) : "?"}: ${why}`);
    if (typeof id !== "string" || !QUESTION_ID_RE.test(id) || id.startsWith("t1-")) { bad("bad id"); continue; }
    if (ids.has(id)) { bad("duplicate id"); continue; }
    if (typeof q.text !== "string" || !q.text.trim() || q.text.length > 300) { bad("bad text"); continue; }
    if (q.help !== undefined && (typeof q.help !== "string" || q.help.length > 1000)) { bad("bad help"); continue; }
    const cves = q.setsAsideWhenNo;
    if (!Array.isArray(cves) || cves.length === 0 || !cves.every((c) => typeof c === "string" && CVE_RE.test(c))) {
      bad("bad setsAsideWhenNo"); continue;
    }
    const sources = Array.isArray(q.sources) ? q.sources.filter((s) => typeof s === "string") : [];
    const safe = safeLinks(sources.join(" ; "));
    if (safe.length === 0) { bad("needs at least one https source"); continue; }
    ids.add(id);
    questions.push({ id, tier: 2, text: q.text, help: q.help ?? "", vendor: json.vendor,
      setsAsideWhenNo: [...new Set(cves)], sources: safe });
  }
  return { vendor: json.vendor, reviewed: isIsoDate(json.reviewed) ? json.reviewed : null, questions, errors };
}

// Applies answers (docs/08 § 4). Only "no" sets an entry aside; "unsure",
// "yes", unanswered and unknown values keep it on the review list. Set-aside
// entries stay visible with the questions that set them aside; nothing is
// ever called "not affected".
export function applyAnswers(entries, questions, answers = {}) {
  const reasons = new Map();
  for (const q of questions) {
    if (!Object.hasOwn(answers, q.id) || answers[q.id] !== "no") continue;
    for (const cve of q.setsAsideWhenNo) {
      if (!reasons.has(cve)) reasons.set(cve, []);
      reasons.get(cve).push(q.text);
    }
  }
  const review = [];
  const setAside = [];
  for (const e of entries) {
    if (reasons.has(e.cveID)) setAside.push({ entry: e, because: reasons.get(e.cveID) });
    else review.push(e);
  }
  return { review, setAside };
}

// Cleans answers loaded from localStorage or Supabase: only known question
// ids and the three answer codes survive (docs/08 § 5: answer codes only).
export function sanitiseAnswers(raw, questions) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const ids = new Set(questions.map((q) => q.id));
  for (const [k, v] of Object.entries(raw)) {
    if (ids.has(k) && ANSWERS.includes(v)) out[k] = v;
  }
  return out;
}
