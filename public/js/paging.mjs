// Render cap (D50). Pure state helpers: show 25 results, "Show 25 more",
// "Showing X of N", reset to 25 when the filter changes, never the whole
// catalog. State is a plain object; every function returns a new one.
//
// Focus: after showMore the state carries `firstNewIndex`, the index in the
// full list of the first newly shown item. The UI moves focus there (or keeps
// it on the button); it is null when nothing new was added.

export const PAGE_SIZE = 25;

// `key` identifies the current filter/pick combination (any string).
export function createPaging(total, key = "", pageSize = PAGE_SIZE) {
  const size = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : PAGE_SIZE;
  const t = Number.isInteger(total) && total > 0 ? total : 0;
  return { total: t, key: String(key), pageSize: size, shown: Math.min(size, t), firstNewIndex: null };
}

export function showMore(state) {
  const shown = Math.min(state.total, state.shown + state.pageSize);
  return { ...state, shown, firstNewIndex: shown > state.shown ? state.shown : null };
}

// Call after every re-filter: a different key resets to the first page; the
// same key keeps what is shown (growing or shrinking with the new total).
export function syncPaging(state, total, key = "") {
  if (!state || state.key !== String(key)) return createPaging(total, key, state?.pageSize);
  const t = Number.isInteger(total) && total > 0 ? total : 0;
  return { ...state, total: t, shown: Math.min(Math.max(state.shown, Math.min(state.pageSize, t)), t), firstNewIndex: null };
}

export function hasMore(state) {
  return state.shown < state.total;
}

export function remaining(state) {
  return state.total - state.shown;
}

export function visibleItems(items, state) {
  return items.slice(0, state.shown);
}

// "Show 25 more"; the last step says how many are left ("Show 10 more").
export function moreLabel(state) {
  return hasMore(state) ? `Show ${Math.min(state.pageSize, remaining(state))} more` : null;
}

export function showingText(state) {
  return state.total === 0 ? "No matching entries" : `Showing ${state.shown} of ${state.total}`;
}
