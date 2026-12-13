// Exposure checklist loading (docs/08, D56). Tier 1 questions come from the
// feed (kev.mjs tier1Questions); Tier 2 files are static, reviewed JSON loaded
// lazily, only for picked vendors, after the feed has rendered. Visitors never
// cause function runs or API calls: these are plain static-file GETs.
//
// VENDOR SLUG RULE (Samus: use this for file names; test/exposure.test.mjs
// pins it):
//   slug = vendorProject, Unicode NFKD-normalised with accents removed,
//   lowercased, every run of
//   characters outside a-z0-9 replaced by a single "-", leading and trailing
//   "-" removed, cut to 60 characters (then trailing "-" removed again).
//   "Palo Alto Networks" -> "palo-alto-networks"; "F5" -> "f5";
//   "Adobe/Acrobat" -> "adobe-acrobat"; "D-Link" -> "d-link".
//   A vendor whose slug is empty (e.g. only symbols) has no Tier 2 file.
// Files: /data/exposure/tier2/<slug>.json (public/data/exposure/tier2/).
// Alias picks load their vendor's file ("Google Chrome" -> "google.json").
//
// MANIFEST: /data/exposure/tier2/index.json, optional but recommended:
//   { "slugs": ["fortinet", "google", "microsoft"] }
// When it is present, only listed vendors are requested, so the browser never
// asks for a missing file. When it is missing or unreadable we fall back to
// requesting each vendor's file directly; a 404 there is not an error.
//
// A Tier 2 file is validated by kev.mjs parseTier2, and its "vendor" must
// slug to the file name it was loaded from.

import { ALIASES, tier1Questions, parseTier2 } from "./kev.mjs";

export { tier1Questions };

export const TIER2_BASE = "/data/exposure/tier2/";
export const MANIFEST_URL = `${TIER2_BASE}index.json`;
export const TIER2_TIMEOUT_MS = 10_000;
export const MAX_TIER2_BYTES = 256 * 1024;
export const MAX_MANIFEST_BYTES = 64 * 1024;
export const MAX_MANIFEST_SLUGS = 2_000;
export const MAX_VENDORS_PER_LOAD = 50;

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

export function vendorSlug(vendor) {
  if (typeof vendor !== "string") return "";
  return vendor.toLowerCase().normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
}

export function tier2Url(slug) {
  if (!SLUG_RE.test(slug)) throw new Error("bad vendor slug");
  return `${TIER2_BASE}${slug}.json`;
}

// The vendors whose Tier 2 files apply to a list of picks: an alias maps to
// its vendor, duplicates are removed, order is kept.
export function vendorsForPicks(picks) {
  const out = [];
  for (const p of Array.isArray(picks) ? picks : []) {
    if (typeof p !== "string") continue;
    const v = Object.hasOwn(ALIASES, p) ? ALIASES[p].vendor : p;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

const fail = (kind, message) => Object.assign(new Error(message), { kind });

// GET a small same-origin JSON file. Resolves { status: "missing" } on 404 and
// { status: "ok", json } otherwise; throws errors with a `kind`: "timeout",
// "network", "http", "content-type", "too-large", "invalid".
async function getJson(url, { fetchImpl, timeoutMs, maxBytes, signal }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("timeout")), timeoutMs);
  const onAbort = () => ctrl.abort(signal.reason);
  signal?.addEventListener("abort", onAbort, { once: true });
  const timedOut = () => ctrl.signal.aborted && !signal?.aborted;
  try {
    let res;
    try {
      res = await fetchImpl(url, { signal: ctrl.signal, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
    } catch {
      throw timedOut() ? fail("timeout", "Exposure questions took too long to load.")
        : fail("network", "Exposure questions could not be reached.");
    }
    if (res.status === 404) return { status: "missing" };
    if (!res.ok) throw fail("http", `Exposure questions returned HTTP ${res.status}.`);
    // A SPA-style fallback would answer 200 with HTML for a missing file.
    const type = String(res.headers?.get?.("content-type") ?? "").toLowerCase();
    if (!/^application\/json\b/.test(type)) throw fail("content-type", "Exposure questions were not JSON.");
    const declared = Number(res.headers?.get?.("content-length"));
    if (declared > maxBytes) throw fail("too-large", "Exposure questions file is larger than expected.");
    let text;
    try {
      text = await res.text();
    } catch {
      throw timedOut() ? fail("timeout", "Exposure questions took too long to load.")
        : fail("network", "Exposure questions download was interrupted.");
    }
    if (text.length > maxBytes) throw fail("too-large", "Exposure questions file is larger than expected.");
    try {
      return { status: "ok", json: JSON.parse(text) };
    } catch {
      throw fail("invalid", "Exposure questions file is not valid JSON.");
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

const defaults = (o = {}) => ({
  fetchImpl: o.fetchImpl ?? globalThis.fetch,
  timeoutMs: o.timeoutMs ?? TIER2_TIMEOUT_MS,
  signal: o.signal,
});

// The slugs that have a Tier 2 file, or null when there is no usable manifest
// (missing, unreadable or malformed): then callers request files directly.
export async function loadTier2Manifest(opts = {}) {
  try {
    const r = await getJson(MANIFEST_URL, { ...defaults(opts), maxBytes: MAX_MANIFEST_BYTES });
    if (r.status !== "ok" || !Array.isArray(r.json?.slugs)) return null;
    return new Set(r.json.slugs.slice(0, MAX_MANIFEST_SLUGS).filter((s) => typeof s === "string" && SLUG_RE.test(s)));
  } catch {
    return null;
  }
}

// Loads and validates one vendor's Tier 2 file. Resolves
// { status: "none", vendor, slug } when there is no file for the vendor (404,
// or not in the manifest passed as `manifest`), otherwise
// { status: "ok", vendor, slug, reviewed, questions, errors } where `errors`
// lists dropped questions. Throws (with `kind`) on a real failure.
export async function loadTier2(vendor, { manifest = null, ...opts } = {}) {
  const slug = vendorSlug(vendor);
  if (!slug || (manifest && !manifest.has(slug))) return { status: "none", vendor, slug };
  const r = await getJson(tier2Url(slug), { ...defaults(opts), maxBytes: MAX_TIER2_BYTES });
  if (r.status === "missing") return { status: "none", vendor, slug };
  const parsed = parseTier2(r.json);
  if (parsed.vendor === null || vendorSlug(parsed.vendor) !== slug) {
    throw fail("invalid", "Exposure questions file does not match its vendor.");
  }
  return { status: "ok", vendor, slug, reviewed: parsed.reviewed, questions: parsed.questions, errors: parsed.errors };
}

// Loads Tier 2 questions for a list of picks (aliases map to their vendor).
// One failing vendor never blocks the others. Resolves
// { questions, loaded: [vendor], none: [vendor], failed: [{ vendor, kind, message }] }.
// Question ids are unique across files (first wins).
export async function loadTier2ForPicks(picks, opts = {}) {
  const vendors = vendorsForPicks(picks).slice(0, MAX_VENDORS_PER_LOAD);
  const result = { questions: [], loaded: [], none: [], failed: [] };
  if (vendors.length === 0) return result;
  const manifest = opts.manifest !== undefined ? opts.manifest : await loadTier2Manifest(opts);
  const settled = await Promise.allSettled(vendors.map((v) => loadTier2(v, { ...opts, manifest })));
  const ids = new Set();
  settled.forEach((s, i) => {
    const vendor = vendors[i];
    if (s.status === "rejected") {
      result.failed.push({ vendor, kind: s.reason?.kind ?? "network", message: String(s.reason?.message ?? "failed") });
    } else if (s.value.status === "none") {
      result.none.push(vendor);
    } else {
      result.loaded.push(vendor);
      for (const q of s.value.questions) {
        if (!ids.has(q.id)) { ids.add(q.id); result.questions.push(q); }
      }
    }
  });
  return result;
}
