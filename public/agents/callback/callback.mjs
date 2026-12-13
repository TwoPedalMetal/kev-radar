// Sign-in callback /agents/callback/ (docs/09 § 5, P14, P15).
// Receives every auth redirect: Google, email confirmation, password reset.
// Loads only from the D29 protected set: this folder, /vendor/ and
// /js/config.mjs. It must never import /js/auth.mjs.

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, isSupabaseConfigured } from "../../js/config.mjs";
import {
  CALLBACK_PATH,
  CALLBACK_AUTH_OPTIONS,
  MESSAGES,
  parseCallbackParams,
  urlErrorKind,
  safeDestination,
  looksLikeSuperAdmin,
  errorKind,
} from "./callback-lib.mjs";

const $ = (id) => document.getElementById(id);

// Read the parameters, then clean the URL at once (rule 5), before any
// network call, so the code and error text don't stay in history.
const params = parseCallbackParams(location.href);
history.replaceState(null, "", CALLBACK_PATH);

function setStatus(text) {
  $("status").textContent = text;
}

// Fixed message in the alert; `links` are keys of the fixed link set.
function showError(kind, links = ["signin"]) {
  // Keep "Set a new password" while the reset form is still on screen.
  if ($("recovery").hidden) $("heading").textContent = "Sign-in didn't finish";
  setStatus("");
  $("alert-text").textContent = MESSAGES[kind] ?? MESSAGES.unknown;
  $("alert").hidden = false;
  for (const a of document.querySelectorAll("[data-link]")) a.hidden = !links.includes(a.dataset.link);
  $("links").hidden = false;
  $("heading").focus();
}

function goTo(dest) {
  // dest is always one of DESTINATIONS (safeDestination), never URL input.
  const cont = $("continue");
  cont.href = dest;
  cont.hidden = false;
  $("links").hidden = false;
  location.replace(dest);
}

async function destinationFor(sb, user) {
  try {
    const { data, error } = await sb.from("profiles").select("role").eq("id", user.id).maybeSingle();
    return safeDestination(!error && looksLikeSuperAdmin(user, data?.role));
  } catch {
    return safeDestination(false);
  }
}

function showRecovery(sb) {
  $("heading").textContent = "Set a new password";
  setStatus("");
  $("recovery").hidden = false;
  $("new-password").focus();
  $("show-password").addEventListener("change", (e) => {
    $("new-password").type = e.target.checked ? "text" : "password";
  });
  $("form-recovery").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("alert").hidden = true;
    const password = $("new-password").value;
    if (password.length < 8) {
      $("new-password-error").textContent = MESSAGES.weak_password;
      $("new-password-error").hidden = false;
      $("new-password").setAttribute("aria-invalid", "true");
      $("new-password").focus();
      return;
    }
    $("new-password-error").hidden = true;
    $("new-password").removeAttribute("aria-invalid");
    const button = $("btn-save");
    button.disabled = true;
    button.textContent = "Working…";
    setStatus("Working…");
    let kind = null;
    try {
      const { error } = await sb.auth.updateUser({ password });
      kind = errorKind(error, "update");
    } catch {
      kind = "network";
    }
    button.disabled = false;
    button.textContent = "Save new password";
    if (kind) {
      showError(kind, kind === "session" ? ["reset", "home"] : []);
      if (kind === "weak_password" || kind === "same_password") $("new-password").focus();
      return;
    }
    $("new-password").value = "";
    $("recovery").hidden = true;
    // A reset often means the old password leaked: end every other session.
    // Best effort; this session stays signed in.
    try {
      await sb.auth.signOut({ scope: "others" });
    } catch {
      /* ignore */
    }
    $("heading").textContent = "Password updated";
    setStatus(MESSAGES.password_updated);
    const { data } = await sb.auth.getUser().catch(() => ({ data: null }));
    const dest = data?.user ? await destinationFor(sb, data.user) : safeDestination(false);
    const cont = $("continue");
    cont.href = dest;
    cont.hidden = false;
    $("links").hidden = false;
    cont.focus();
  });
}

async function start() {
  const lib = globalThis.supabase;
  if (!isSupabaseConfigured(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY) || typeof lib?.createClient !== "function") {
    $("heading").textContent = "Sign-in isn't turned on yet";
    setStatus(MESSAGES.not_configured);
    for (const a of document.querySelectorAll("[data-link]")) a.hidden = a.dataset.link !== "home";
    $("links").hidden = false;
    return;
  }
  if (params.error) return showError(urlErrorKind(params.errorCode), ["signin", "home"]);
  if (params.badCode) return showError("exchange_failed");
  if (!params.code) return showError("nothing");

  setStatus(MESSAGES.working);
  const sb = lib.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { ...CALLBACK_AUTH_OPTIONS } });
  let result;
  try {
    result = await sb.auth.exchangeCodeForSession(params.code);
  } catch {
    return showError("network", ["signin", "home"]);
  }
  const { data, error } = result ?? {};
  if (error || !data?.session || !data?.user) {
    const kind = errorKind(error, "exchange") ?? "exchange_failed";
    return showError(kind, ["signin", "home"]);
  }
  if (data.redirectType === "recovery") return showRecovery(sb);

  setStatus(MESSAGES.signed_in);
  goTo(await destinationFor(sb, data.user));
}

start();
