// Which public repositories a player committed to on a day, for the selected day's details under the calendar
// (day.js), from the site's /api/repos (api/repos.js), which reads their GitHub profile. Asked for only once the
// details are open, and kept: a day that's over for a while, for good; today and yesterday, which can still change, for
// a couple of minutes. Served without Vercel (a plain static server) there's no /api, so the details say they couldn't
// load.

const kept = new Map(); // "name|date" → { at, data: { repos, private } or null until loaded, loading, failed }
const FRESH_MS = 2 * 60e3;

const key = (name, date) => `${name.toLowerCase()}|${date}`;
// A day GitHub may still add to: today or yesterday in UTC, GitHub's days
const recent = date => date >= new Date(Date.now() - 864e5).toISOString().slice(0, 10);

// How a player's day stands: { data: { repos: [{ name, commits }], private } once loaded (else null), loading, failed },
// or undefined before it's been asked for
export const reposFor = (name, date) => kept.get(key(name, date));

// Makes sure the player's day is here or on the way; onLoaded runs when it arrives
export function loadRepos(name, date, onLoaded) {
  const k = key(name, date), had = kept.get(k);
  if (had && (had.loading || (!recent(date) && !had.failed) || Date.now() - had.at < FRESH_MS)) return;
  const entry = { at: Date.now(), data: had?.data ?? null, loading: true, failed: false };
  kept.set(k, entry);
  fetch(`/api/repos?user=${encodeURIComponent(name)}&date=${date}`, { signal: AbortSignal.timeout(20e3) })
    .then(r => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : Promise.reject(new Error(r.status))))
    .then(data => { entry.data = data; }, () => { entry.failed = true; })
    .finally(() => { entry.loading = false; entry.at = Date.now(); onLoaded(); });
}

// The day's repositories in a few words each: the name without the player's own account in front of it, and the
// commits; then how much went to private ones. At most three repositories, then how many more. Shared with the bot
// (bot/game.mjs), which puts a space rather than a dot between a name and its commits, and which can also have
// private repositories by name (marked private: true, only in the chats the player allowed; see bot/private.mjs).
export function reposLines(player, { repos, private: hidden }, between = " · ") {
  const shown = repos.slice(0, 3).map(r => {
    const [owner, repo] = r.name.split("/");
    return `${owner.toLowerCase() === player.toLowerCase() ? repo : r.name}${r.private ? " (private)" : ""}${between}${r.commits}`;
  });
  if (repos.length > 3) shown.push(`${repos.length - 3} more`);
  if (hidden) shown.push(`${hidden} ${repos.some(r => r.private) ? "more " : ""}private`);
  return shown;
}
