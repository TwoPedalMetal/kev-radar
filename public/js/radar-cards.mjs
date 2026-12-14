// Result cards (D48, D49): ul > li > article.card. Built with textContent only.
import {
  cveLink, nvdLink, dueDateText, ransomwareText, forensicTriageText, FORENSIC_TRIAGE_HINT,
  requiredActionNote, MAY_AFFECT_TEXT, safeNoteLinks, RANSOMWARE_UNKNOWN_TEXT,
} from "./kev.mjs";
import { el, externalLink } from "./radar-dom.mjs";

function linksBlock(entry) {
  const items = [];
  const nvd = externalLink(nvdLink(entry.cveID), "NVD record");
  if (nvd) items.push(el("li", {}, nvd));
  for (const l of safeNoteLinks(entry.notes)) {
    const a = externalLink(l.url, [
      l.label ? el("span", { dir: "auto", text: l.label }) : null,
      l.label ? " " : null,
      el("span", { class: "rk-host", text: l.label ? `(${l.host})` : l.host }),
    ]);
    if (a) items.push(el("li", {}, a));
  }
  return [el("h4", { text: "Vendor and CISA links" }), el("ul", {}, items)];
}

export function buildCard(entry, { today, isNew = false } = {}) {
  const due = dueDateText(entry, today);
  const triage = forensicTriageText(entry);
  const note = requiredActionNote(entry);
  const known = entry.knownRansomwareCampaignUse === "Known";

  const cve = externalLink(cveLink(entry.cveID), entry.cveID);
  const id = el("div", { class: "rk-cell rk-id" },
    isNew ? el("span", { class: "badge badge--new", text: "New since your last review" }) : null,
    el("h3", { class: "card__title" }, cve));

  const product = el("p", { class: "rk-cell rk-product" },
    `${entry.vendorProject} ${entry.product}`,
    el("small", { text: entry.vulnerabilityName }));
  const added = el("p", { class: "rk-cell rk-added", text: `Added ${entry.dateAdded}` });
  const dueCell = el("div", { class: "rk-cell rk-due" },
    el("p", { class: "card__text", text: due.past ? due.text.replace(/^Past the CISA/, "CISA") : due.text }),
    due.past ? el("span", { class: "badge badge--overdue", text: "Past the CISA federal due date" }) : null);

  const flags = el("div", { class: "rk-cell rk-flags" },
    known
      ? el("span", { class: "badge badge--ransomware-known", text: ransomwareText(entry) })
      : el("span", { class: "rk-quiet", text: RANSOMWARE_UNKNOWN_TEXT }),
    triage ? el("span", { class: "badge badge--triage", text: triage }) : null,
    triage ? el("details", { class: "disclosure" },
      el("summary", { text: "What should I check?" }),
      el("p", { text: FORENSIC_TRIAGE_HINT })) : null);

  const details = el("div", { class: "rk-details" },
    el("details", { class: "disclosure" },
      el("summary", { text: "Required action" }),
      el("p", { text: entry.requiredAction }),
      note ? el("p", { class: "rk-quiet", text: note }) : null,
      el("p", { text: entry.shortDescription }),
      el("p", { text: MAY_AFFECT_TEXT }),
      linksBlock(entry)));

  const article = el("article", { class: `card rk-card${known ? " rk-card--ransomware" : ""}` }, id, product, added, dueCell, flags, details);
  article.dataset.cve = entry.cveID;
  return article;
}
