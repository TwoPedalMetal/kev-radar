// Saved vendor lists (docs/08 § 5, D55, P16, P17).
//
// Visitors: lists live in localStorage only. Signed-in users who opted in:
// one row in public.saved_stacks (RLS: own row only), written with the
// publishable key through the injected supabase client. Nothing is sent to
// Supabase unless the user is signed in AND opted in (D55).
//
// Saving never blocks the Radar (D55): creating the object does no I/O, and
// every method is async and called on user action, never on the load path.
// The KEV feed is never stored here (D54): only vendor names and answer codes.
//
// Content rules mirror the database CHECKs in
// supabase/migrations/20261213000300_saved_stacks.sql (P17); the database
// stays the real control, this just refuses early with a readable message.

export const MAX_VENDORS = 200;
export const MAX_VENDOR_CHARS = 120;
export const MAX_KEY_CHARS = 64;
export const ANSWER_CODES = Object.freeze(["yes", "no", "unsure"]);
export const MAX_VENDORS_BYTES = 16384; // exclusive, as in the CHECK
export const MAX_ANSWERS_BYTES = 65536; // exclusive
// Radar filters saved with a list (migration 20261214000100). Fixed keys and
// values only; the UI and the tests read these so they cannot drift apart.
export const ALLOWED_SORTS = Object.freeze(["newest", "dueDate"]); // #sort option values
export const ALLOWED_ADDED_DAYS = Object.freeze([0, 30, 90]); // #added values as numbers; 0 = any time
export const DEFAULT_FILTERS = Object.freeze({ sort: "newest", addedDays: 0, ransomwareOnly: false });
export const MAX_FILTERS_BYTES = 256; // exclusive, as in the CHECK
export const MAX_LOCAL_LISTS = 20;
export const MAX_NAME_CHARS = 60;
export const LISTS_KEY = "kevradar.savedLists.v1";
export const OPT_IN_KEY = "kevradar.saveOptIn.v1";
export const REMOTE_ID = "account";

const CONTROL = /[\u0000-\u001f]/;
const KEY_RE = /^[a-z0-9_-]{1,64}$/;
const chars = (s) => Array.from(s).length; // Postgres counts characters, not UTF-16 units
const bytes = (v) => new TextEncoder().encode(JSON.stringify(v)).length;
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export const MESSAGES = Object.freeze({
  size: "This list is too big to save. Remove some vendors, then save again.",
  tooMany: `You can save up to ${MAX_VENDORS} vendors. Remove some, then save again.`,
  name: `Give the list a name of 1 to ${MAX_NAME_CHARS} characters, with no line breaks.`,
  vendors: `Each vendor name must be 1 to ${MAX_VENDOR_CHARS} characters with no line breaks.`,
  answers: "Checklist answers must be Yes, No or Not sure.",
  filters: "Those filters can't be saved. Pick a sort order, an Added window and the ransomware switch from the Radar's own controls.",
  content: "Some vendor names or checklist answers aren't allowed. Check that names are plain text and answers are Yes, No or Not sure, then save again.",
  limit: `You can keep up to ${MAX_LOCAL_LISTS} lists in this browser. Remove one, then save again.`,
  notSignedIn: "Sign in to save to your account.",
  notOptedIn: "Turn on saving to your account first.",
  expired: "Your sign-in has expired. Sign in again, then save again.",
  denied: "Your account isn't allowed to do that. Sign in again and retry.",
  network: "Couldn't reach the saving service. Nothing was saved; check your connection and try again.",
  storage: "This browser wouldn't store the list (storage may be full or blocked). Nothing was saved.",
  generic: "Something went wrong and the change wasn't saved. Try again in a moment.",
  deleteRemote: "Your copy in this browser was deleted, but the account copy could not be. Try again in a moment.",
});

export class SavedListError extends Error {
  constructor(code, message) {
    super(message ?? MESSAGES[code] ?? MESSAGES.generic);
    this.name = "SavedListError";
    this.code = code;
  }
}

// ---- validation (throws SavedListError) ----

export function validateName(name) {
  if (typeof name !== "string") throw new SavedListError("name");
  const n = name.trim();
  if (n.length === 0 || chars(n) > MAX_NAME_CHARS || CONTROL.test(n)) throw new SavedListError("name");
  return n;
}

export function validatePicks(picks) {
  const vendors = picks?.vendors ?? [];
  const answers = picks?.answers ?? {};
  if (!Array.isArray(vendors)) throw new SavedListError("vendors");
  if (vendors.length > MAX_VENDORS) throw new SavedListError("tooMany");
  for (const v of vendors) {
    if (typeof v !== "string" || chars(v) < 1 || chars(v) > MAX_VENDOR_CHARS || CONTROL.test(v)) {
      throw new SavedListError("vendors");
    }
  }
  if (!isPlainObject(answers)) throw new SavedListError("answers");
  for (const [k, v] of Object.entries(answers)) {
    if (!KEY_RE.test(k) || !ANSWER_CODES.includes(v)) throw new SavedListError("answers");
  }
  if (bytes(vendors) >= MAX_VENDORS_BYTES || bytes(answers) >= MAX_ANSWERS_BYTES) {
    throw new SavedListError("size");
  }
  return { vendors: [...vendors], answers: { ...answers } };
}

// Filters: undefined or null means the defaults (older lists have none). A
// given object must have only the known keys, each from its fixed set; the
// result always has all three keys. Rejects rather than repairs.
export function validateFilters(filters) {
  if (filters === undefined || filters === null) return { ...DEFAULT_FILTERS };
  if (!isPlainObject(filters)) throw new SavedListError("filters");
  for (const k of Object.keys(filters)) {
    if (!Object.hasOwn(DEFAULT_FILTERS, k)) throw new SavedListError("filters");
  }
  const sort = filters.sort === undefined ? DEFAULT_FILTERS.sort : filters.sort;
  const addedDays = filters.addedDays === undefined ? DEFAULT_FILTERS.addedDays : filters.addedDays;
  const ransomwareOnly = filters.ransomwareOnly === undefined ? DEFAULT_FILTERS.ransomwareOnly : filters.ransomwareOnly;
  if (!ALLOWED_SORTS.includes(sort)) throw new SavedListError("filters");
  if (!ALLOWED_ADDED_DAYS.includes(addedDays)) throw new SavedListError("filters");
  if (typeof ransomwareOnly !== "boolean") throw new SavedListError("filters");
  const out = { sort, addedDays, ransomwareOnly };
  if (bytes(out) >= MAX_FILTERS_BYTES) throw new SavedListError("filters");
  return out;
}

// True when the database has no `filters` column yet (migration not applied):
// Postgres 42703 (undefined column) on select, PostgREST PGRST204 (column not
// in the schema cache) on write.
export function isMissingFiltersColumn(err) {
  const code = String(err?.code ?? "");
  const text = `${err?.message ?? ""} ${err?.details ?? ""} ${err?.hint ?? ""}`;
  return (code === "42703" || code === "PGRST204") && /filters/i.test(text);
}

// Map a Supabase/PostgREST error to a user-facing SavedListError. Raw server
// text is never shown (it can name tables and constraints).
export function mapError(err) {
  if (err instanceof SavedListError) return err;
  const code = String(err?.code ?? "");
  const text = `${err?.message ?? ""} ${err?.details ?? ""}`;
  if (code === "23514" || /saved_stacks_(size|filters)_check/.test(text)) {
    // 23514 = check_violation. Size cap vs content rule.
    if (/saved_stacks_filters_check/.test(text)) return new SavedListError("filters");
    if (/saved_stacks_content_check/.test(text)) return new SavedListError("content");
    if (/saved_stacks_shape_check/.test(text)) return new SavedListError("generic");
    return new SavedListError("size");
  }
  if (/jwt|token.*expired|expired/i.test(text) || code === "PGRST301" || err?.status === 401) {
    return new SavedListError("expired");
  }
  if (code === "42501" || err?.status === 403) return new SavedListError("denied");
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(text) || err?.name === "TypeError") {
    return new SavedListError("network");
  }
  return new SavedListError("generic");
}

// ---- factory ----

export function createSavedLists({ storage, supabase = null, user = null } = {}) {
  const userId = typeof user?.id === "string" ? user.id : null;
  const optKey = userId ? `${OPT_IN_KEY}:${userId}` : OPT_IN_KEY;

  const readRaw = (key) => {
    try { return storage?.getItem(key) ?? null; } catch { return null; }
  };
  const writeRaw = (key, value) => {
    try { storage.setItem(key, value); } catch { throw new SavedListError("storage"); }
  };
  const removeRaw = (key) => {
    try { storage?.removeItem(key); } catch { /* nothing more to do */ }
  };

  const isOptedIn = () => Boolean(userId) && readRaw(optKey) === "1";
  // Fail-safe if the database migration isn't applied yet: the first
  // "no filters column" error flips this, and this session then reads and
  // writes without filters (the vendors and answers still save). save()
  // reports it as filtersSaved: false so the UI can say so.
  let filtersSupported = true;

  const remote = () => Boolean(userId && supabase && isOptedIn());

  function setOptIn(on) {
    if (on && !userId) throw new SavedListError("notSignedIn");
    if (on && !supabase) throw new SavedListError("notSignedIn");
    if (on) writeRaw(optKey, "1");
    else removeRaw(optKey);
  }

  // Local lists: tolerate any corruption by dropping what doesn't validate.
  function readLocal() {
    const raw = readRaw(LISTS_KEY);
    if (!raw) return [];
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return []; }
    if (!Array.isArray(parsed)) return [];
    const out = [];
    for (const item of parsed) {
      try {
        if (!isPlainObject(item) || typeof item.id !== "string" || item.id.length === 0 || item.id.length > 64) continue;
        const name = validateName(item.name);
        const picks = validatePicks(item);
        let filters = { ...DEFAULT_FILTERS };
        try { filters = validateFilters(item.filters); } catch { /* bad or missing filters: defaults, keep the list */ }
        out.push({ id: item.id, name, ...picks, filters, updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0 });
      } catch { /* drop the bad entry */ }
    }
    return out.slice(0, MAX_LOCAL_LISTS);
  }
  const writeLocal = (lists) => writeRaw(LISTS_KEY, JSON.stringify(lists));

  const newId = () =>
    globalThis.crypto?.randomUUID?.() ?? `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

  async function list() {
    if (!remote()) return readLocal();
    const read = (cols) => supabase.from("saved_stacks").select(cols).eq("user_id", userId).maybeSingle();
    let res;
    try {
      res = await read(filtersSupported ? "vendors, answers, filters, updated_at" : "vendors, answers, updated_at");
      if (res?.error && filtersSupported && isMissingFiltersColumn(res.error)) {
        filtersSupported = false;
        res = await read("vendors, answers, updated_at");
      }
    } catch (e) { throw mapError(e); }
    if (res?.error) throw mapError(res.error);
    if (!res?.data) return [];
    try {
      const picks = validatePicks(res.data);
      let filters = { ...DEFAULT_FILTERS };
      try { filters = validateFilters(res.data.filters); } catch { /* defaults */ }
      return [{ id: REMOTE_ID, name: "Saved to my account", ...picks, filters, updatedAt: Date.parse(res.data.updated_at) || 0 }];
    } catch { return []; } // a row that fails our own rules is ignored, not shown
  }

  // The list name is local-only: the table has no name column (no free text
  // is stored remotely, docs/08 § 5), so a signed-in, opted-in save writes the
  // one account row and the name is not sent.
  async function save(name, picks) {
    const cleanName = validateName(name);
    const clean = validatePicks(picks);
    const filters = validateFilters(picks?.filters);
    if (remote()) {
      const write = (withFilters) => supabase.from("saved_stacks").upsert(
        { user_id: userId, vendors: clean.vendors, answers: clean.answers, ...(withFilters ? { filters } : {}) },
        { onConflict: "user_id" },
      );
      let res;
      let filtersSaved = filtersSupported;
      try {
        res = await write(filtersSupported);
        if (res?.error && filtersSupported && isMissingFiltersColumn(res.error)) {
          filtersSupported = false;
          filtersSaved = false;
          res = await write(false);
        }
      } catch (e) { throw mapError(e); }
      if (res?.error) throw mapError(res.error);
      return { id: REMOTE_ID, name: "Saved to my account", ...clean, filters, filtersSaved };
    }
    const lists = readLocal();
    const i = lists.findIndex((l) => l.name.toLowerCase() === cleanName.toLowerCase());
    const entry = { id: i >= 0 ? lists[i].id : newId(), name: cleanName, ...clean, filters, updatedAt: Date.now() };
    if (i >= 0) lists[i] = entry;
    else {
      if (lists.length >= MAX_LOCAL_LISTS) throw new SavedListError("limit");
      lists.push(entry);
    }
    writeLocal(lists);
    return entry;
  }

  async function remove(id) {
    if (remote()) {
      if (id !== REMOTE_ID) return; // only the account copy exists in account mode
      let res;
      try { res = await supabase.from("saved_stacks").delete().eq("user_id", userId); } catch (e) { throw mapError(e); }
      if (res?.error) throw mapError(res.error);
      return;
    }
    const lists = readLocal();
    const next = lists.filter((l) => l.id !== id);
    if (next.length !== lists.length) writeLocal(next);
  }

  // "Delete my saved data" (P16): the user's own row (RLS limits the delete
  // to it, and we also filter by id) plus every local copy and the opt-in
  // flag. The account itself is not deleted. Local data goes first, so it is
  // gone even if the network call fails. Runs even if the user opted out
  // earlier, since a row may still exist.
  async function deleteMyData() {
    removeRaw(LISTS_KEY);
    removeRaw(optKey);
    if (!userId || !supabase) return { remote: false };
    let res;
    try { res = await supabase.from("saved_stacks").delete().eq("user_id", userId); } catch { throw new SavedListError("deleteRemote"); }
    if (res?.error) throw new SavedListError("deleteRemote");
    return { remote: true };
  }

  return { list, save, remove, deleteMyData, isOptedIn, setOptIn };
}
