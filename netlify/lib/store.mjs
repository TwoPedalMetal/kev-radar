// Netlify Blobs access for the Agents page: one site-wide store, strong reads,
// create-only and compare-and-swap writes (docs/02 § 4). `getStore` is
// injected so tests use an in-memory fake with the same API.

export const STORE_NAME = "agents-console";

async function defaultGetStore(name) {
  const { getStore } = await import("@netlify/blobs");
  return getStore({ name, consistency: "strong" });
}

export async function openStore({ getStore } = {}) {
  const raw = getStore ? await getStore(STORE_NAME) : await defaultGetStore(STORE_NAME);
  return {
    // { data, etag } or null. Always a strong read.
    async read(key) {
      const r = await raw.getWithMetadata(key, { type: "json", consistency: "strong" });
      return r ? { data: r.data, etag: r.etag } : null;
    },
    // true when created, false when the key already existed.
    async create(key, value) {
      const r = await raw.setJSON(key, value, { onlyIfNew: true });
      return r?.modified !== false;
    },
    // true when written, false when the ETag no longer matched.
    async swap(key, value, etag) {
      const r = await raw.setJSON(key, value, { onlyIfMatch: etag });
      return r?.modified !== false;
    },
    async remove(key) {
      await raw.delete(key);
    },
  };
}

export class Contention extends Error {}

// Adds `by` (may be negative) to a counter if the result stays <= cap.
// Returns { ok: true, value } or { ok: false, value } when over the cap.
// Throws Contention if it can't win the compare-and-swap after a few tries.
export async function bumpCounter(store, key, cap, by = 1) {
  for (let i = 0; i < 6; i++) {
    const cur = await store.read(key);
    const value = Number.isInteger(cur?.data?.value) ? cur.data.value : 0;
    const next = Math.max(0, value + by);
    if (by > 0 && next > cap) return { ok: false, value };
    const body = { value: next, updatedAt: new Date().toISOString() };
    const won = cur ? await store.swap(key, body, cur.etag) : await store.create(key, body);
    if (won) return { ok: true, value: next };
  }
  throw new Contention("counter busy");
}

export async function readCounter(store, key) {
  const cur = await store.read(key);
  return Number.isInteger(cur?.data?.value) ? cur.data.value : 0;
}

const day = (now) => now.toISOString().slice(0, 10);
const month = (now) => now.toISOString().slice(0, 7);

export const keys = {
  job: (id) => `jobs/${id}`,
  proposal: (id) => `proposals/${id}`,
  chatDay: (now = new Date()) => `counters/chat/${day(now)}`,
  jobsDay: (now = new Date()) => `counters/jobs/${day(now)}`,
  teamJobsDay: (now = new Date()) => `counters/team-jobs/${day(now)}`,
  jobMinutes: (now = new Date()) => `counters/job-minutes/${month(now)}`,
  approvals: () => "counters/approvals/total",
};
