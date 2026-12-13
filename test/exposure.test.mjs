// Unit tests for Tier 1/Tier 2 exposure loading (public/js/exposure.mjs).
// fetch is a fake; nothing touches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as kev from "../public/js/kev.mjs";
import * as ex from "../public/js/exposure.mjs";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const tier2File = load("./fixtures/exposure-example.json"); // vendor "Fortinet"
const sample = load("../knowledge/kev-data-integrator/examples/fixtures/kev-sample.json");
const extra = load("./fixtures/kev-extra.json");
const { entries } = kev.parseCatalog({ ...sample, vulnerabilities: [...sample.vulnerabilities, ...extra.vulnerabilities] });

// Fake fetch: routes maps URL -> { status, type, body, headers } or a function.
function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const r = routes[url];
    if (!r) return mkRes({ status: 404, type: "text/html", body: "nf" });
    if (typeof r === "function") return r(init);
    return mkRes(r);
  };
  fn.calls = calls;
  return fn;
}
function mkRes({ status = 200, type = "application/json; charset=utf-8", body = "{}", headers = {}, textFn }) {
  const h = { "content-type": type, ...headers };
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: (k) => h[k.toLowerCase()] ?? null },
    text: textFn ?? (async () => (typeof body === "string" ? body : JSON.stringify(body))),
  };
}
const T = (slug) => `/data/exposure/tier2/${slug}.json`;

test("vendorSlug rule", () => {
  assert.equal(ex.vendorSlug("Palo Alto Networks"), "palo-alto-networks");
  assert.equal(ex.vendorSlug("F5"), "f5");
  assert.equal(ex.vendorSlug("Adobe/Acrobat"), "adobe-acrobat");
  assert.equal(ex.vendorSlug("D-Link"), "d-link");
  assert.equal(ex.vendorSlug("  --Zoho Corp.!! "), "zoho-corp");
  assert.equal(ex.vendorSlug("Société Générale"), "societe-generale");
  assert.equal(ex.vendorSlug("!!!"), "");
  assert.equal(ex.vendorSlug(null), "");
  const long = ex.vendorSlug("a".repeat(59) + " b" + "c".repeat(20));
  assert.ok(long.length <= 60 && !long.endsWith("-"));
});

test("slugs are safe path pieces", () => {
  assert.equal(ex.tier2Url("fortinet"), "/data/exposure/tier2/fortinet.json");
  for (const bad of ["../x", "a/b", "A", "", "-a", "a b"]) assert.throws(() => ex.tier2Url(bad));
  // Whatever a feed vendor looks like, its slug never contains "/" or "..".
  for (const v of ["../../etc/passwd", "a/b\\c", "%2e%2e", "x\u0000y"]) {
    const s = ex.vendorSlug(v);
    assert.ok(s === "" || /^[a-z0-9-]+$/.test(s));
  }
});

test("Tier 1 questions come from the feed", () => {
  const qs = ex.tier1Questions(entries, ["Google Chrome"]);
  assert.ok(qs.length >= 1 && qs.every((q) => q.tier === 1));
  assert.equal(qs[0].text, kev.ALIASES["Google Chrome"].question);
});

test("vendorsForPicks maps aliases to their vendor and dedupes", () => {
  assert.deepEqual(ex.vendorsForPicks(["Google Chrome", "Google", "Fortinet", 5, null]), ["Google", "Fortinet"]);
  assert.deepEqual(ex.vendorsForPicks(undefined), []);
});

test("loadTier2 returns validated questions", async () => {
  const f = fakeFetch({ [T("fortinet")]: { body: tier2File } });
  const r = await ex.loadTier2("Fortinet", { fetchImpl: f });
  assert.equal(r.status, "ok");
  assert.equal(r.questions.length, 1);
  assert.equal(r.questions[0].id, "fortinet-fortios-sslvpn");
  assert.ok(r.errors.length > 0); // the fixture's bad questions were dropped
  assert.equal(f.calls[0].init.credentials, "omit");
  assert.equal(f.calls[0].init.redirect, "error");
});

test("a 404 means no Tier 2 file, not an error", async () => {
  const f = fakeFetch({});
  assert.deepEqual(await ex.loadTier2("Nobody", { fetchImpl: f }), { status: "none", vendor: "Nobody", slug: "nobody" });
});

test("a vendor with no slug is never requested", async () => {
  const f = fakeFetch({});
  assert.equal((await ex.loadTier2("!!!", { fetchImpl: f })).status, "none");
  assert.equal(f.calls.length, 0);
});

test("a vendor missing from the manifest is not requested", async () => {
  const f = fakeFetch({ [T("fortinet")]: { body: tier2File } });
  const r = await ex.loadTier2("Fortinet", { fetchImpl: f, manifest: new Set(["google"]) });
  assert.equal(r.status, "none");
  assert.equal(f.calls.length, 0);
});

test("rejects wrong content type (SPA fallback HTML), size, bad JSON, HTTP errors", async () => {
  const kind = async (route, opts = {}) => {
    try { await ex.loadTier2("Fortinet", { fetchImpl: fakeFetch({ [T("fortinet")]: route }), ...opts }); }
    catch (e) { return e.kind; }
    return "no error";
  };
  assert.equal(await kind({ type: "text/html", body: "<html>" }), "content-type");
  assert.equal(await kind({ type: "text/plain", body: "{}" }), "content-type");
  assert.equal(await kind({ headers: { "content-length": String(ex.MAX_TIER2_BYTES + 1) } }), "too-large");
  assert.equal(await kind({ body: " ".repeat(ex.MAX_TIER2_BYTES + 1) }), "too-large");
  assert.equal(await kind({ body: "{nope" }), "invalid");
  assert.equal(await kind({ status: 500 }), "http");
  assert.equal(await kind({ body: { not: "exposure" } }), "invalid");
});

test("a file whose vendor does not match its file name is rejected", async () => {
  const f = fakeFetch({ [T("google")]: { body: tier2File } }); // says Fortinet
  await assert.rejects(ex.loadTier2("Google", { fetchImpl: f }), { kind: "invalid" });
});

test("network failure and timeout are reported with a kind", async () => {
  await assert.rejects(ex.loadTier2("Fortinet", { fetchImpl: async () => { throw new TypeError("x"); } }), { kind: "network" });
  const hang = (_u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
  await assert.rejects(ex.loadTier2("Fortinet", { fetchImpl: hang, timeoutMs: 10 }), { kind: "timeout" });
  const ctrl = new AbortController();
  const p = ex.loadTier2("Fortinet", { fetchImpl: hang, timeoutMs: 5000, signal: ctrl.signal });
  ctrl.abort(new Error("user"));
  await assert.rejects(p, { kind: "network" });
});

test("manifest: valid slugs only; missing or bad manifest means null", async () => {
  const ok = fakeFetch({ [ex.MANIFEST_URL]: { body: { slugs: ["fortinet", "../x", 5, "google"] } } });
  assert.deepEqual([...(await ex.loadTier2Manifest({ fetchImpl: ok }))].sort(), ["fortinet", "google"]);
  assert.equal(await ex.loadTier2Manifest({ fetchImpl: fakeFetch({}) }), null);
  assert.equal(await ex.loadTier2Manifest({ fetchImpl: fakeFetch({ [ex.MANIFEST_URL]: { body: { x: 1 } } }) }), null);
  assert.equal(await ex.loadTier2Manifest({ fetchImpl: fakeFetch({ [ex.MANIFEST_URL]: { type: "text/html" } }) }), null);
  assert.equal(await ex.loadTier2Manifest({ fetchImpl: async () => { throw new Error("x"); } }), null);
});

test("loadTier2ForPicks uses the manifest and requests only listed vendors", async () => {
  const f = fakeFetch({
    [ex.MANIFEST_URL]: { body: { slugs: ["fortinet"] } },
    [T("fortinet")]: { body: tier2File },
  });
  const r = await ex.loadTier2ForPicks(["Fortinet", "Google Chrome", "Google"], { fetchImpl: f });
  assert.deepEqual(r.loaded, ["Fortinet"]);
  assert.deepEqual(r.none, ["Google"]);
  assert.equal(r.questions.length, 1);
  assert.deepEqual(f.calls.map((c) => c.url), [ex.MANIFEST_URL, T("fortinet")]);
});

test("without a manifest it falls back to direct requests and tolerates 404", async () => {
  const f = fakeFetch({ [T("fortinet")]: { body: tier2File } });
  const r = await ex.loadTier2ForPicks(["Fortinet", "Zzz"], { fetchImpl: f });
  assert.deepEqual(r.loaded, ["Fortinet"]);
  assert.deepEqual(r.none, ["Zzz"]);
  assert.deepEqual(r.failed, []);
});

test("one failing vendor does not block the others; no picks means no requests", async () => {
  const f = fakeFetch({ [T("fortinet")]: { body: tier2File }, [T("broken")]: { status: 500 } });
  const r = await ex.loadTier2ForPicks(["Fortinet", "Broken"], { fetchImpl: f, manifest: null });
  assert.deepEqual(r.loaded, ["Fortinet"]);
  assert.equal(r.failed.length, 1);
  assert.equal(r.failed[0].vendor, "Broken");
  assert.equal(r.failed[0].kind, "http");
  const none = fakeFetch({});
  assert.deepEqual((await ex.loadTier2ForPicks([], { fetchImpl: none })).questions, []);
  assert.equal(none.calls.length, 0);
});

test("question ids stay unique across files (first wins)", async () => {
  const other = { ...tier2File, vendor: "Fortinet Two" };
  const f = fakeFetch({ [T("fortinet")]: { body: tier2File }, [T("fortinet-two")]: { body: other } });
  const r = await ex.loadTier2ForPicks(["Fortinet", "Fortinet Two"], { fetchImpl: f, manifest: null });
  assert.equal(r.questions.length, 1);
  assert.deepEqual(r.loaded, ["Fortinet", "Fortinet Two"]);
});
