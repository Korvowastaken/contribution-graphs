import { contributionsUrl } from "./config.js";
import { USERS, state } from "./state.js";

// A request that hasn't answered by then is given up on, so one that hangs (after the computer sleeps, say) can't hold
// up every refresh after it
const TIMEOUT_MS = 20e3;

// A player's past year. From the site's own /api/contributions (api/contributions.js), which reads GitHub and so is
// at most about a minute behind. Where that isn't there (a plain static server while working on the page) or doesn't
// answer, from the contribution service, which can be up to an hour behind. A 404 from the site itself means GitHub
// has no such user.
export async function fetchYear(name, init = {}) {
  try {
    const r = await fetch(`/api/contributions?user=${encodeURIComponent(name)}`, init);
    if (r.ok || (r.status === 404 && r.headers.get("content-type")?.includes("json"))) return r;
  } catch (e) {
    if (init.signal?.aborted) throw e;
  }
  return fetch(contributionsUrl(name), init);
}

// Fetches everyone's past year of contributions into state.data.
// Returns "loaded", or "failed" when nothing came back.
export async function load() {
  const results = await Promise.allSettled(USERS.map(u =>
    fetchYear(u.name, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })));
  const ok = results.map(r => r.status === "fulfilled");
  if (!ok.some(Boolean)) return "failed";
  // Everyone whose numbers came back gets the new ones. Someone already on the page whose request failed this time
  // keeps the numbers they had (and the page says so), rather than hold everyone else's back.
  const before = new Map(state.data ? state.players.map((u, s) => [u, new Map(state.data.map(r => [r.date, r.counts[s]]))]) : []);
  const all = USERS.map((u, i) => (ok[i] ? new Map(results[i].value.contributions.map(c => [c.date, c.count])) : before.get(u) ?? null));
  state.players = USERS.filter((_, i) => all[i]);
  state.missing = USERS.filter((_, i) => !all[i]).map(u => u.name);
  state.stale = USERS.filter((_, i) => !ok[i] && all[i]).map(u => u.name);
  // Drop only days that haven't begun anywhere yet (the earliest time zone is UTC+14). Cutting at today in UTC
  // would hide a new day's contributions for anyone east of London until UTC caught up.
  const latest = new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10);
  const maps = all.filter(Boolean);
  const dates = [...new Set(maps.flatMap(m => [...m.keys()]))].filter(d => d <= latest).sort();
  state.data = dates.map(date => ({ date, counts: maps.map(m => m.get(date) || 0) }));
  state.byDate = new Map(state.data.map(r => [r.date, r]));
  return "loaded";
}
