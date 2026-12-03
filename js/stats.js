import { state } from "./state.js";
import { localToday } from "./util.js";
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
