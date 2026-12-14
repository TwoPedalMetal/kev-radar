// Account slot in the site header (docs/design/ux-spec.md § 6.1).
//
// The slot is <a class="account-slot" href="/account/"> holding one
// <span class="account-slot__text">. Static HTML says "Sign in". When the
// browser holds a stored sign-in session, this module reads the email out of
// that stored JSON (no supabase-js, no network) and shows it, so a signed-in
// visitor never sees "Sign in" flash. The email is optimistic: the Radar and
// the Account page verify with supabase-js and call setSlotSignedOut() or
// setSlotEmail() with the truth.
//
// Security notes (for review):
//  - Only the key `sb-<ref>-auth-token` is read, with <ref> taken from
//    config.mjs. Only user.email is taken from the JSON; the access and
//    refresh tokens in the same value are never copied, logged or shown.
//  - The email is shown with textContent only and is length- and
//    control-character-checked first.
//  - Nothing is written to storage.

import { SUPABASE_URL, isSupabaseConfigured } from "./config.mjs";

export const FLAG_ATTR = "data-account";
const MAX_EMAIL = 254;

// Same key supabase-js uses: sb-<project ref>-auth-token (radar-account.mjs
// derives it the same way).
export function storageKey(url = SUPABASE_URL) {
  try {
    return `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
}

// -> { kind: "none" }              no stored session
//    { kind: "email", email }      stored session with a usable email
//    { kind: "unknown" }           stored value without a usable email
export function readStoredSession(storage, key) {
  if (!key) return { kind: "none" };
  let raw;
  try {
    raw = storage.getItem(key);
  } catch {
    return { kind: "none" }; // storage blocked
  }
  if (raw === null || raw === undefined) return { kind: "none" };
  try {
    const email = JSON.parse(raw)?.user?.email;
    if (
      typeof email === "string" &&
      email.length > 0 &&
      email.length <= MAX_EMAIL &&
      email.includes("@") &&
      // eslint-disable-next-line no-control-regex
      !/[\u0000-\u001f\u007f\s]/.test(email)
    ) {
      return { kind: "email", email };
    }
  } catch { /* not JSON */ }
  return { kind: "unknown" };
}

function slotParts(doc) {
  const slot = doc.querySelector("a.account-slot");
  const text = slot?.querySelector(".account-slot__text");
  return slot && text ? { slot, text } : null;
}

function clearPrefix(slot) {
  slot.querySelector(".account-slot__prefix")?.remove();
}

function done(doc) {
  doc.documentElement.removeAttribute(FLAG_ATTR);
}

export function setSlotSignedOut(doc = document) {
  const p = slotParts(doc);
  if (p) { clearPrefix(p.slot); p.text.textContent = "Sign in"; }
  done(doc);
}

export function setSlotUnknown(doc = document) {
  const p = slotParts(doc);
  if (p) { clearPrefix(p.slot); p.text.textContent = "Account"; }
  done(doc);
}

// Visible text is the email; the hidden "Account: " prefix makes the accessible
// name "Account: <email>" while the visible text stays inside it (WCAG 2.5.3).
export function setSlotEmail(email, doc = document) {
  if (typeof email !== "string" || !email) return setSlotUnknown(doc);
  const p = slotParts(doc);
  if (p) {
    if (!p.slot.querySelector(".account-slot__prefix")) {
      const pre = doc.createElement("span");
      pre.className = "account-slot__prefix visually-hidden";
      pre.textContent = "Account: ";
      p.slot.insertBefore(pre, p.text);
    }
    p.text.textContent = email;
  }
  done(doc);
}

// Called once per page, first thing. Never throws, never waits on the network.
export function initAccountSlot({ doc = document, storage, config } = {}) {
  try {
    const configured = config ?? isSupabaseConfigured();
    let s = storage;
    if (!s) {
      try { s = globalThis.localStorage; } catch { s = null; }
    }
    const r = configured && s ? readStoredSession(s, storageKey()) : { kind: "none" };
    if (r.kind === "email") setSlotEmail(r.email, doc);
    else if (r.kind === "unknown") setSlotUnknown(doc);
    else setSlotSignedOut(doc);
  } catch {
    setSlotUnknown(doc);
  }
}
