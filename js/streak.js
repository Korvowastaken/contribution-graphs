// The streak with freezes, the house rule: miss a day and the streak freezes instead of breaking. Thaw it with
// THAW contributions over the THAW_DAYS days after the miss and it carries on (the missed day itself doesn't count);
// miss another day before then, or fall short, and it breaks as of the first miss. One freeze a week, Monday to
// Sunday. Plain functions on dates, with nothing of the page in them, so the Telegram bot uses the very same rule.

export const THAW = 20, THAW_DAYS = 2;

// Dates are "YYYY-MM-DD"
const shift = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const weekOf = d => shift(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));

// days: [[date, count]] oldest first, every day; today: the date the day isn't over on yet (an empty today is no miss).
// Returns the streak now and the longest, the freeze still waiting to thaw if there is one ({ day, by, have, need }),
// whether a miss today would freeze rather than break, and what became of each freeze (date → "thawed", "melted"
// or "frozen" while it still waits), for marking on the calendar, and each thaw: the day it froze, the day it thawed,
// and the streak's length before and after ({ day, on, from, to }), so the bot can tell of a thaw (and any milestone
// it jumps over) after the fact.
export function freezeStreak(days, today) {
  let run = 0, longest = 0, ice = null, used = null;
  const marks = new Map(), thaws = [];
  for (const [d, c] of days) {
    if (d > today) break;
    const over = d < today;
    if (ice) {
      ice.have += c;
      if (c) ice.days++;
      if (ice.have >= THAW) { thaws.push({ day: ice.day, on: d, from: run, to: run + ice.days }); run += ice.days; marks.set(ice.day, "thawed"); ice = null; }
      else if (over && (!c || d === ice.by)) { marks.set(ice.day, "melted"); run = c ? ice.days : 0; ice = null; }
    } else if (c) run++;
    else if (over) {
      if (run && weekOf(d) !== used) { ice = { day: d, by: shift(d, THAW_DAYS), have: 0, days: 0 }; used = weekOf(d); }
      else run = 0;
    }
    longest = Math.max(longest, run);
  }
  if (ice) marks.set(ice.day, "frozen");
  return {
    current: run, longest, marks, thaws,
    frozen: ice && { day: ice.day, by: ice.by, have: ice.have, need: THAW },
    canFreeze: !ice && run > 0 && weekOf(today) !== used,
  };
}
