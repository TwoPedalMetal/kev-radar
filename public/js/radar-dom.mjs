// Small DOM helpers for the Radar. Everything is built with createElement and
// textContent (never innerHTML), because feed text is untrusted (CLAUDE.md).

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) if (c !== undefined && c !== null && c !== false) node.append(c);
  return node;
}

// https links only; opens in a new tab with the hint for screen readers.
export function externalLink(url, children, className) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  return el("a", { href: u.href, target: "_blank", rel: "noopener noreferrer", class: className },
    children, el("span", { class: "visually-hidden", text: " (opens in a new tab)" }));
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}
