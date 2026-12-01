import { state } from "./state.js";
import { fmt } from "./util.js";

// The span of days on show: a calendar week (Monday to Sunday) or month, `offset` steps back from the current one,
// or the past 365 days. Weeks and months follow the viewer's own calendar.
const pad = v => String(v).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function periodOf(kind, offset) {
  const { data } = state;
  if (kind === "year") {
    const dates = data.slice(-365).map(r => r.date);
    return { kind, offset: 0, dates, start: dates[0], end: dates.at(-1), name: "Past 365 days",
      phrase: "in the last 365 days", current: true };
  }
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const first = kind === "week"
    ? addDays(today, -((today.getDay() + 6) % 7) - 7 * offset)
    : new Date(today.getFullYear(), today.getMonth() - offset, 1);
  const last = kind === "week" ? addDays(first, 6) : new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const dates = [];
  for (let d = first; d <= last; d = addDays(d, 1)) dates.push(iso(d));
  const start = dates[0], end = dates.at(-1), span = `${fmt(start)} – ${fmt(end)}`;
  if (kind === "week") {
    const name = offset === 0 ? `This week · ${span}` : offset === 1 ? `Last week · ${span}` : span;
    const phrase = offset === 0 ? `this week so far, ${span}` : offset === 1 ? `last week, ${span}` : `from ${fmt(start)} to ${fmt(end)}`;
    return { kind, offset, dates, start, end, name, phrase, current: offset === 0 };
  }
  const month = first.toLocaleDateString("en-US", { month: "long", ...(first.getFullYear() !== today.getFullYear() && { year: "numeric" }) });
  return { kind, offset, dates, start, end, name: month, phrase: `in ${month}${offset === 0 ? " so far" : ""}`, current: offset === 0 };
}

// The loaded days that fall in the period
export const rowsIn = p => state.data.filter(r => r.date >= p.start && r.date <= p.end);

// Stepping back is allowed while the earlier period still overlaps the loaded year
export const canGoBack = p => p.kind !== "year" && periodOf(p.kind, p.offset + 1).end >= state.data[0].date;
