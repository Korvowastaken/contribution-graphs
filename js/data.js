import { contributionsUrl } from "./config.js";
import { USERS, state } from "./state.js";

// Fetches everyone's past year of contributions into state.data.
// Returns "loaded", "kept" (a refresh came back incomplete, so the last full set stays) or "failed" (nothing came back).
export async function load() {
  const results = await Promise.allSettled(USERS.map(u =>
    fetch(contributionsUrl(u.name), { cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })));
  const ok = results.map(r => r.status === "fulfilled");
  if (!ok.some(Boolean)) return "failed";
  // If someone already on the page fails on a refresh, keep the last full set rather than drop them from it
  if (state.data && ok.some((k, i) => !k && state.players.includes(USERS[i]))) return "kept";
  state.players = USERS.filter((_, i) => ok[i]);
  state.missing = USERS.filter((_, i) => !ok[i]).map(u => u.name);
  // Drop only days that haven't begun anywhere yet (the earliest time zone is UTC+14). Cutting at today in UTC
  // would hide a new day's contributions for anyone east of London until UTC caught up.
  const latest = new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10);
  const maps = results.filter(r => r.status === "fulfilled").map(r => new Map(r.value.contributions.map(c => [c.date, c.count])));
  const dates = [...new Set(maps.flatMap(m => [...m.keys()]))].filter(d => d <= latest).sort();
  state.data = dates.map(date => ({ date, counts: maps.map(m => m.get(date) || 0) }));
  state.byDate = new Map(state.data.map(r => [r.date, r]));
  return "loaded";
}
