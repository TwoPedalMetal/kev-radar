// Headline numbers for the Radar's stat tiles. Pure functions (no DOM), so
// they are unit-tested in test/stats.test.mjs. They only count what the feed
// already says; nothing is estimated.

import { filterEntries, isIsoDate } from "./kev.mjs";

export const RECENT_DAYS = 30;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-11T20:18:40.5654Z" or "2026-12-11" -> "11 Dec 2026". Reads only the
// date part of the string, so the result never shifts with the time zone.
// Anything else gives "" (the caller then shows no date).
export function formatDay(value) {
  const day = typeof value === "string" ? value.slice(0, 10) : "";
  if (!isIsoDate(day)) return "";
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

// 1826 -> "1,826". Fixed format so the page reads the same in every locale.
export function formatCount(n) {
  return String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function countStats(entries, today) {
  return {
    total: entries.length,
    ransomware: filterEntries(entries, { ransomwareOnly: true }, today).length,
    recent: filterEntries(entries, { addedWithinDays: RECENT_DAYS }, today).length,
  };
}

// Tiles for the whole catalog (hero) and for the list on screen (results).
// Each tile is { value, label, tone? }; tone only picks an accent colour, the
// label always carries the meaning.
export function catalogTiles(catalog, today) {
  const s = countStats(catalog.entries, today);
  const tiles = [
    { value: formatCount(s.total), label: "exploited vulnerabilities in the catalog" },
    { value: formatCount(s.ransomware), label: "with ransomware use confirmed", tone: "danger" },
    { value: formatCount(s.recent), label: `added in the last ${RECENT_DAYS} days`, tone: "info" },
  ];
  const updated = formatDay(catalog.dateReleased);
  if (updated) tiles.push({ value: updated, label: "latest CISA update" });
  return tiles;
}

export function resultTiles(entries, today) {
  const s = countStats(entries, today);
  return [
    { value: formatCount(s.total), label: "to review" },
    { value: formatCount(s.ransomware), label: "ransomware use confirmed", tone: "danger" },
    { value: formatCount(s.recent), label: `added in the last ${RECENT_DAYS} days`, tone: "info" },
  ];
}
