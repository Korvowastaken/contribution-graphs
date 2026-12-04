import { contributionsUrl } from "./config.js";

// Past years, for the standings' Year menu. The page itself loads only the last 365 days (data.js); a year before
// this one is loaded when the standings are first ranked by year: each player's whole history in one request, kept
// in the browser, since a year that's over never changes. It's asked again only once the year turns.
//
// Each player's: { "2025": [a count per day, from Jan 1], "2024": [...], ... }, only years before this one, and only
// from the first year with any contribution.

const KEY = name => `history:${name.toLowerCase()}`;
const thisYear = () => new Date().getFullYear();
const kept = new Map(), asking = new Map(), failed = new Map(); // failed: when, so it's asked again only after a minute

function fromStore(name) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(name)));
    if (v && v.through === thisYear()) return v.years;
  } catch (e) {}
  return null;
}

async function fetchYears(name) {
  const r = await fetch(contributionsUrl(name, "all"));
  if (!r.ok) throw new Error(r.status);
  const j = await r.json(), now = thisYear(), years = {};
  for (const c of j.contributions) {
    const y = +c.date.slice(0, 4);
    if (y < now) (years[y] ??= []).push([c.date, c.count]);
  }
  // In date order, one count a day; a year before anything was done is left out
  const out = {};
  for (const [y, days] of Object.entries(years)) {
    if (!days.some(([, n]) => n)) continue;
    out[y] = days.sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, n]) => n);
  }
  try { localStorage.setItem(KEY(name), JSON.stringify({ through: now, years: out })); } catch (e) {}
  return out;
}

// The player's past years, from what's kept, or null while they're still being asked for (or couldn't be). What was
// kept before the year turned doesn't have the year just over, so it's asked for again.
const current = k => (kept.get(k)?.through === thisYear() ? kept.get(k).years : null);
export const yearsOf = name => current(name.toLowerCase());

// Makes sure everyone's past years are here or on the way; onLoaded runs when someone's arrive
export function loadHistory(names, onLoaded) {
  for (const name of names) {
    const k = name.toLowerCase();
    if (current(k) || asking.has(k) || Date.now() - (failed.get(k) ?? 0) < 60e3) continue;
    const stored = fromStore(name);
    if (stored) { kept.set(k, { through: thisYear(), years: stored }); continue; }
    asking.set(k, fetchYears(name)
      .then(years => kept.set(k, { through: thisYear(), years }), () => failed.set(k, Date.now()))
      .then(() => { asking.delete(k); onLoaded(); }));
  }
}

export const loadingHistory = () => asking.size > 0;
