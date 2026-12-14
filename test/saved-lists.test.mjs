import test from "node:test";
import assert from "node:assert/strict";
import {
  createSavedLists, SavedListError, MESSAGES, LISTS_KEY, OPT_IN_KEY, MAX_VENDORS, MAX_LOCAL_LISTS,
} from "../public/js/saved-lists.mjs";

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}

// Minimal query builder: records calls, resolves to a canned result.
function fakeSupabase({ row = null, error = null, throws = null } = {}) {
  const calls = [];
  const db = { row };
  const run = (op, args) => {
    calls.push({ op, ...args });
    if (throws) return Promise.reject(throws);
    if (error) return Promise.resolve({ data: null, error });
    if (op === "upsert") db.row = { ...args.values, updated_at: "2026-12-13T00:00:00Z" };
    if (op === "delete") db.row = null;
    return Promise.resolve({ data: op === "select" ? db.row : null, error: null });
  };
  return {
    calls,
    db,
    from: (table) => {
      assert.equal(table, "saved_stacks");
      return {
        select: (cols) => ({ eq: (c, v) => ({ maybeSingle: () => run("select", { cols, c, v }) }) }),
        upsert: (values, opts) => run("upsert", { values, opts }),
        delete: () => ({ eq: (c, v) => run("delete", { c, v }) }),
      };
    },
  };
}

const user = { id: "11111111-1111-1111-1111-111111111111" };
const picks = { vendors: ["Microsoft", "Cisco"], answers: { "exposed-rdp": "yes", q_2: "unsure" } };
const rejects = (p, code) => assert.rejects(p, (e) => e instanceof SavedListError && e.code === code && e.message.length > 0);

test("visitor: save, list, update by name, remove", async () => {
  const storage = fakeStorage();
  const s = createSavedLists({ storage });
  const a = await s.save("  Office  ", picks);
  assert.equal(a.name, "Office");
  assert.equal((await s.list()).length, 1);
  await s.save("office", { vendors: ["Apple"] });
  const lists = await s.list();
  assert.equal(lists.length, 1);
  assert.deepEqual(lists[0].vendors, ["Apple"]);
  assert.deepEqual(lists[0].answers, {});
  await s.save("Home", picks);
  assert.equal((await s.list()).length, 2);
  await s.remove(a.id);
  assert.deepEqual((await s.list()).map((l) => l.name), ["Home"]);
  await s.remove("nope");
  assert.equal((await s.list()).length, 1);
});

test("visitor: nothing is sent anywhere and isOptedIn is false", async () => {
  const sb = fakeSupabase();
  const s = createSavedLists({ storage: fakeStorage(), supabase: sb, user: null });
  await s.save("A", picks);
  await s.list();
  assert.equal(s.isOptedIn(), false);
  assert.equal(sb.calls.length, 0);
  assert.throws(() => s.setOptIn(true), (e) => e.code === "notSignedIn");
});

test("signed in but not opted in: local only, Supabase untouched", async () => {
  const sb = fakeSupabase();
  const storage = fakeStorage();
  const s = createSavedLists({ storage, supabase: sb, user });
  assert.equal(s.isOptedIn(), false);
  await s.save("A", picks);
  assert.equal((await s.list()).length, 1);
  assert.equal(sb.calls.length, 0);
  assert.ok(storage.m.has(LISTS_KEY));
});

test("opted in: save upserts only user_id, vendors, answers, filters (no name); list reads it back", async () => {
  const sb = fakeSupabase();
  const storage = fakeStorage();
  const s = createSavedLists({ storage, supabase: sb, user });
  s.setOptIn(true);
  assert.equal(s.isOptedIn(), true);
  await s.save("My secret list name", picks);
  const up = sb.calls.find((c) => c.op === "upsert");
  assert.deepEqual(Object.keys(up.values).sort(), ["answers", "filters", "user_id", "vendors"]);
  assert.equal(up.values.user_id, user.id);
  assert.equal(up.opts.onConflict, "user_id");
  assert.ok(!storage.m.has(LISTS_KEY), "nothing written locally when saving remotely");
  const lists = await s.list();
  assert.equal(lists.length, 1);
  assert.deepEqual(lists[0].vendors, picks.vendors);
  await s.remove("something-else");
  assert.ok(sb.db.row, "remove with another id leaves the account row");
  await s.remove(lists[0].id);
  assert.equal(sb.db.row, null);
  // opt-in flag is per user and local
  assert.equal(createSavedLists({ storage, supabase: sb, user: { id: "other" } }).isOptedIn(), false);
  s.setOptIn(false);
  assert.equal(s.isOptedIn(), false);
});

test("validation failures are refused before anything is sent", async () => {
  const sb = fakeSupabase();
  const s = createSavedLists({ storage: fakeStorage(), supabase: sb, user });
  s.setOptIn(true);
  await rejects(s.save("", picks), "name");
  await rejects(s.save("x".repeat(61), picks), "name");
  await rejects(s.save("a\nb", picks), "name");
  await rejects(s.save(5, picks), "name");
  await rejects(s.save("A", { vendors: "Microsoft" }), "vendors");
  await rejects(s.save("A", { vendors: [""] }), "vendors");
  await rejects(s.save("A", { vendors: [3] }), "vendors");
  await rejects(s.save("A", { vendors: ["a".repeat(121)] }), "vendors");
  await rejects(s.save("A", { vendors: ["bad\u0007name"] }), "vendors");
  await rejects(s.save("A", { vendors: Array.from({ length: MAX_VENDORS + 1 }, (_, i) => `v${i}`) }), "tooMany");
  await rejects(s.save("A", { answers: { q: "maybe" } }), "answers");
  await rejects(s.save("A", { answers: { "Bad Key": "yes" } }), "answers");
  await rejects(s.save("A", { answers: { ["k".repeat(65)]: "yes" } }), "answers");
  await rejects(s.save("A", { answers: { q: "free text answer" } }), "answers");
  await rejects(s.save("A", { answers: ["yes"] }), "answers");
  // 200 long names exceed the 16 KiB vendors cap
  await rejects(s.save("A", { vendors: Array.from({ length: 200 }, (_, i) => `${i}`.padEnd(120, "x")) }), "size");
  assert.equal(sb.calls.length, 0);
  // boundary values pass: 120 characters (counted as characters), 200 short vendors
  await s.save("A", { vendors: ["é".repeat(120)], answers: { [`a${"b".repeat(63)}`]: "no" } });
  await s.save("B", { vendors: Array.from({ length: MAX_VENDORS }, (_, i) => `v${i}`) });
});

test("local list limit", async () => {
  const s = createSavedLists({ storage: fakeStorage() });
  for (let i = 0; i < MAX_LOCAL_LISTS; i++) await s.save(`L${i}`, picks);
  await rejects(s.save("one more", picks), "limit");
});

test("database size-cap and other errors map to clear messages", async () => {
  const cases = [
    [{ code: "23514", message: 'new row for relation "saved_stacks" violates check constraint "saved_stacks_size_check"' }, "size"],
    [{ code: "23514", message: 'violates check constraint "saved_stacks_content_check"' }, "content"],
    [{ code: "42501", message: "permission denied" }, "denied"],
    [{ message: "JWT expired", code: "PGRST301" }, "expired"],
    [{ code: "XX000", message: "internal secret detail" }, "generic"],
  ];
  for (const [error, code] of cases) {
    const s = createSavedLists({ storage: fakeStorage(), supabase: fakeSupabase({ error }), user });
    s.setOptIn(true);
    await rejects(s.save("A", picks), code);
    await assert.rejects(s.save("A", picks), (e) => !/internal secret|saved_stacks/.test(e.message));
  }
  const s = createSavedLists({ storage: fakeStorage(), supabase: fakeSupabase({ throws: new TypeError("Failed to fetch") }), user });
  s.setOptIn(true);
  await rejects(s.save("A", picks), "network");
  await rejects(s.list(), "network");
  // the size message tells the user what to do (Snake F4)
  assert.match(MESSAGES.size, /Remove some vendors, then save again/);
  assert.match(MESSAGES.tooMany, /up to 200 vendors/);
});

test("deleteMyData removes the row, local lists and opt-in flag; no account deletion", async () => {
  const sb = fakeSupabase({ row: { vendors: [], answers: {}, updated_at: "2026-12-13T00:00:00Z" } });
  const storage = fakeStorage();
  const s = createSavedLists({ storage, supabase: sb, user });
  await s.save("Local", picks);
  s.setOptIn(true);
  const res = await s.deleteMyData();
  assert.deepEqual(res, { remote: true });
  assert.equal(sb.db.row, null);
  const del = sb.calls.find((c) => c.op === "delete");
  assert.deepEqual([del.c, del.v], ["user_id", user.id]);
  assert.equal(sb.calls.filter((c) => c.op !== "delete").length, 0);
  assert.equal(storage.m.size, 0);
  assert.equal(s.isOptedIn(), false);
});

test("deleteMyData: opted out still deletes the row; visitor deletes local only; remote failure still clears local", async () => {
  const sb = fakeSupabase({ row: { vendors: [], answers: {} } });
  const s = createSavedLists({ storage: fakeStorage({ [LISTS_KEY]: "[]" }), supabase: sb, user });
  await s.deleteMyData();
  assert.equal(sb.calls.filter((c) => c.op === "delete").length, 1);

  const sb2 = fakeSupabase();
  const v = createSavedLists({ storage: fakeStorage(), supabase: sb2, user: null });
  await v.save("A", picks);
  assert.deepEqual(await v.deleteMyData(), { remote: false });
  assert.equal(sb2.calls.length, 0);
  assert.deepEqual(await v.list(), []);

  const storage = fakeStorage();
  const f = createSavedLists({ storage, supabase: fakeSupabase({ error: { code: "XX000", message: "x" } }), user });
  await f.save("A", picks);
  await rejects(f.deleteMyData(), "deleteRemote");
  assert.equal(storage.m.has(LISTS_KEY), false);
});

test("corrupt or hostile localStorage is tolerated", async () => {
  for (const raw of ["{not json", "null", '"str"', "42", '{"a":1}', "[1,null,{}]"]) {
    const s = createSavedLists({ storage: fakeStorage({ [LISTS_KEY]: raw }) });
    assert.deepEqual(await s.list(), [], raw);
    await s.save("Fresh", picks); // and saving over it works
    assert.equal((await s.list()).length, 1);
  }
  const good = { id: "g1", name: "Good", vendors: ["A"], answers: {}, updatedAt: 1 };
  const bad = { id: "b1", name: "Bad", vendors: ["x\u0001"], answers: {}, updatedAt: 1 };
  const evil = { id: "b2", name: "Evil", vendors: [], answers: { q: "<script>" } };
  const s = createSavedLists({ storage: fakeStorage({ [LISTS_KEY]: JSON.stringify([bad, good, evil]) }) });
  assert.deepEqual((await s.list()).map((l) => l.id), ["g1"]);
  // storage that throws (private mode / blocked)
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("full"); }, removeItem() { throw new Error("blocked"); } };
  const b = createSavedLists({ storage: broken });
  assert.deepEqual(await b.list(), []);
  await rejects(b.save("A", picks), "storage");
  await b.deleteMyData();
  // a remote row that breaks our own rules is ignored
  const sb = fakeSupabase({ row: { vendors: ["ok", 7], answers: {}, updated_at: "x" } });
  const r = createSavedLists({ storage: fakeStorage({ [`${OPT_IN_KEY}:${user.id}`]: "1" }), supabase: sb, user });
  assert.deepEqual(await r.list(), []);
});

test("creating the object does no I/O (never delays the feed)", () => {
  const sb = fakeSupabase();
  const st = fakeStorage();
  createSavedLists({ storage: st, supabase: sb, user });
  assert.equal(sb.calls.length, 0);
});

// ---- saved filters (migration 20261214000100) ----
import fs from "node:fs";
import {
  validateFilters, isMissingFiltersColumn, ALLOWED_SORTS, ALLOWED_ADDED_DAYS, DEFAULT_FILTERS,
} from "../public/js/saved-lists.mjs";

test("filter values match the Radar's own controls", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const opts = (id) => [...html.match(new RegExp(`<select id="${id}"[\\s\\S]*?</select>`))[0].matchAll(/value="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual([...ALLOWED_SORTS], opts("sort"));
  assert.deepEqual([...ALLOWED_ADDED_DAYS], opts("added").map(Number));
});

test("validateFilters: defaults, partial objects and rejections", () => {
  assert.deepEqual(validateFilters(undefined), DEFAULT_FILTERS);
  assert.deepEqual(validateFilters(null), DEFAULT_FILTERS);
  assert.deepEqual(validateFilters({ sort: "dueDate" }), { sort: "dueDate", addedDays: 0, ransomwareOnly: false });
  assert.deepEqual(validateFilters({ sort: "newest", addedDays: 90, ransomwareOnly: true }), { sort: "newest", addedDays: 90, ransomwareOnly: true });
  for (const bad of [
    "x", [], 5, { sort: "oldest" }, { sort: 1 }, { sort: null }, { addedDays: 7 }, { addedDays: "30" }, { addedDays: -1 },
    { ransomwareOnly: "true" }, { ransomwareOnly: 1 }, { vendor: "Acme" }, { sort: "newest", note: "free text" },
  ]) {
    assert.throws(() => validateFilters(bad), (e) => e instanceof SavedListError && e.code === "filters", JSON.stringify(bad));
  }
});

test("local lists keep filters; old lists without filters (or with bad ones) load with defaults", async () => {
  const storage = fakeStorage();
  const s = createSavedLists({ storage });
  await rejects(s.save("A", { ...picks, filters: { sort: "bogus" } }), "filters");
  await s.save("A", { ...picks, filters: { sort: "dueDate", addedDays: 30, ransomwareOnly: true } });
  assert.deepEqual((await s.list())[0].filters, { sort: "dueDate", addedDays: 30, ransomwareOnly: true });
  await s.save("B", picks);
  assert.deepEqual((await s.list())[1].filters, DEFAULT_FILTERS);
  storage.setItem(LISTS_KEY, JSON.stringify([
    { id: "old", name: "Old", vendors: ["Cisco"], answers: {}, updatedAt: 1 },
    { id: "bad", name: "Bad", vendors: ["Cisco"], answers: {}, filters: { sort: "x" }, updatedAt: 1 },
  ]));
  const lists = await s.list();
  assert.equal(lists.length, 2);
  for (const l of lists) assert.deepEqual(l.filters, DEFAULT_FILTERS);
});

test("account list: filters are sent, read back and validated", async () => {
  const sb = fakeSupabase();
  const s = createSavedLists({ storage: fakeStorage(), supabase: sb, user });
  s.setOptIn(true);
  const f = { sort: "dueDate", addedDays: 90, ransomwareOnly: true };
  const saved = await s.save("A", { ...picks, filters: f });
  assert.equal(saved.filtersSaved, true);
  assert.deepEqual(sb.calls.find((c) => c.op === "upsert").values.filters, f);
  assert.deepEqual((await s.list())[0].filters, f);
  assert.match(sb.calls.find((c) => c.op === "select").cols, /filters/);
  // a row with tampered filters still loads, with defaults
  sb.db.row = { vendors: ["Cisco"], answers: {}, filters: { sort: "<script>" }, updated_at: "2026-12-13T00:00:00Z" };
  assert.deepEqual((await s.list())[0].filters, DEFAULT_FILTERS);
  await rejects(s.save("A", { ...picks, filters: { ransomwareOnly: "yes" } }), "filters");
});

// Fake database whose table has no `filters` column (migration not applied).
function fakeOldDb() {
  const calls = [];
  const db = { row: null };
  const missing = { code: "PGRST204", message: "Could not find the 'filters' column of 'saved_stacks' in the schema cache" };
  return {
    calls, db,
    from: () => ({
      select: (cols) => ({ eq: () => ({ maybeSingle: () => {
        calls.push({ op: "select", cols });
        if (/filters/.test(cols)) return Promise.resolve({ data: null, error: { code: "42703", message: "column saved_stacks.filters does not exist" } });
        return Promise.resolve({ data: db.row, error: null });
      } }) }),
      upsert: (values) => {
        calls.push({ op: "upsert", values });
        if ("filters" in values) return Promise.resolve({ data: null, error: missing });
        db.row = { ...values, updated_at: "2026-12-13T00:00:00Z" };
        return Promise.resolve({ data: null, error: null });
      },
    }),
  };
}

test("migration not applied yet: save and list still work, without filters", async () => {
  const sb = fakeOldDb();
  const s = createSavedLists({ storage: fakeStorage(), supabase: sb, user });
  s.setOptIn(true);
  const r = await s.save("A", { ...picks, filters: { sort: "dueDate" } });
  assert.equal(r.filtersSaved, false);
  assert.deepEqual(sb.calls.filter((c) => c.op === "upsert").map((c) => "filters" in c.values), [true, false]);
  assert.deepEqual(sb.db.row.vendors, picks.vendors);
  const lists = await s.list();
  assert.deepEqual(lists[0].vendors, picks.vendors);
  assert.deepEqual(lists[0].filters, DEFAULT_FILTERS);
  // remembered for the session: no more failing round trips
  sb.calls.length = 0;
  await s.save("A", { ...picks, filters: { sort: "dueDate" } });
  assert.equal(sb.calls.length, 1);
  assert.equal("filters" in sb.calls[0].values, false);
});

test("missing-column detection is narrow; filters CHECK errors map to a clear message", async () => {
  assert.equal(isMissingFiltersColumn({ code: "42703", message: "column saved_stacks.filters does not exist" }), true);
  assert.equal(isMissingFiltersColumn({ code: "PGRST204", message: "Could not find the 'filters' column" }), true);
  assert.equal(isMissingFiltersColumn({ code: "42703", message: "column saved_stacks.vendorz does not exist" }), false);
  assert.equal(isMissingFiltersColumn({ code: "23514", message: "saved_stacks_filters_check" }), false);
  assert.equal(isMissingFiltersColumn({ code: "42501", message: "permission denied for filters" }), false);
  const error = { code: "23514", message: 'violates check constraint "saved_stacks_filters_check"' };
  const s = createSavedLists({ storage: fakeStorage(), supabase: fakeSupabase({ error }), user });
  s.setOptIn(true);
  await rejects(s.save("A", picks), "filters");
});
