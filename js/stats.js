import { state } from "./state.js";
import { localToday } from "./util.js";

// A day's points: 1 for any contribution, 2 from 2, 3 from 5, and at most 4 from 10 up. The cap means
// showing up every day of a week (7 points or more) beats one huge day (4), so spamming commits doesn't pay.
export const points = c => c >= 10 ? 4 : c >= 5 ? 3 : c >= 2 ? 2 : c >= 1 ? 1 : 0;

// The ways to keep score, picked at the top right of the page: what a day with c contributions is worth,
// and the line shown under the switch to say how it works
export const METRICS = {
  contributions: { unit: "contributions", short: "contrib.", of: c => c,
    note: "Contributions: commits, pull requests, issues and reviews, as GitHub counts them." },
  points: { unit: "pts", short: "pts", of: points,
    note: "Points: a day with any contribution scores 1, with 2 or more 2, with 5 or more 3, and with 10 or more 4. One huge day can’t buy the week: showing up every day wins." },
  days: { unit: "days", short: "days", of: c => (c ? 1 : 0),
    note: "Days: how many days each player made at least one contribution." },
};

// Days in a row with at least one contribution, over everything loaded (the past year), whatever month is shown.
// Today, in the viewer's own time zone, doesn't break a streak while it's still going: an empty today is skipped.
export function streaks(s) {
  const { data } = state;
  const today = localToday();
  let longest = 0, run = 0;
  data.forEach(r => { run = r.counts[s] ? run + 1 : 0; longest = Math.max(longest, run); });
  let i = data.length - 1, current = 0;
  while (i >= 0 && !data[i].counts[s] && data[i].date >= today) i--;
  while (i >= 0 && data[i].counts[s]) { current++; i--; }
  return { current, longest };
}
