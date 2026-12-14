// Plain-words descriptions of the filters saved with a list (ux-spec 6.3).
// No DOM access, so node --test can check the exact wording.
import { DEFAULT_FILTERS, validateFilters } from "./saved-lists.mjs";

// Anything missing or not in the allow-lists becomes the defaults, silently.
export function safeFilters(filters) {
  try { return validateFilters(filters); } catch { return { ...DEFAULT_FILTERS }; }
}

function parts(filters) {
  const f = safeFilters(filters);
  const out = [];
  if (f.ransomwareOnly) out.push("ransomware use confirmed only");
  if (f.addedDays === 30) out.push("added in the last 30 days");
  if (f.addedDays === 90) out.push("added in the last 90 days");
  const sort = f.sort === "dueDate" ? "sorted by CISA federal due date, latest first" : "sorted by newest added";
  return { list: out, sort };
}

// "Saved with: no filters, sorted by newest added."
export function savedWithSummary(filters) {
  const { list, sort } = parts(filters);
  return `Saved with: ${list.length ? list.join(", ") : "no filters"}, ${sort}.`;
}

// "Ransomware use confirmed only, added in the last 30 days, sorted by newest added."
export function restoreSummary(filters) {
  const { list, sort } = parts(filters);
  const s = [...list, sort].join(", ");
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
}

export function restoreStatus(vendorCount, filters) {
  return `Saved list loaded: ${vendorCount} ${vendorCount === 1 ? "vendor" : "vendors"}. ${restoreSummary(filters)}`;
}

export const FILTERS_NOT_SAVED_NOTE =
  "Your filter choices weren't saved to your account yet. Your vendors and answers were.";
