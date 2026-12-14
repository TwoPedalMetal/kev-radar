// Header account slot (docs/design/ux-spec.md § 6.1): how the stored session
// is read, and what the slot says. Pure logic plus a tiny fake document.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  storageKey, readStoredSession, initAccountSlot, setSlotEmail, setSlotSignedOut, setSlotUnknown, FLAG_ATTR,
} from "../public/js/account-slot.mjs";

const KEY = "sb-elsyoqtbaxlihtgvcijt-auth-token";
const store = (obj) => ({ getItem: (k) => (k in obj ? obj[k] : null) });

// Minimal DOM: just what the module touches.
function fakeDoc() {
  const mk = (cls) => {
    const el = { className: cls, textContent: "", children: [], parent: null,
      remove() { this.parent.children = this.parent.children.filter((c) => c !== this); },
      querySelector(sel) { const c = sel.replace(".", ""); return this.children.find((x) => x.className.split(" ").includes(c)) ?? null; },
      insertBefore(n, ref) { n.parent = this; this.children.splice(this.children.indexOf(ref), 0, n); } };
    return el;
  };
  const slot = mk("account-slot");
  const text = mk("account-slot__text"); text.parent = slot; text.textContent = "Sign in";
  slot.children.push(text);
  const attrs = new Map([[FLAG_ATTR, "pending"]]);
  return {
    slot, text, attrs,
    querySelector: (s) => (s === "a.account-slot" ? slot : null),
    createElement: () => mk(""),
    documentElement: { removeAttribute: (a) => attrs.delete(a) },
  };
}
const label = (d) => d.slot.children.map((c) => c.textContent).join("");

test("storage key comes from the project ref in config", () => {
  assert.equal(storageKey("https://abcd1234.supabase.co"), "sb-abcd1234-auth-token");
  assert.equal(storageKey("not a url"), null);
});

test("readStoredSession: none, email, unknown", () => {
  assert.deepEqual(readStoredSession(store({}), KEY), { kind: "none" });
  assert.deepEqual(readStoredSession(store({ other: "x" }), KEY), { kind: "none" });
  assert.deepEqual(readStoredSession(store({ [KEY]: JSON.stringify({ access_token: "T", user: { email: "a@b.co" } }) }), KEY), { kind: "email", email: "a@b.co" });
  assert.deepEqual(readStoredSession(store({ [KEY]: JSON.stringify({ user: {} }) }), KEY), { kind: "unknown" });
  assert.deepEqual(readStoredSession(store({ [KEY]: "not json" }), KEY), { kind: "unknown" });
  assert.deepEqual(readStoredSession(store({ [KEY]: "null" }), KEY), { kind: "unknown" });
});

test("readStoredSession: rejects unusable emails and never returns tokens", () => {
  for (const email of [42, "", "no-at-sign", "a b@c.co", "a@b.co\n", "x".repeat(250) + "@b.co"]) {
    assert.deepEqual(readStoredSession(store({ [KEY]: JSON.stringify({ user: { email } }) }), KEY), { kind: "unknown" }, String(email));
  }
  const r = readStoredSession(store({ [KEY]: JSON.stringify({ access_token: "SECRET", refresh_token: "SECRET2", user: { email: "a@b.co" } }) }), KEY);
  assert.doesNotMatch(JSON.stringify(r), /SECRET/);
});

test("readStoredSession: blocked storage and missing key mean none", () => {
  assert.deepEqual(readStoredSession({ getItem() { throw new Error("blocked"); } }, KEY), { kind: "none" });
  assert.deepEqual(readStoredSession(store({ [KEY]: "{}" }), null), { kind: "none" });
});

test("init: stored email fills the slot with a hidden 'Account: ' prefix and clears the flag", () => {
  const d = fakeDoc();
  initAccountSlot({ doc: d, config: true, storage: store({ [KEY]: JSON.stringify({ user: { email: "who@example.com" } }) }) });
  assert.equal(d.text.textContent, "who@example.com");
  assert.equal(label(d), "Account: who@example.com");
  assert.equal(d.attrs.has(FLAG_ATTR), false);
});

test("init: no session, not configured, or no storage keeps 'Sign in'", () => {
  for (const o of [{ config: true, storage: store({}) }, { config: false, storage: store({ [KEY]: "{}" }) }]) {
    const d = fakeDoc();
    initAccountSlot({ doc: d, ...o });
    assert.equal(label(d), "Sign in");
    assert.equal(d.attrs.has(FLAG_ATTR), false);
  }
});

test("init: malformed stored value shows 'Account'", () => {
  const d = fakeDoc();
  initAccountSlot({ doc: d, config: true, storage: store({ [KEY]: "garbage" }) });
  assert.equal(label(d), "Account");
});

test("verified outcome replaces the optimistic email, and back", () => {
  const d = fakeDoc();
  setSlotEmail("who@example.com", d);
  setSlotEmail("who@example.com", d); // twice: still one prefix
  assert.equal(label(d), "Account: who@example.com");
  setSlotSignedOut(d);
  assert.equal(label(d), "Sign in");
  setSlotEmail(undefined, d);
  assert.equal(label(d), "Account");
  setSlotUnknown(d);
  assert.equal(label(d), "Account");
});

test("missing slot never throws", () => {
  const doc = { querySelector: () => null, documentElement: { removeAttribute() {} } };
  setSlotEmail("a@b.co", doc); setSlotSignedOut(doc);
});

test("email is set with textContent only (no innerHTML in the module)", () => {
  assert.doesNotMatch(readFileSync("public/js/account-slot.mjs", "utf8"), /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
});

test("the head flag script is classic, reads no values and matches sb-<ref>-auth-token", () => {
  const src = readFileSync("public/js/account-flag.js", "utf8");
  assert.doesNotMatch(src, /getItem|fetch|XMLHttpRequest|innerHTML/);
  assert.match(src, /sb-\[a-z0-9-\]\+-auth-token\$/);
  assert.match(src, /data-account/);
  assert.equal(FLAG_ATTR, "data-account");
});
