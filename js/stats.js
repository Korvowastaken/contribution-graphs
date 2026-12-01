import { state } from "./state.js";
import { localToday } from "./util.js";

// Days in a row with at least one contribution, over everything loaded (the past year), whatever range is shown.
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
