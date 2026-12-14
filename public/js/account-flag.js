// Blocking script in <head> (ux-spec § 6.1). It runs before first paint and
// only sets a flag on <html> when localStorage holds a sign-in session key
// (sb-<ref>-auth-token), so CSS can hide the slot text until
// account-slot.mjs has put the stored email in. It reads no values and does
// no network. If the module never arrives, after 3 s it shows "Account".
// Classic script on purpose: a module can't block first paint.
(function () {
  try {
    var s = window.localStorage;
    for (var i = 0; i < s.length; i++) {
      if (/^sb-[a-z0-9-]+-auth-token$/.test(s.key(i))) {
        var h = document.documentElement;
        h.setAttribute("data-account", "pending");
        setTimeout(function () {
          if (h.getAttribute("data-account") !== "pending") return;
          var t = document.querySelector(".account-slot__text");
          if (t) t.textContent = "Account";
          h.removeAttribute("data-account");
        }, 3000);
        return;
      }
    }
  } catch (e) { /* storage blocked: static "Sign in" stays */ }
})();
