// Exposure checklist UI (docs/08, UX spec 1.7). One question per screen on
// phones, a list of questions from 48rem. Only "No" sets entries aside; the
// caller (radar.mjs) owns the answers and the counts.
import { el, clear, externalLink } from "./radar-dom.mjs";

const CHOICES = [["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]];
const INSTRUCTION = "Choose an answer, or select Next to skip. Only No sets entries aside.";

function questionBlock(q, answers, onAnswer, { legendId } = {}) {
  const fs = el("fieldset", { class: "checklist__question" });
  fs.append(el("legend", { class: "checklist__legend", id: legendId, text: q.text }));
  if (q.help) fs.append(el("p", { class: "checklist__help", text: q.help }));
  if (Array.isArray(q.sources) && q.sources.length) {
    const links = el("p", { class: "checklist__help" }, "Source: ");
    q.sources.forEach((u, i) => {
      let label = u;
      try { label = new URL(u).hostname; } catch { /* keep raw */ }
      const a = externalLink(u, label);
      if (a) { if (i) links.append(", "); links.append(a); }
    });
    fs.append(links);
  }
  const group = el("div", { class: "radio-group" });
  for (const [value, label] of CHOICES) {
    const input = el("input", { type: "radio", name: q.id, value });
    input.checked = answers[q.id] === value;
    input.addEventListener("change", () => onAnswer(q, value));
    group.append(el("label", { class: "radio-option" }, input, el("span", { text: label })));
  }
  fs.append(group);
  return fs;
}

// Opens the checklist in `container`. `getQuestions()` is called on each
// render so Tier 2 questions that arrive later are picked up. `only` limits
// it to one question id (Change answer). onClose() runs on Done / Finish now.
export function openChecklist({ container, getQuestions, answers, wide, only = null, onAnswer, onClose }) {
  let index = 0;
  const qs = () => {
    const all = getQuestions();
    return only ? all.filter((q) => q.id === only) : all;
  };
  const panel = el("div", { class: "checklist-panel" });
  container.append(panel);

  function button(text, cls, fn) {
    const b = el("button", { type: "button", class: `btn ${cls}`, text });
    b.addEventListener("click", fn);
    return b;
  }

  function render(focus = true) {
    clear(panel);
    const list = qs();
    if (list.length === 0) { onClose(); return; }
    panel.append(el("p", { text: INSTRUCTION }));
    if (wide && !only) {
      const ul = el("ul", { class: "checklist" });
      for (const q of list) ul.append(el("li", {}, questionBlock(q, answers, onAnswer)));
      panel.append(ul, el("div", { class: "actions" }, button("Done", "btn--primary", onClose)));
      return;
    }
    index = Math.min(index, list.length - 1);
    const last = index === list.length - 1;
    const progress = el("p", { class: "progress", tabindex: "-1", text: only ? "Change your answer" : `Question ${index + 1} of ${list.length}` });
    panel.append(progress, questionBlock(list[index], answers, onAnswer));
    const actions = el("div", { class: "actions" });
    if (index > 0) actions.append(button("Back", "btn--secondary", () => { index--; render(); }));
    actions.append(button(last ? "Done" : "Next", "btn--primary", () => { if (last) onClose(); else { index++; render(); } }));
    if (!last) actions.append(button("Finish now", "btn--link", onClose));
    panel.append(actions);
    if (focus) progress.focus();
  }

  render(true);
  return { refresh: () => render(false), close: () => panel.remove() };
}
