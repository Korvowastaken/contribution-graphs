// /api/contributions?user=<GitHub username>: that player's past year, for the page (js/data.js), read from GitHub
// (bot/github.mjs). Vercel keeps each answer for a minute, so however many people have the page open, GitHub is
// asked about each player at most about once a minute, and a new contribution shows within a minute or two.
//
// Answers { contributions: [{ date, count, level }] }, the same shape as github-contributions-api.jogruber.de, or
// { error } with 400 for something that isn't a username, 404 for a user GitHub doesn't have, 502 when GitHub and the
// service both fail.

import { fetchContributions } from "../bot/github.mjs";
import { USERNAME } from "../js/config.js";

const reply = (body, status, cache) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": cache } });

export async function GET(request) {
  const name = new URL(request.url).searchParams.get("user") ?? "";
  if (!USERNAME.test(name)) return reply({ error: "Not a GitHub username" }, 400, "no-store");
  try {
    const data = await fetchContributions(name, { signal: AbortSignal.timeout(20e3) });
    if (!data) return reply({ error: "No such GitHub user" }, 404, "public, max-age=0, s-maxage=600");
    return reply({ contributions: data.contributions, source: data.source }, 200, "public, max-age=0, s-maxage=60, stale-while-revalidate=60");
  } catch (e) {
    console.error(e);
    return reply({ error: "Couldn't reach GitHub" }, 502, "no-store");
  }
}
