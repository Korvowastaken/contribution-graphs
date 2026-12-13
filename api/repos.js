// /api/repos?user=<GitHub username>&date=<YYYY-MM-DD>: the public repositories that player committed to that day
// (GitHub's day, in UTC), with how many commits each, and how many contributions went to private ones, for the
// calendar's day details (js/calendar.js). Read from their GitHub profile (bot/github.mjs).
//
// Answers { repos: [{ name, commits }], private }, or { error } with 400 for a bad username or date, 404 for a user
// GitHub doesn't have, 502 when GitHub can't be read. Only what GitHub shows everyone: never a private repository's name.

import { fetchActivity } from "../bot/github.mjs";
import { USERNAME } from "../js/config.js";

const reply = (body, status, cache) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": cache } });

export async function GET(request) {
  const q = new URL(request.url).searchParams, name = q.get("user") ?? "", date = q.get("date") ?? "";
  if (!USERNAME.test(name)) return reply({ error: "Not a GitHub username" }, 400, "no-store");
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date))) return reply({ error: "Not a date" }, 400, "no-store");
  try {
    const activity = await fetchActivity(name, date, date, { signal: AbortSignal.timeout(15e3) });
    if (!activity) return reply({ error: "No such GitHub user" }, 404, "public, max-age=0, s-maxage=600");
    // A day that's over everywhere won't change; today and yesterday still can, so they're kept only a minute
    const settled = date < new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
    return reply(activity, 200, settled ? "public, max-age=3600, s-maxage=86400" : "public, max-age=0, s-maxage=60, stale-while-revalidate=60");
  } catch (e) {
    console.error(e);
    return reply({ error: "Couldn't read GitHub" }, 502, "no-store");
  }
}
