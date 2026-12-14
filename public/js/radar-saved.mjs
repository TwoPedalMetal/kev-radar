// Saved-list panel (D55, P16, P17; UX spec 1.9). Opt-in, never in the load path.
// The panel only draws and reports clicks; radar.mjs does the saving.
import { el, clear } from "./radar-dom.mjs";

export function createSavedPanel({ container, actions, announce }) {
  let mode = "idle"; // idle | prompt | confirm
  let error = "";
  let model = { visible: false };
  let focusAfter = null;

  async function run(fn, okText) {
    error = "";
    try {
      await fn();
      if (okText) announce(okText);
    } catch (e) {
      error = (e?.name === "SavedListError" && e.message) || "Unable to save right now. Your list is still on this page. Try again in a moment.";
    }
    mode = "idle";
    render(model);
  }

  const btn = (text, cls, onClick, id) => {
    const b = el("button", { type: "button", class: `btn ${cls}`, id, text });
    b.addEventListener("click", onClick);
    return b;
  };

  function render(m) {
    model = m;
    clear(container);
    container.hidden = !m.visible;
    if (!m.visible) return;
    const panel = el("div", { class: "saved-panel" });

    if (error) panel.append(el("div", { class: "alert alert--error", role: "alert" }, el("p", { text: error })));

    if (m.signedIn) {
      const cb = el("input", { type: "checkbox", id: "save-account" });
      cb.checked = m.optedIn;
      cb.addEventListener("change", () => {
        focusAfter = "save-account";
        run(() => actions.setAccountSave(cb.checked),
          cb.checked ? "List saved to your account." : "Saving to your account is off. Your saved list stays until you delete it.");
      });
      panel.append(
        el("label", { class: "check", for: "save-account" }, cb, el("span", { text: "Save my list to my account" })),
        el("p", { class: "field__hint", text: "Off by default. Saves your vendor names, your Yes, No and Not sure answers and your filter choices, nothing else. Other users can't read them." }));
      if (m.filtersNote) panel.append(el("p", { class: "field__hint", text: m.filtersNote }));
    } else if (m.hasSaved) {
      panel.append(el("p", { text: "Saved in this browser" }));
    } else if (mode === "prompt") {
      panel.append(
        el("p", { text: "Save this list in this browser? It stays on this device. Nothing is sent to a server." }),
        el("div", { class: "actions" },
          btn("Save list", "btn--primary", () => { focusAfter = "save-open"; run(actions.saveLocal, "List saved in this browser."); }, "save-confirm"),
          btn("Not now", "btn--secondary", () => { mode = "idle"; focusAfter = "save-open"; render(model); })));
    } else {
      panel.append(el("div", { class: "actions" },
        btn("Save list", "btn--secondary", () => { mode = "prompt"; focusAfter = "save-confirm"; render(model); }, "save-open")));
    }

    if (m.filtersSummary) panel.append(el("p", { class: "saved-panel__filters", text: m.filtersSummary }));

    if (m.signedIn || m.hasSaved) {
      if (mode === "confirm") {
        panel.append(
          el("p", { text: m.signedIn
            ? "Delete your saved list from your account and this browser? Your account stays."
            : "Delete your saved vendors and answers from this browser?" }),
          el("div", { class: "actions" },
            btn("Delete", "btn--secondary", () => {
              focusAfter = "delete-open";
              run(actions.deleteData, m.signedIn ? "Saved data deleted." : "Saved data deleted from this browser.");
            }, "delete-confirm"),
            btn("Keep", "btn--secondary", () => { mode = "idle"; focusAfter = "delete-open"; render(model); })));
      } else {
        panel.append(el("div", { class: "actions" },
          btn("Delete my saved data", "btn--danger", () => { mode = "confirm"; focusAfter = "delete-confirm"; render(model); }, "delete-open")));
      }
    }

    if (!m.signedIn) {
      panel.append(el("p", { class: "field__hint" }, "Sign in to keep your list on all your devices. ", el("a", { href: "/account/", text: "Account" })));
    }
    panel.append(el("p", { class: "field__hint", text: "Saved lists hold vendor names, answer codes and filter choices only. No account deletion button exists yet: your account is removed by hand when the project ends." }));
    container.append(panel);

    if (focusAfter) {
      const target = container.querySelector(`#${focusAfter}`) ?? container.querySelector("button, input");
      target?.focus();
      focusAfter = null;
    }
  }

  return { render };
}
