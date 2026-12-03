// The game's numbers for the Telegram bot: everyone's contributions, streaks, weeks and records, and the messages
// built from them. Kept apart from when things are sent (hourly.mjs), so replies to commands can use the same.

import { PLAYERS, TIME_ZONE, TELEGRAM } from "../js/config.js";

// Dates are "YYYY-MM-DD", as GitHub gives them
const shift = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const dayBefore = d => shift(d, -1);
export const daysBefore = (d, n) => shift(d, -n);
// Weeks run Monday to Sunday, as on the calendar
export const weekStart = d => shift(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));
export const show = (d, o = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { ...o, timeZone: "UTC" });

// The date, hour and weekday right now in the group's time zone
export function now(at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(at).map(x => [x.type, x.value]));
  return { today: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}

// Everyone's past year, from the same public data as the site: [{ name, days: Map(date → count) }].
// Throws if anyone can't be loaded, so nothing is said from half the picture.
export async function load(tries = 3) {
  return Promise.all(PLAYERS.map(async name => {
    for (let attempt = 1; ; attempt++) {
      try {
        const r = await fetch(`https://github-contributions-api.jogruber.de/v4/${name}?y=last`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return { name, days: new Map((await r.json()).contributions.map(c => [c.date, c.count])) };
      } catch (e) {
        if (attempt >= tries) throw new Error(`${name}: ${e.message}`);
        await new Promise(r => setTimeout(r, 5000 * attempt));
      }
    }
  }));
}

const count = (p, d) => p.days.get(d) || 0;
// Days in a row with a contribution, ending on date
const run = (p, d) => { let n = 0; while (count(p, d)) { n++; d = dayBefore(d); } return n; };
// The current streak: today counts once there's something in, and doesn't break it until it's over
export const streak = (p, today) => run(p, count(p, today) ? today : dayBefore(today));
// Contributions from Monday of the week through the given day
export const week = (p, start, through) => { let s = 0; for (let d = start; d <= through; d = shift(d, 1)) s += count(p, d); return s; };
// The best day before the given date, over the year there's data for
export const bestBefore = (p, d) => Math.max(0, ...[...p.days].filter(([k]) => k < d).map(([, c]) => c));
// The longest streak in the year there's data for
const longest = p => { let best = 0, n = 0; for (const d of [...p.days.keys()].sort()) { n = count(p, d) ? n + 1 : 0; best = Math.max(best, n); } return best; };
// When GitHub's day starts, on the group's clock (its days run on UTC: 3:00 AM in UTC+3)
const githubDayStarts = () => new Date(Date.UTC(2000, 0, 1)).toLocaleTimeString("en-US", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });

export const html = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const b = name => `<b>${html(name)}</b>`;
// "@handle" pings them in the group (set in js/config.js); without one, the GitHub name
const ping = name => TELEGRAM[name] ? `@${TELEGRAM[name].replace(/^@/, "")}` : b(name);
const ranked = (rows, key) => [...rows].sort((x, y) => y[key] - x[key]);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Late in the day: who has nothing in yet, and the streak they'd lose. Null when everyone's in.
// Players GitHub has no today for yet are left out, since there's no telling.
export function reminder(players, today, hour) {
  const known = players.filter(p => p.days.has(today));
  const behind = known.filter(p => !count(p, today)), done = known.filter(p => count(p, today));
  if (!behind.length) return null;
  const lines = [`<b>${plural(24 - hour, "hour")} left today</b>`, ""];
  for (const p of behind) {
    const s = streak(p, today);
    lines.push(s >= 2 ? `${ping(p.name)}: nothing yet, your ${s}-day streak ends at midnight` : `${ping(p.name)}: nothing yet today`);
  }
  if (done.length) lines.push("", `Already in: ${done.map(p => `${html(p.name)} (${count(p, today)} today)`).join(", ")}`);
  return lines.join("\n");
}

// The last word of the day, around 11pm: how the day went, who took it, and a last call (with a ping) for anyone
// still on nothing. The morning scoreboard still has the final numbers, with anything done after this.
export function dayEnd(players, today) {
  const rows = ranked(players.filter(p => p.days.has(today)).map(p => ({ p, n: count(p, today) })), "n");
  if (!rows.length) return null;
  const [first, second] = rows;
  const lines = [`<b>Day's end</b>, ${show(today)}`, ...rows.map(r => `${html(r.p.name)}  ${r.n}`)];
  if (second && first.n && first.n !== second.n) lines.push("", `${b(first.p.name)} takes the day.`);
  const behind = rows.filter(r => !r.n);
  if (behind.length) lines.push("", ...behind.map(({ p }) => {
    const s = streak(p, today);
    return s >= 2 ? `${ping(p.name)}: under an hour left to keep your ${s}-day streak` : `${ping(p.name)}: under an hour left to get one in`;
  }));
  return lines.join("\n");
}

// The morning scoreboard: yesterday's counts, the streaks going, and any streak that ended yesterday
export function morning(players, today) {
  const y = dayBefore(today);
  const rows = ranked(players.map(p => ({ name: p.name, n: count(p, y), streak: streak(p, today) })), "n");
  const lines = [`<b>Yesterday</b>, ${show(y)}`, ...rows.map(r => `${html(r.name)}  ${r.n}`)];
  const going = ranked(rows.filter(r => r.streak), "streak");
  if (going.length) lines.push("", `Streaks: ${going.map(r => `${html(r.name)} ${r.streak}`).join(" · ")}`);
  for (const p of players) {
    const lost = count(p, y) ? 0 : run(p, dayBefore(y));
    if (lost >= 2) lines.push(`${b(p.name)}'s ${lost}-day streak ended.`);
  }
  return lines.join("\n");
}

// Monday morning: how last week ended, Monday to Sunday
export function weekResult(players, today) {
  const end = dayBefore(weekStart(today)), start = weekStart(end);
  const rows = ranked(players.map(p => ({ name: p.name, n: week(p, start, end) })), "n");
  const [first, second] = rows;
  const verdict = !first.n ? "Nobody contributed last week."
    : second && second.n === first.n ? `A tie at the top, ${first.n} each.`
    : `${b(first.name)} wins the week${second ? `, ${first.n} to ${second.n}` : ""}.`;
  return [`<b>Last week</b>, ${show(start, { month: "short", day: "numeric" })} to ${show(end, { month: "short", day: "numeric" })}`,
    verdict, "", ...rows.map((r, i) => `${i + 1}. ${html(r.name)}  ${r.n}`)].join("\n");
}

const MILESTONES = [7, 14, 30, 50, 100, 150, 200, 250, 300, 365];
// A record only counts once there's a real one to beat
const RECORD_FLOOR = 5;

// Things worth saying as they happen today, each with a key so it's said once: streak milestones and new records.
export function moments(players, today) {
  const out = [];
  for (const p of players) {
    const c = count(p, today);
    if (!c) continue;
    const s = streak(p, today);
    if (MILESTONES.includes(s)) out.push({ key: `streak:${p.name}:${s}:${today}`, text: `${b(p.name)} hit a ${s}-day streak` });
    const best = bestBefore(p, today);
    if (best >= RECORD_FLOOR && c > best)
      out.push({ key: `record:${p.name}:${today}`, text: `${b(p.name)} just broke their record: ${c} today, best before was ${best}` });
  }
  return out;
}

// This week's leader, or null while it's a tie or nobody has anything
export function leader(players, today) {
  const rows = ranked(players.map(p => ({ name: p.name, n: week(p, weekStart(today), today) })), "n");
  return rows[0].n && rows[0].n !== rows[1]?.n ? rows[0] : null;
}
export const passed = (now, before, players, today) => {
  const was = week(players.find(p => p.name === before), weekStart(today), today);
  return `${b(now.name)} just passed ${b(before)} for the week, ${now.n} to ${was}`;
};

// Replies to the commands typed in the group

// /today: what everyone has in so far
export function todayBoard(players, today) {
  if (!players.some(p => p.days.has(today))) return `<b>Today</b>, ${show(today)}\nGitHub shows today from ${githubDayStarts()}.`;
  const rows = ranked(players.map(p => ({ name: p.name, n: count(p, today) })), "n");
  return [`<b>Today so far</b>, ${show(today)}`, ...rows.map(r => r.n ? `${html(r.name)}  ${r.n}` : `${html(r.name)}  nothing yet`)].join("\n");
}

// /week: this week so far, Monday to today
export function weekBoard(players, today) {
  const start = weekStart(today);
  const rows = ranked(players.map(p => ({ name: p.name, n: week(p, start, today) })), "n");
  const [first, second] = rows;
  const verdict = !first.n ? "Nobody's on the board yet."
    : second && second.n === first.n ? `Tied at the top, ${first.n} each.`
    : `${b(first.name)} leads${second ? ` by ${first.n - second.n}` : ""}.`;
  return [`<b>This week</b>, ${show(start, { month: "short", day: "numeric" })} to ${show(today, { month: "short", day: "numeric" })}`,
    ...rows.map((r, i) => `${i + 1}. ${html(r.name)}  ${r.n}`), "", verdict].join("\n");
}

// /streaks: everyone's streak now and their longest in the past year
export function streakBoard(players, today) {
  const rows = ranked(players.map(p => ({ name: p.name, n: streak(p, today), best: longest(p) })), "n");
  return [`<b>Streaks</b>`, ...rows.map(r => `${html(r.name)}  ${plural(r.n, "day")}  (best ${r.best})`)].join("\n");
}
