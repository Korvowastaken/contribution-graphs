// A player's past year of contributions, read straight from their public contribution calendar on GitHub (the green
// squares on a profile), so a new contribution shows as soon as GitHub shows it. Used by the site's
// /api/contributions (api/contributions.js) and by the bot.
//
// If GitHub's page can't be read (it's down, or it has changed shape), the numbers come from
// github-contributions-api.jogruber.de instead: the same calendar, but kept for up to an hour, so they can lag.
//
// Also which repositories a player committed to, from the activity under the calendar on their profile (fetchActivity).

import { contributionsUrl } from "../js/config.js";

const calendarUrl = name => `https://github.com/users/${encodeURIComponent(name)}/contributions`;

// The days on the calendar page, oldest first: [{ date, count, level }]. Each day is a <td data-date id> whose count is
// in the <tool-tip for="that id">: "3 contributions on …", "1 contribution on …" or "No contributions on …".
export function parseCalendar(html) {
  const tips = new Map();
  for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) tips.set(m[1], m[2].trim());
  const days = [];
  for (const [td] of html.matchAll(/<td\b[^>]*\bdata-date="[^"]*"[^>]*>/g)) {
    const date = td.match(/\bdata-date="(\d{4}-\d\d-\d\d)"/)?.[1], id = td.match(/\bid="([^"]+)"/)?.[1];
    const tip = tips.get(id) ?? "", n = tip.match(/^([\d,]+) contributions?\b/);
    if (!date || (!n && !/^No contributions\b/.test(tip))) throw new Error(`Can't read the calendar's ${date ?? "days"}`);
    days.push({ date, count: n ? +n[1].replace(/,/g, "") : 0, level: +(td.match(/\bdata-level="(\d)"/)?.[1] ?? 0) });
  }
  // A year is 365 or 366 days, plus the rest of the first week; far fewer means the page isn't what it was
  if (days.length < 300) throw new Error("Can't find the contribution calendar");
  return days.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// GitHub gets this long before the service is asked instead, so a slow GitHub still leaves time for it
const GITHUB_MS = 8e3;

// { contributions: [{ date, count, level }], source: "github" or "service" }, or null for a user GitHub doesn't have.
// Throws when neither GitHub nor the service answers (or signal gives up first).
export async function fetchContributions(name, { signal } = {}) {
  try {
    const wait = AbortSignal.timeout(GITHUB_MS);
    const r = await fetch(calendarUrl(name), { signal: signal ? AbortSignal.any([signal, wait]) : wait, headers: { "user-agent": "contribution-graphs" } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub: HTTP ${r.status}`);
    return { contributions: parseCalendar(await r.text()), source: "github" };
  } catch (e) {
    if (signal?.aborted) throw e;
    const r = await fetch(contributionsUrl(name), { signal });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { contributions: (await r.json()).contributions, source: "service" };
  }
}

// The activity a profile shows for a span of days (GitHub's days, in UTC), as the profile page loads it
const activityUrl = (name, from, to) => {
  const user = encodeURIComponent(name);
  return `https://github.com/${user}?action=show&controller=profiles&tab=contributions&user_id=${user}&from=${from}&to=${to}`;
};
const number = s => +s.replace(/,/g, "");

// What the activity says: the public repositories committed to, with how many commits each, most first, and how many
// contributions went to private ones (GitHub never names those). Each repository is a link to its commits by the
// player, "/owner/repo/commits?author=…", reading "97 commits"; private work is one line, "159 contributions in
// private repositories". A span over a month's end lists each month apart, so they're added up.
export function parseActivity(html) {
  if (!html.includes("js-contribution-activity")) throw new Error("Can't find the contribution activity");
  const repos = new Map();
  for (const [, name, n] of html.matchAll(/href="\/([\w.-]+\/[\w.-]+)\/commits\?author=[^"]*"[^>]*>\s*([\d,]+) commits?\s*<\/a>/g))
    repos.set(name, (repos.get(name) ?? 0) + number(n));
  let hidden = 0;
  for (const [, n] of html.matchAll(/([\d,]+)\s+contributions?\s+in\s+private\s+repositor/g)) hidden += number(n);
  return {
    repos: [...repos].map(([name, commits]) => ({ name, commits })).sort((a, b) => b.commits - a.commits || (a.name < b.name ? -1 : 1)),
    private: hidden,
  };
}

// { repos: [{ name, commits }], private } from a player's profile, for the days from and to (both included), or null
// for a user GitHub doesn't have. Throws when GitHub doesn't answer or the page isn't what it was.
export async function fetchActivity(name, from, to = from, { signal } = {}) {
  const r = await fetch(activityUrl(name, from, to), { signal, headers: { "user-agent": "contribution-graphs", "x-requested-with": "XMLHttpRequest" } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub: HTTP ${r.status}`);
  return parseActivity(await r.text());
}
