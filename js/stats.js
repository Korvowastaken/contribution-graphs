import { state } from "./state.js";
import { localToday, fmt } from "./util.js";
import { freezeStreak } from "./streak.js";

// A day's points: 1 for any contribution, 2 from 2, 3 from 5, and at most 4 from 10 up. The cap means
// showing up every day of a week (7 points or more) beats one huge day (4), so spamming commits doesn't pay.
export const points = c => c >= 10 ? 4 : c >= 5 ? 3 : c >= 2 ? 2 : c >= 1 ? 1 : 0;

// The ways to keep score, picked at the top right of the page: what a day with c contributions is worth,
// the line shown under the Score by menu to say how it works, and how this year's chart under the calendar reads it
// (a daily average over 7 days, or for days, how many of the last 7 had any contribution)
export const METRICS = {
  contributions: { unit: "contributions", short: "contrib.", of: c => c, chart: "contributions a day, 7-day average",
    note: "Contributions: commits, pull requests, issues and reviews, as GitHub counts them." },
  points: { unit: "pts", short: "pts", of: points, chart: "points a day, 7-day average",
    note: "Points: a day with any contribution scores 1, with 2 or more 2, with 5 or more 3, and with 10 or more 4. One huge day can’t buy the week: showing up every day wins." },
  days: { unit: "days", short: "days", of: c => (c ? 1 : 0), chart: "days active out of the last 7",
    note: "Days: how many days each player made at least one contribution." },
};

// A player's streak, the way picked in the header: with freezes (see streak.js) or GitHub's strict days in a row.
// Either way today, in the viewer's own time zone, doesn't break it while it's still going.
export function streaks(s) {
  if (state.streak === "freezes") return freezeStreak(state.data.map(r => [r.date, r.counts[s]]), localToday());
  return strictStreak(s);
}

// Days in a row with at least one contribution, over everything loaded (the past year), whatever month is shown.
// An empty today is skipped.
function strictStreak(s) {
  const { data } = state;
  const today = localToday();
  let longest = 0, run = 0;
  data.forEach(r => { run = r.counts[s] ? run + 1 : 0; longest = Math.max(longest, run); });
  let i = data.length - 1, current = 0;
  while (i >= 0 && !data[i].counts[s] && data[i].date >= today) i--;
  while (i >= 0 && data[i].counts[s]) { current++; i--; }
  return { current, longest };
}

// Badges, earned over the past year (everything loaded): a streak of 30 days or more (kept the way picked in the
// header), a day of 50 or more contributions, and every month won (the top score of all the players, kept the way
// picked at the top right; only whole months count, so not the current one, nor one the data starts partway through). Shown on the calendar tabs.
export const BADGE_STREAK = 30, BADGE_DAY = 50;
export function badges(s) {
  const out = [], { data } = state, score = METRICS[state.metric].of;
  const { longest } = streaks(s);
  if (longest >= BADGE_STREAK) out.push({ icon: "streak", title: `A ${longest}-day streak this past year` });
  const best = data.reduce((m, r) => (r.counts[s] > m.counts[s] ? r : m), data[0]);
  if (best.counts[s] >= BADGE_DAY) out.push({ icon: "day", title: `${best.counts[s]} contributions in one day, ${fmt(best.date, { month: "short", day: "numeric" })}` });
  // Winning a month takes a rival: with only one player loaded there's nobody to beat (the same as champion() in
  // calendar.js, which crowns nobody then either)
  if (state.players.length < 2) return out;
  const thisMonth = localToday().slice(0, 7), months = new Map();
  for (const r of data) {
    const m = r.date.slice(0, 7);
    if (m >= thisMonth) continue;
    // The year's first month counts only if the data starts on its 1st; otherwise it's half a month
    if (!months.has(m)) { if (!r.date.endsWith("-01")) continue; months.set(m, r.counts.map(() => 0)); }
    r.counts.forEach((c, i) => (months.get(m)[i] += score(c)));
  }
  const won = [...months].filter(([, t]) => { const top = Math.max(...t); return top > 0 && t[s] === top && t.filter(v => v === top).length === 1; })
    .map(([m]) => fmt(m + "-01", { month: "short" }));
  if (won.length) out.push({ icon: "month", n: won.length, title: `Won ${won.length === 1 ? "a month" : won.length + " months"}: ${won.join(", ")}` });
  return out;
}
