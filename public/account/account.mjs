// Account page: sign in, create an account, reset a password, sign out
// (docs/design/ux-spec.md § 2). All text goes in with textContent.

import {
  authStatus,
  currentUser,
  onAuthChange,
  signIn,
  signUp,
  signOut,
  sendPasswordReset,
  signInWithGoogle,
  isSuperAdmin,
} from "../js/auth.mjs";
import { setSlotEmail, setSlotSignedOut } from "../js/account-slot.mjs";

const $ = (id) => document.getElementById(id);
const VIEWS = ["loading", "not-configured", "signin", "signup", "signup-sent", "forgot", "forgot-sent", "signed-in"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BAD_EMAIL = "Enter an email address like name@example.com.";

function setStatus(text) {
  $("status").textContent = text;
}

function showAlert(text) {
  $("alert-text").textContent = text;
  $("alert").hidden = false;
  $("alert").focus();
}

function clearAlert() {
  $("alert").hidden = true;
  $("alert-text").textContent = "";
}

function show(view, { focus = false } = {}) {
  clearAlert();
  if (view !== "signed-in" && view !== "loading") setSlotSignedOut(); // this page knows the truth (ux-spec 6.1 rule 4)
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== view;
  if (focus) {
    const h = $(`view-${view}`).querySelector("h2");
    if (h) {
      if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
      h.focus();
    }
  }
}

function fieldError(inputId, text) {
  const input = $(inputId);
  const err = $(`${inputId}-error`);
  if (!err) return;
  err.textContent = text || "";
  err.hidden = !text;
  if (text) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function validEmail(inputId) {
  const value = $(inputId).value.trim();
  const ok = EMAIL_RE.test(value) && value.length <= 254;
  fieldError(inputId, ok ? "" : BAD_EMAIL);
  if (!ok) $(inputId).focus();
  return ok ? value : null;
}

// Disables the form's submit button with "Working…" text while a call runs.
async function busy(button, fn) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Working…";
  setStatus("Working…");
  try {
    return await fn();
  } finally {
    button.disabled = false;
    button.textContent = label;
    setStatus("");
  }
}

async function showSignedIn(user) {
  show("signed-in");
  setSlotEmail(user.email);
  $("signed-in-as").textContent = typeof user.email === "string" ? user.email : "your account";
  $("agents-link").hidden = true;
  if (await isSuperAdmin(user)) $("agents-link").hidden = false;
}

function wire() {
  for (const b of document.querySelectorAll("[data-view]")) {
    b.addEventListener("click", () => show(b.dataset.view, { focus: true }));
  }
  for (const box of document.querySelectorAll("[data-show-password]")) {
    box.addEventListener("change", () => {
      $(box.dataset.showPassword).type = box.checked ? "text" : "password";
    });
  }

  $("form-signin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = validEmail("signin-email");
    if (!email) return;
    const password = $("signin-password").value;
    const r = await busy(e.submitter ?? $("form-signin").querySelector("button"), () => signIn(email, password));
    if (!r.ok) return showAlert(r.message);
    $("signin-password").value = "";
    await showSignedIn(r.user ?? (await currentUser()) ?? {});
    $("h-signed-in").focus();
  });

  $("form-signup").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = validEmail("signup-email");
    if (!email) return;
    const password = $("signup-password").value;
    if (password.length < 8) {
      fieldError("signup-password", "Choose a password with at least 8 characters.");
      $("signup-password").focus();
      return;
    }
    fieldError("signup-password", "");
    const r = await busy($("btn-signup"), () => signUp(email, password));
    if (!r.ok) {
      if (r.kind === "signups_closed") {
        $("signups-closed").hidden = false;
        $("btn-signup").disabled = true;
        clearAlert();
        $("signups-closed").focus(); // the info box already says it; no second alert
        return;
      }
      return showAlert(r.message);
    }
    $("signup-password").value = "";
    show("signup-sent", { focus: true });
  });

  $("form-forgot").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = validEmail("forgot-email");
    if (!email) return;
    const r = await busy($("form-forgot").querySelector("button"), () => sendPasswordReset(email));
    if (!r.ok) return showAlert(r.message);
    show("forgot-sent", { focus: true });
  });

  $("btn-google").addEventListener("click", async () => {
    const r = await busy($("btn-google"), () => signInWithGoogle());
    if (!r.ok) showAlert(r.message);
    // On success the browser is on its way to Google.
  });

  $("btn-signout").addEventListener("click", async () => {
    const r = await busy($("btn-signout"), () => signOut());
    if (!r.ok) return showAlert(r.message);
    show("signin", { focus: true });
    setStatus("Signed out.");
  });
}

async function start() {
  if (authStatus() !== "ready") {
    show("not-configured");
    return;
  }
  wire();
  const user = await currentUser();
  if (user) await showSignedIn(user);
  else show("signin");
  onAuthChange((event, u) => {
    // Another tab signed in or out: follow it.
    if (event === "SIGNED_OUT" && $("view-signed-in").hidden === false) show("signin");
    if (event === "SIGNED_IN" && u && $("view-signed-in").hidden) showSignedIn(u);
  });
}

start();
