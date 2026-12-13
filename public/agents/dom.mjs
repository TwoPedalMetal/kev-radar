// Tiny DOM helpers, the Agents page's own copy (D29). Text only through
// textContent; no HTML parsing of data anywhere.
export const $ = (id) => document.getElementById(id);

export function el(tag, { className, text, attrs } = {}, children = []) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const c of children) if (c) n.append(c);
  return n;
}

export function clear(node) {
  while (node.firstChild) node.firstChild.remove();
}

export function show(node, visible = true) {
  node.hidden = !visible;
}
