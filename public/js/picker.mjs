// Vendor/product picker logic (D51). Pure functions, no DOM, built on the
// kev.mjs data layer (vendorIndex, searchVendors, ALIASES) rather than a
// second one. The UI renders every string with textContent.
//
// Search-first: an empty query shows no list (the page shows "Most common"
// and the newest entries instead); a query shows at most MAX_MATCHES matches
// plus a count of the rest ("N more, keep typing"). No nested scroll box.

import { vendorIndex, searchVendors, newestFirst } from "./kev.mjs";
import { MAX_VENDORS, MAX_VENDOR_CHARS } from "./saved-lists.mjs";

export const MAX_MATCHES = 30;
export const MOST_COMMON_COUNT = 10;
export const NEWEST_COUNT = 10;
// Same limits as the saved_stacks CHECK (docs/08 § 5), defined once in
// saved-lists.mjs and re-exported here under the picker names.
export const MAX_PICKS = MAX_VENDORS;
export const MAX_PICK_LENGTH = MAX_VENDOR_CHARS;

const byName = (a, b) =>
  a.localeCompare(b, "en", { sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);

// Matches for a typed query. Names starting with the query rank first, then
// other substring matches; each group stays alphabetical (the index is
// already sorted, and the sort below is stable). `picked` marks vendors
// already chosen so the UI can show them as chosen instead of hiding them.
// Returns { matches, more, total, query }.
export function matchVendors(index, query, picks = []) {
  const q = String(query ?? "").trim();
  if (!q) return { matches: [], more: 0, total: 0, query: "" };
  const lower = q.toLowerCase();
  const found = searchVendors(index, q);
  const ranked = [
    ...found.filter((v) => v.name.toLowerCase().startsWith(lower)),
    ...found.filter((v) => !v.name.toLowerCase().startsWith(lower)),
  ];
  const chosen = new Set(picks);
  const matches = ranked.slice(0, MAX_MATCHES).map((v) => ({ ...v, picked: chosen.has(v.name) }));
  return { matches, more: Math.max(0, ranked.length - matches.length), total: ranked.length, query: q };
}

// "Most common" vendors: most KEV entries first, ties alphabetical. Aliases
// are included by default (they are real picker options); pass
// { includeAliases: false } for real vendors only.
export function mostCommonVendors(index, n = MOST_COMMON_COUNT, { includeAliases = true } = {}) {
  return index
    .filter((v) => includeAliases || !v.alias)
    .slice()
    .sort((a, b) => b.count - a.count || byName(a.name, b.name))
    .slice(0, Math.max(0, n));
}

// The newest entries (by dateAdded, then CVE id), for the empty state.
export function newestEntries(entries, n = NEWEST_COUNT) {
  return [...entries].sort(newestFirst).slice(0, Math.max(0, n));
}

// ---------------------------------------------------------------- picks

function cleanName(name) {
  if (typeof name !== "string") return null;
  const t = name.trim();
  return t && t.length <= MAX_PICK_LENGTH ? t : null;
}

// Adds a pick without mutating the input. Duplicates (exact name), empty or
// over-long names and a full list leave the list unchanged. When `index` is
// given, only names that are real picker options are accepted.
export function addPick(picks, name, index = null) {
  const list = Array.isArray(picks) ? picks : [];
  const n = cleanName(name);
  if (!n || list.includes(n) || list.length >= MAX_PICKS) return [...list];
  if (index && !index.some((v) => v.name === n)) return [...list];
  return [...list, n];
}

export function removePick(picks, name) {
  return (Array.isArray(picks) ? picks : []).filter((p) => p !== name);
}

// Stable form for saving: trimmed, valid, deduplicated, sorted, capped, so the
// same set always serialises the same way (no spurious "changed" saves).
export function serialisePicks(picks) {
  const out = new Set();
  for (const p of Array.isArray(picks) ? picks : []) {
    const n = cleanName(p);
    if (n) out.add(n);
  }
  return [...out].sort(byName).slice(0, MAX_PICKS);
}

// Cleans picks loaded from localStorage or Supabase. When `index` is given,
// vendors no longer in the feed are dropped (`dropped` counts them).
export function parsePicks(raw, index = null) {
  const all = serialisePicks(raw);
  if (!index) return { picks: all, dropped: 0 };
  const known = new Set(index.map((v) => v.name));
  const picks = all.filter((p) => known.has(p));
  return { picks, dropped: all.length - picks.length };
}

export function samePicks(a, b) {
  const x = serialisePicks(a), y = serialisePicks(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

export { vendorIndex };
