// KEV Radar page (D47-D57). One fetch and one parse of the feed per visit
// (kev.mjs fetchCatalog), then everything filters in memory. Nothing from the
// feed is stored. Saved lists are opt-in and never delay loading (D55).
// All text is set with textContent (see radar-dom.mjs).

import {
  fetchCatalog, localToday, selectEntries, filterEntries, sortEntries, applyAnswers, newSince,
  DUE_DATE_EXPLANATION, ANSWERS,
} from "./kev.mjs";
import {
  vendorIndex, matchVendors, mostCommonVendors, newestEntries, addPick, removePick,
  serialisePicks, parsePicks, NEWEST_COUNT,
} from "./picker.mjs";
import { createPaging, showMore, syncPaging, hasMore, moreLabel, showingText, visibleItems } from "./paging.mjs";
import { tier1Questions, loadTier2ForPicks, loadTier2Manifest, vendorsForPicks, vendorSlug } from "./exposure.mjs";
import { createSavedLists } from "./saved-lists.mjs";
import { el, clear, plural } from "./radar-dom.mjs";
import { buildCard } from "./radar-cards.mjs";
import { openChecklist } from "./radar-checklist.mjs";
import { createSavedPanel } from "./radar-saved.mjs";
import { safeFilters, savedWithSummary, restoreStatus, FILTERS_NOT_SAVED_NOTE } from "./saved-filters.mjs";
import { loadAccount } from "./radar-account.mjs";
import { setSlotEmail, setSlotSignedOut } from "./account-slot.mjs";
import { catalogTiles, resultTiles, formatCount, formatDay } from "./stats.mjs";

const $ = (id) => document.getElementById(id);
const today = localToday();
const LIST_NAME = "My list";
const REVIEW_KEY = "kevradar.lastReviewed.v1";
const ALIAS_NOTE = { "Google Chrome": "Chromium browsers" };
const wideQuery = window.matchMedia("(min-width: 48rem)");

const state = {
  catalog: null, index: [], picks: [], answers: {}, lastReviewed: null,
  sort: "newest", ransomwareOnly: false, addedDays: 0,
  paging: null, view: [], rendered: 0, touched: false,
  tier2: new Map(), tier2Loading: new Set(), tier2Failed: new Set(), tier2Asked: new Set(),
  questions: [], checklist: null, hasSaved: false, savedFilters: null, accountFiltersSaved: true, savedLists: null, user: null, supabase: null,
  setAside: [], setAsidePaging: null, setAsideRendered: 0,
};

let storage = null;
try { storage = window.localStorage; } catch { /* blocked */ }
state.savedLists = createSavedLists({ storage });

// Stat tiles: a <dl> of { value, label, tone } from stats.mjs, text only.
function renderTiles(dl, tiles) {
  clear(dl);
  for (const t of tiles) {
    dl.append(el("div", { class: `stat${t.tone ? ` stat--${t.tone}` : ""}` }, el("dt", { text: t.label }), el("dd", { text: t.value })));
  }
  dl.hidden = tiles.length === 0;
}

const announce = (msg) => { const a = $("announce"); a.textContent = ""; setTimeout(() => { a.textContent = msg; }, 30); };

// ------------------------------------------------------------ loading (D54)

const ERR_TEXT = "Unable to load the CISA catalog. Check your connection, then select Retry.";
function showError(e) {
  $("load-status").hidden = true;
  $("load-error-text").textContent = ERR_TEXT;
  const detail = $("load-error-detail");
  const msg = e?.kind === "timeout" ? "The catalog took too long to answer."
    : (e?.kind === "invalid" || e?.kind === "too-large") ? "The catalog file was not in the expected format." : "";
  detail.textContent = msg;
  detail.hidden = !msg;
  $("load-error").hidden = false;
}

async function load() {
  try {
    state.catalog = await fetchCatalog();
  } catch (e) {
    showError(e);
    return;
  }
  const { entries, dropped, dateReleased, catalogVersion } = state.catalog;
  state.index = vendorIndex(entries);
  const st = $("load-status");
  st.hidden = false;
  st.textContent = `Catalog loaded: ${formatCount(entries.length)} entries, released ${formatDay(dateReleased) || dateReleased || "date unknown"}.`;
  renderTiles($("catalog-stats"), catalogTiles(state.catalog, today));
  if (dropped.length > 0) st.append(dropped.length === 1 ? " 1 entry could not be read and was skipped." : ` ${dropped.length} entries could not be read and were skipped.`);
  if (catalogVersion) st.append(" ", el("small", { class: "field__hint", text: `Catalog version ${catalogVersion}.` }));
  $("due-explanation").textContent = DUE_DATE_EXPLANATION;
  const input = $("vendor-search");
  input.disabled = false;
  $("vendor-search-hint").textContent = "For example Fortinet, Microsoft, Chrome";
  renderPicker();
  renderAll();
  // After the feed is on screen: saved lists, then sign-in, then Tier 2 (D55, D56).
  restoreLocal().then(initAccount);
}

$("retry").addEventListener("click", () => {
  $("load-error").hidden = true;
  const st = $("load-status");
  st.textContent = "Loading the CISA catalog…";
  st.hidden = false;
  st.focus();
  load();
});

// ------------------------------------------------------------ saved lists

function getLastReviewed() {
  try { const v = storage?.getItem(REVIEW_KEY); return /^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? v : null; } catch { return null; }
}
function setLastReviewed(date) {
  try { if (state.hasSaved) storage?.setItem(REVIEW_KEY, date); } catch { /* ignore */ }
}

function applyList(list) {
  const { picks } = parsePicks(list.vendors, state.index);
  state.picks = picks;
  state.answers = { ...list.answers };
  // Filters restore together with the list; missing or invalid ones are defaults (ux-spec 6.3).
  const f = safeFilters(list.filters);
  state.sort = f.sort; state.addedDays = f.addedDays; state.ransomwareOnly = f.ransomwareOnly;
  $("sort").value = f.sort; $("added").value = String(f.addedDays); $("ransomware-only").checked = f.ransomwareOnly;
  state.savedFilters = f;
  state.lastReviewed = getLastReviewed();
  state.paging = null;
  renderAll();
  announce(restoreStatus(picks.length, f));
  askTier2();
}

async function restoreLocal() {
  try {
    const lists = await state.savedLists.list();
    state.hasSaved = lists.length > 0;
    if (lists.length && !state.touched) {
      const l = lists.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0];
      applyList(l);
    } else renderSaved();
  } catch { renderSaved(); }
}

async function initAccount() {
  const { supabase, user } = await loadAccount();
  // Replace the optimistic header email with the verified one (ux-spec 6.1 rule 3).
  if (user) setSlotEmail(user.email); else setSlotSignedOut();
  if (user && supabase) {
    state.user = user; state.supabase = supabase;
    state.savedLists = createSavedLists({ storage, supabase, user });
    try {
      const lists = await state.savedLists.list();
      state.hasSaved = state.savedLists.isOptedIn() ? lists.length > 0 : state.hasSaved;
      if (state.savedLists.isOptedIn() && lists.length && !state.touched) applyList(lists[0]);
    } catch { /* quiet: stays local */ }
  }
  renderSaved();
  askTier2();
}

const currentPicksPayload = () => ({
  vendors: serialisePicks(state.picks), answers: state.answers,
  filters: { sort: state.sort, addedDays: state.addedDays, ransomwareOnly: state.ransomwareOnly },
});
// Remember what was just saved so the panel can describe it (not what is on screen).
function noteSaved(res) {
  state.savedFilters = safeFilters(res?.filters);
  state.accountFiltersSaved = res?.filtersSaved !== false;
}

const savedPanel = createSavedPanel({
  container: $("saved-panel"),
  announce,
  actions: {
    async saveLocal() {
      noteSaved(await state.savedLists.save(LIST_NAME, currentPicksPayload()));
      state.hasSaved = true;
      if (state.lastReviewed) setLastReviewed(state.lastReviewed);
      renderSaved();
    },
    async setAccountSave(on) {
      if (on) {
        state.savedLists.setOptIn(true);
        try { noteSaved(await state.savedLists.save(LIST_NAME, currentPicksPayload())); } catch (e) {
          state.savedLists.setOptIn(false); renderSaved(); throw e;
        }
        state.hasSaved = true;
      } else state.savedLists.setOptIn(false);
      renderSaved();
    },
    async deleteData() {
      try { storage?.removeItem(REVIEW_KEY); } catch { /* ignore */ }
      await state.savedLists.deleteMyData();
      state.hasSaved = false;
      renderSaved();
    },
  },
});

function renderSaved() {
  const optedIn = state.savedLists.isOptedIn();
  const accountHasFilters = state.accountFiltersSaved !== false;
  const summaryShown = state.savedFilters && (state.user ? optedIn && state.hasSaved && accountHasFilters : state.hasSaved);
  savedPanel.render({
    filtersSummary: summaryShown ? savedWithSummary(state.savedFilters) : "",
    filtersNote: Boolean(state.user && optedIn && !accountHasFilters) ? FILTERS_NOT_SAVED_NOTE : "",
    visible: state.picks.length > 0,
    signedIn: Boolean(state.user),
    optedIn: state.savedLists.isOptedIn(),
    hasSaved: state.hasSaved,
  });
}

let autoSaveTimer = null;
function autoSave() {
  if (!state.hasSaved && !(state.user && state.savedLists.isOptedIn())) return;
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    state.savedLists.save(LIST_NAME, currentPicksPayload()).then((res) => { noteSaved(res); renderSaved(); }).catch((e) => {
      const box = $("saved-panel");
      box.querySelector(".autosave-error")?.remove();
      box.prepend(el("div", { class: "alert alert--error autosave-error", role: "alert" }, el("p", { text: (e?.name === "SavedListError" && e.message) || "Unable to save right now." })));
    });
  }, 400);
}

// ------------------------------------------------------------ picker (D51)

function vendorLabel(v) {
  const note = v.alias ? ALIAS_NOTE[v.name] : null;
  return `${v.name}${note ? ` (${note})` : ""} (${v.count})`;
}

function pickButton(v, cls) {
  const picked = state.picks.includes(v.name);
  const b = el("button", { type: "button", class: cls, "aria-pressed": picked ? "true" : "false", "data-vendor": v.name });
  b.append(el("span", { text: vendorLabel(v) }));
  if (cls.includes("listbox__option")) b.append(el("span", { class: "pick-state", text: picked ? "Added" : "" }));
  b.addEventListener("click", () => togglePick(v.name, b));
  return b;
}

function renderPicker() {
  const q = $("vendor-search").value.trim();
  const sug = $("picker-suggestions"), box = $("picker-matches");
  clear(sug); clear(box);
  if (!state.catalog) return;
  if (!q) {
    const common = mostCommonVendors(state.index);
    const names = [];
    for (const e of newestEntries(state.catalog.entries, NEWEST_COUNT)) if (!names.includes(e.vendorProject)) names.push(e.vendorProject);
    const recent = names.map((n) => state.index.find((v) => v.name === n)).filter(Boolean);
    const group = (title, list) => {
      sug.append(el("h3", { class: "group-label", text: title }),
        el("ul", { class: "choice-list" }, list.map((v) => el("li", {}, pickButton(v, "btn btn--secondary")))));
    };
    group("Most common", common);
    group("Recently added", recent);
    return;
  }
  const r = matchVendors(state.index, q, state.picks);
  if (r.total === 0) {
    box.append(el("p", { class: "listbox__more", text: `No vendor matches "${q}". Try a shorter name, or check the spelling.` }));
    return;
  }
  box.append(el("ul", { class: "listbox match-list" }, r.matches.map((v) => el("li", {}, pickButton(v, "listbox__option")))));
  if (r.more > 0) box.append(el("p", { class: "listbox__more", text: `${r.more} more. Keep typing to narrow the list.` }));
}

let searchTimer = null;
$("vendor-search").addEventListener("input", () => {
  renderPicker();
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const q = $("vendor-search").value.trim();
    if (q) announce(`${plural(matchVendors(state.index, q).total, "vendor", "vendors")} found.`);
  }, 500);
});
$("vendor-search").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const r = matchVendors(state.index, $("vendor-search").value);
  if (r.matches.length === 1) { e.preventDefault(); togglePick(r.matches[0].name, null); }
});

function togglePick(name, button) {
  const had = state.picks.includes(name);
  state.picks = had ? removePick(state.picks, name) : addPick(state.picks, name, state.index);
  if (state.picks.includes(name) === had) return; // unchanged (cap reached)
  announce(had ? `Removed ${name}.` : `Added ${name}.`);
  const fromSearch = button?.classList.contains("listbox__option") || button === null;
  if (fromSearch) $("vendor-search").value = "";
  picksChanged();
  if (fromSearch) $("vendor-search").focus();
  else document.querySelector(`#picker-suggestions [data-vendor="${CSS.escape(name)}"]`)?.focus();
}

function picksChanged() {
  state.touched = true;
  state.paging = null;
  closeChecklist();
  renderPicker();
  renderAll();
  askTier2();
  autoSave();
}

$("clear-all").addEventListener("click", () => {
  state.picks = [];
  announce("Cleared your vendors.");
  picksChanged();
  $("vendor-search").focus();
});

function renderChips() {
  const n = state.picks.length;
  $("vendors").hidden = n === 0;
  $("empty-state").hidden = n > 0;
  $("vendors-heading").textContent = `Your vendors (${n})`;
  $("clear-all").hidden = n < 2;
  const ul = $("chips");
  clear(ul);
  state.picks.forEach((name, i) => {
    const rm = el("button", { type: "button", class: "chip__remove", "aria-label": `Remove ${name}` }, el("span", { "aria-hidden": "true", text: "×" }));
    rm.addEventListener("click", () => {
      state.picks = removePick(state.picks, name);
      announce(`Removed ${name}.`);
      picksChanged();
      const next = $("chips").querySelectorAll(".chip__remove");
      (next[Math.min(i, next.length - 1)] ?? $("vendor-search")).focus();
    });
    ul.append(el("li", {}, el("span", { class: "chip" }, el("span", { class: "chip__label", text: name }), rm)));
  });
}

// ------------------------------------------------------------ questions (D56)

function buildQuestions() {
  const t1 = tier1Questions(state.catalog.entries, state.picks);
  const t2 = [];
  for (const v of vendorsForPicks(state.picks)) for (const q of state.tier2.get(vendorSlug(v)) ?? []) t2.push(q);
  state.questions = [...t1, ...t2];
  return t1;
}

function askTier2() {
  if (!state.catalog || state.picks.length === 0) return;
  const need = vendorsForPicks(state.picks).filter((v) => !state.tier2Asked.has(vendorSlug(v)));
  if (need.length === 0) return;
  need.forEach((v) => { state.tier2Asked.add(vendorSlug(v)); state.tier2Loading.add(v); });
  renderTier2Notes();
  (async () => {
    if (state.manifest === undefined) state.manifest = await loadTier2Manifest();
    return loadTier2ForPicks(need, { manifest: state.manifest });
  })().then((r) => {
    for (const v of r.loaded) state.tier2.set(vendorSlug(v), r.questions.filter((q) => vendorSlug(q.vendor) === vendorSlug(v)));
    for (const v of r.none) state.tier2.set(vendorSlug(v), []);
    for (const f of r.failed) { state.tier2.set(vendorSlug(f.vendor), []); state.tier2Failed.add(f.vendor); }
  }).catch(() => need.forEach((v) => state.tier2Failed.add(v))).finally(() => {
    need.forEach((v) => state.tier2Loading.delete(v));
    renderTier2Notes();
    if (state.checklist) { if (!$("exposure").contains(document.activeElement)) state.checklist.refresh(); }
    else renderAll();
  });
}

function renderTier2Notes() {
  const loading = [...state.tier2Loading].filter((v) => vendorsForPicks(state.picks).includes(v));
  const s = $("tier2-status");
  s.hidden = loading.length === 0;
  s.textContent = loading.length ? `Loading more questions for ${loading.join(", ")}…` : "";
  const failed = [...state.tier2Failed].filter((v) => vendorsForPicks(state.picks).includes(v));
  const n = $("tier2-notes");
  n.hidden = failed.length === 0;
  n.textContent = failed.map((v) => `More detailed questions for ${v} aren't available yet.`).join(" ");
}

// ------------------------------------------------------------ results

function compute() {
  const selected = selectEntries(state.catalog.entries, state.picks);
  const t1 = buildQuestions();
  const { review, setAside } = applyAnswers(selected, state.questions, state.answers);
  const filtered = sortEntries(
    filterEntries(review, { ransomwareOnly: state.ransomwareOnly, addedWithinDays: state.addedDays || undefined }, today),
    state.sort);
  const newCves = new Set();
  if (state.lastReviewed) {
    const fresh = new Set(newSince(selected, state.lastReviewed).map((e) => e.cveID));
    for (const q of t1) {
      if (state.answers[q.id] === "yes" || state.answers[q.id] === "unsure") {
        for (const c of q.setsAsideWhenNo) if (fresh.has(c)) newCves.add(c);
      }
    }
  }
  return { selected, review, setAside, filtered, newCves };
}

function renderAll() {
  renderChips();
  renderSaved();
  const res = $("results");
  if (!state.catalog || state.picks.length === 0) { res.hidden = true; return; }
  res.hidden = false;
  renderResults();
}

function renderResults() {
  const c = compute();
  state.view = c.filtered; state.newCves = c.newCves; state.setAside = c.setAside;
  const key = [state.picks.join("\u0001"), state.sort, state.ransomwareOnly, state.addedDays, c.setAside.length].join("|");
  const resetting = !state.paging || state.paging.key !== key;
  state.paging = syncPaging(state.paging, c.filtered.length, key);

  const v = state.picks.length, n = c.filtered.length, s = c.setAside.length;
  $("results-heading").textContent = `${plural(n, "vulnerability", "vulnerabilities")} for ${plural(v, "vendor", "vendors")}` +
    (s > 0 ? ` (${s} set aside by your answers)` : "");
  const extra = [];
  if (c.newCves.size > 0) extra.push(`${c.newCves.size} new since your last review.`);
  if (state.lastReviewed) extra.push(`Last reviewed ${state.lastReviewed}.`);
  $("results-extra").textContent = extra.join(" ");
  $("results-extra").hidden = extra.length === 0;
  $("set-aside-note").hidden = s === 0;
  renderTiles($("result-stats"), n > 0 ? resultTiles(c.filtered, today) : []);

  renderEntryCard();
  renderTier2Notes();
  renderEmpty(c);
  const showList = n > 0;
  $("result-head").hidden = !showList;
  $("paging").hidden = !showList;
  if (resetting || state.rendered !== state.paging.shown) renderCards(0);
  renderPagingControls();
  renderSetAside();
}

function renderEmpty(c) {
  const box = $("result-empty");
  clear(box);
  box.className = "result-empty";
  if (c.filtered.length > 0) { box.hidden = true; return; }
  box.hidden = false;
  if (c.selected.length === 0) {
    box.append(el("p", { text: "No known exploited vulnerabilities for these vendors. CISA adds entries most weekdays, so check back." }),
      el("p", { text: "That doesn't mean these products have no flaws." }));
  } else if (c.review.length === 0) {
    box.append(el("p", { text: "Every result is set aside by your answers. Open \"Set aside by your answers\" to review them." }));
  } else {
    const b = el("button", { type: "button", class: "btn btn--secondary", id: "clear-filters", text: "Clear filters" });
    b.addEventListener("click", () => {
      state.ransomwareOnly = false; state.addedDays = 0;
      $("ransomware-only").checked = false; $("added").value = "0";
      renderResults();
      $("sort").focus();
    });
    box.append(el("p", { text: "No results with these filters." }), b);
  }
}

function renderCards(from) {
  const ul = $("cards");
  if (from === 0) clear(ul);
  const items = visibleItems(state.view, state.paging);
  for (let i = from; i < items.length; i++) {
    ul.append(el("li", {}, buildCard(items[i], { today, isNew: state.newCves.has(items[i].cveID) })));
  }
  state.rendered = items.length;
}

function renderPagingControls() {
  const p = state.paging;
  $("showing").textContent = showingText(p);
  const btn = $("show-more");
  btn.hidden = !hasMore(p);
  btn.textContent = moreLabel(p) ?? "";
}

$("show-more").addEventListener("click", () => {
  const before = state.paging.shown;
  state.paging = showMore(state.paging);
  renderCards(before);
  renderPagingControls();
  if (hasMore(state.paging)) {
    const first = $("cards").children[state.paging.firstNewIndex]?.querySelector("a");
    (first ?? $("show-more")).focus();
  } else $("showing").focus();
});

for (const [id, apply] of [
  ["sort", (e) => { state.sort = e.target.value; }],
  ["added", (e) => { state.addedDays = Number(e.target.value) || 0; }],
  ["ransomware-only", (e) => { state.ransomwareOnly = e.target.checked; }],
]) $(id).addEventListener("change", (e) => { apply(e); renderResults(); });

// ------------------------------------------------------------ set aside

function renderSetAside() {
  const d = $("set-aside"), items = state.setAside;
  d.hidden = items.length === 0;
  if (items.length === 0) return;
  $("set-aside-summary").textContent = `Set aside by your answers (${items.length})`;
  if (d.open) renderSetAsideBody(true);
}
$("set-aside").addEventListener("toggle", () => { if ($("set-aside").open) renderSetAsideBody(true); });

function renderSetAsideBody(reset) {
  const body = $("set-aside-body");
  const sorted = sortEntries(state.setAside.map((x) => x.entry), state.sort);
  const byCve = new Map(state.setAside.map((x) => [x.entry.cveID, x]));
  if (reset || !state.setAsidePaging) state.setAsidePaging = createPaging(sorted.length, "sa");
  else state.setAsidePaging = syncPaging(state.setAsidePaging, sorted.length, "sa");
  clear(body);
  body.append(el("p", { text: "These entries still exist in the CISA catalog. They are set aside only because of your answers, and you can review them any time." }));
  const ul = el("ul", { class: "card-list" });
  for (const e of visibleItems(sorted, state.setAsidePaging)) {
    const x = byCve.get(e.cveID);
    const item = el("div", { class: "set-aside-item" }, buildCard(e, { today }));
    for (const q of x.because) item.append(el("p", { class: "reason", text: `Set aside because you answered No to: ${q}` }));
    const change = el("button", { type: "button", class: "btn btn--secondary", "data-change": e.cveID, text: "Change answer" });
    change.addEventListener("click", () => {
      const qid = state.questions.find((qq) => qq.text === x.because[0] && qq.setsAsideWhenNo.includes(e.cveID))?.id;
      if (qid) startChecklist(qid, e.cveID);
    });
    item.append(change);
    ul.append(el("li", {}, item));
  }
  body.append(ul);
  if (hasMore(state.setAsidePaging)) {
    const more = el("button", { type: "button", class: "btn btn--secondary", text: moreLabel(state.setAsidePaging) });
    more.addEventListener("click", () => {
      state.setAsidePaging = showMore(state.setAsidePaging);
      const first = state.setAsidePaging.firstNewIndex;
      renderSetAsideBody(false);
      body.querySelectorAll(".card-list > li")[first]?.querySelector("a")?.focus();
    });
    body.append(el("p", { class: "status", text: showingText(state.setAsidePaging) }), more);
  }
}

// ------------------------------------------------------------ checklist (D56)

function renderEntryCard() {
  const box = $("exposure");
  if (state.checklist) return;
  clear(box);
  if (state.questions.length === 0) return;
  const b = el("button", { type: "button", class: "btn btn--primary", id: "start-checklist", text: "Start checklist" });
  b.addEventListener("click", () => startChecklist(null, null));
  box.append(el("div", { class: "card entry-card" },
    el("h3", { text: "Narrow this list" }),
    el("p", { text: "Answer a few short questions about what you run. Entries that need something you don't use can be set aside. Nothing is sent anywhere." }),
    b));
}

function closeChecklist() {
  if (state.checklist) { state.checklist.close(); state.checklist = null; }
  $("results-body").hidden = false;
}

function startChecklist(only, returnCve) {
  closeChecklist();
  const box = $("exposure");
  clear(box);
  $("results-body").hidden = true;
  state.checklist = openChecklist({
    container: box,
    getQuestions: () => state.questions,
    answers: state.answers,
    wide: wideQuery.matches,
    only,
    onAnswer(q, value) {
      if (!ANSWERS.includes(value)) return;
      const before = compute().setAside.length;
      state.answers[q.id] = value;
      if (value === "no") {
        const c = compute();
        const k = Math.max(0, c.setAside.length - before);
        announce(`${plural(k, "vulnerability", "vulnerabilities")} set aside. ${c.review.length} remain.`);
      }
    },
    onClose() {
      closeChecklist();
      state.lastReviewed = today;
      setLastReviewed(today);
      state.paging = null;
      autoSave();
      renderResults();
      const c = compute();
      announce(`Checklist done. ${c.review.length} remain, ${c.setAside.length} set aside.`);
      if (returnCve) {
        const again = document.querySelector(`[data-change="${CSS.escape(returnCve)}"]`);
        (again ?? $("set-aside-summary")).focus();
      } else $("results-heading").focus();
    },
  });
}

// ------------------------------------------------------------ start

load();
