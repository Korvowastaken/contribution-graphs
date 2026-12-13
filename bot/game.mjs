// The game's numbers for the Telegram bot: everyone's contributions, streaks, weeks and records, and the messages
// built from them. Kept apart from when things are sent (hourly.mjs), so replies to commands can use the same.
// A player here is { name, tg, days }: their GitHub username, their Telegram username (or null) and their past year.

import { TIME_ZONE } from "../js/config.js";
import { fetchContributions } from "./github.mjs";
import { freezeStreak, THAW, THAW_DAYS } from "../js/streak.js";
import { shift, weekOf, githubDayStarts } from "../js/dates.js";

const dayBefore = d => shift(d, -1);
export const show = (d, o = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { ...o, timeZone: "UTC" });

// The date and hour right now in a chat's time zone
export function now(timeZone = TIME_ZONE, at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(at).map(x => [x.type, x.value]));
  return { today: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}

// One GitHub user's past year, from their contribution calendar on GitHub like the site's (bot/github.mjs):
// Map(date → count). Null for a user GitHub doesn't have; throws when the data can't be reached.
export async function fetchDays(name, tries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      const data = await fetchContributions(name);
      return data && new Map(data.contributions.map(c => [c.date, c.count]));
    } catch (e) {
      if (attempt >= tries) throw new Error(`${name}: ${e.message}`);
      await new Promise(r => setTimeout(r, 5000 * attempt));
    }
  }
}

const count = (p, d) => p.days.get(d) || 0;
// Days in a row with a contribution, ending on date
const run = (p, d) => { let n = 0; while (count(p, d)) { n++; d = dayBefore(d); } return n; };
// GitHub's streak: days in a row. Today counts once there's something in, and doesn't break it until it's over.
const strict = (p, today) => run(p, count(p, today) ? today : dayBefore(today));
// The streak with freezes, the house rule the site uses too (js/streak.js), as it stood on the given day
const ice = (p, today) => freezeStreak([...p.days].sort(([a], [b]) => (a < b ? -1 : 1)), today);
// The bot keeps streaks with freezes
export const streak = (p, today) => ice(p, today).current;
// Contributions from one day through another, both included
const total = (p, start, through) => { let s = 0; for (let d = start; d <= through; d = shift(d, 1)) s += count(p, d); return s; };
// The best day before the given date, over the year there's data for
const bestBefore = (p, d) => Math.max(0, ...[...p.days].filter(([k]) => k < d).map(([, c]) => c));

export const html = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const b = name => `<b>${html(name)}</b>`;
// "@handle" pings them in the chat (set with /addplayer or /iam); without one, the GitHub name
const ping = p => (p.tg ? `@${p.tg}` : b(p.name));
const ranked = (rows, key) => [...rows].sort((x, y) => y[key] - x[key]);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// The line saying how the top of a ranking stands: nobody on it, a tie, or the one ahead (who, top score, the next one)
const standing = ([first, second], { none, tie, ahead }) =>
  !first.n ? none : second && second.n === first.n ? tie(first.n) : ahead(b(first.name), first.n, second?.n);

// The shortest streak worth a message: a 1-day streak still freezes and thaws (and shows so on the site and in
// /streaks), but the reminders, the morning post and the news only talk about streaks of 2 days or more
const WORTH = 2;
const weekday = d => show(d, { weekday: "long" });
// When a frozen streak has to thaw by, in words
const thawBy = (f, today) => (f.by === today ? "by midnight" : `by ${weekday(f.by)}`);

// What's on the line tonight for someone, if anything, in the late-day messages. With nothing in yet: whether a miss
// would freeze their streak, break a frozen one, or end it. With some in but a frozen streak not thawed yet: how much
// more it needs. lastCall words it for the day's end, with under an hour to go.
function stake(p, today, lastCall) {
  const s = ice(p, today), c = count(p, today), who = ping(p);
  if (s.frozen && s.current >= WORTH) {
    const more = s.frozen.need - s.frozen.have;
    if (!c) return lastCall ? `${who}: under an hour left, or your frozen ${s.current}-day streak breaks`
      : `${who}: nothing yet, and your ${s.current}-day streak is frozen: missing today breaks it (${more} more to thaw)`;
    return `${who}: ${more} more ${thawBy(s.frozen, today)} to thaw your frozen ${s.current}-day streak`;
  }
  if (c) return null;
  if (s.current < WORTH) return lastCall ? `${who}: under an hour left to get one in` : `${who}: nothing yet today`;
  if (s.canFreeze) return lastCall ? `${who}: under an hour left, or your ${s.current}-day streak freezes`
    : `${who}: nothing yet. Miss today and your ${s.current}-day streak freezes`;
  return lastCall ? `${who}: under an hour left to keep your ${s.current}-day streak (this week's freeze is used)`
    : `${who}: nothing yet, your ${s.current}-day streak ends at midnight (this week's freeze is used)`;
}

// Late in the day: who has nothing in yet and what they'd lose, and anyone with a frozen streak still to thaw.
// Null when there's nothing to say. Players GitHub has no today for yet are left out, since there's no telling.
export function reminder(players, today, hour) {
  const known = players.filter(p => p.days.has(today));
  const lines = known.map(p => stake(p, today, false)).filter(Boolean);
  if (!lines.length) return null;
  const done = known.filter(p => count(p, today));
  if (done.length) lines.push("", `Already in: ${done.map(p => `${html(p.name)} (${count(p, today)} today)`).join(", ")}`);
  return [`<b>${plural(24 - hour, "hour")} left today</b>`, "", ...lines].join("\n");
}

// The last word of the day, around 11pm: how the day went, who took it, and a last call (with a ping) for anyone
// still on nothing or with a streak to thaw. The morning scoreboard still has the final numbers.
export function dayEnd(players, today) {
  const rows = ranked(players.filter(p => p.days.has(today)).map(p => ({ p, n: count(p, today) })), "n");
  if (!rows.length) return null;
  const [first, second] = rows;
  const lines = [`<b>Day's end</b>, ${show(today)}`, ...rows.map(r => `${html(r.p.name)}  ${r.n}`)];
  if (second && first.n && first.n !== second.n) lines.push("", `${b(first.p.name)} takes the day.`);
  const calls = rows.map(({ p }) => stake(p, today, true)).filter(Boolean);
  if (calls.length) lines.push("", ...calls);
  return lines.join("\n");
}

// The morning scoreboard: yesterday's counts, the streaks going, and any streak that ended yesterday
export function morning(players, today) {
  const y = dayBefore(today);
  const rows = ranked(players.map(p => ({ name: p.name, n: count(p, y), s: ice(p, today) })), "n");
  const lines = [`<b>Yesterday</b>, ${show(y)}`, ...rows.map(r => `${html(r.name)}  ${r.n}`)];
  const going = rows.filter(r => r.s.current).sort((a, c) => c.s.current - a.s.current);
  if (going.length) lines.push("", `Streaks: ${going.map(r => `${html(r.name)} ${r.s.current}${r.s.frozen ? " (frozen)" : ""}`).join(" · ")}`);
  // What yesterday did to each streak: froze it, or ended it, by a miss with this week's freeze used, or by a freeze
  // melting (another miss, or the thaw falling short). Told from the freezes themselves, not from the streak getting
  // shorter: a melted freeze's thaw days start a new streak that can be as long as the old one.
  for (const p of players) {
    const before = ice(p, y), now = ice(p, today);
    const melted = before.frozen && now.marks.get(before.frozen.day) === "melted";
    const missed = !before.frozen && !count(p, y) && !now.frozen && p.days.has(y);
    if (now.frozen?.day === y && now.current >= WORTH) {
      const more = now.frozen.need - now.frozen.have;
      lines.push(`${b(p.name)}'s ${now.current}-day streak froze. ${more} more contribution${more === 1 ? "" : "s"} ${thawBy(now.frozen, today)} thaws it.`);
    } else if ((melted || missed) && before.current >= WORTH) lines.push(`${b(p.name)}'s ${before.current}-day streak ended.`);
  }
  return lines.join("\n");
}

// Monday morning: how last week ended, Monday to Sunday
export function weekResult(players, today) {
  const end = dayBefore(weekOf(today)), start = weekOf(end);
  const rows = ranked(players.map(p => ({ name: p.name, n: total(p, start, end) })), "n");
  const verdict = standing(rows, {
    none: "Nobody contributed last week.",
    tie: n => `A tie at the top, ${n} each.`,
    ahead: (who, n, next) => `${who} wins the week${next !== undefined ? `, ${n} to ${next}` : ""}.`,
  });
  return [`<b>Last week</b>, ${show(start, { month: "short", day: "numeric" })} to ${show(end, { month: "short", day: "numeric" })}`,
    verdict, "", ...rows.map((r, i) => `${i + 1}. ${html(r.name)}  ${r.n}`)].join("\n");
}

// Months: everyone's contributions from the 1st through the given day, and how many days they were active
const monthOf = d => d.slice(0, 8) + "01";
const activeDays = (p, start, through) => { let n = 0; for (let d = start; d <= through; d = shift(d, 1)) n += count(p, d) ? 1 : 0; return n; };
const monthRows = (players, start, through) =>
  ranked(players.map(p => ({ name: p.name, n: total(p, start, through), days: activeDays(p, start, through) })), "n");
const monthLines = rows => rows.map((r, i) => `${i + 1}. ${html(r.name)}  ${r.n}  (${plural(r.days, "active day")})`);

// The 1st of the month, in the morning: last month's champion, by contributions. (The site's months-won crown follows its Score by
// setting, so with Points or Days picked it can name someone else.)
export function monthResult(players, today) {
  const end = dayBefore(monthOf(today)), start = monthOf(end), name = show(end, { month: "long" });
  const rows = monthRows(players, start, end);
  const verdict = standing(rows, {
    none: `Nobody contributed in ${name}.`,
    tie: n => `${name} ends in a tie, ${n} each.`,
    ahead: (who, n, next) => `${who} is ${name}'s champion${next !== undefined ? `, ${n} to ${next}` : ""}.`,
  });
  return [`<b>${name}</b>, the month's result`, verdict, "", ...monthLines(rows)].join("\n");
}

// /month: this month so far
export function monthBoard(players, today) {
  const rows = monthRows(players, monthOf(today), today);
  return [`<b>${show(today, { month: "long" })} so far</b>, to the ${show(today, { day: "numeric" })}${ordinal(+today.slice(8))}`,
    ...monthLines(rows), "", standing(rows, SO_FAR)].join("\n");
}
// Who leads a week or a month still going
const SO_FAR = {
  none: "Nobody's on the board yet.",
  tie: n => `Tied at the top, ${n} each.`,
  ahead: (who, n, next) => `${who} leads${next !== undefined ? ` by ${n - next}` : ""}.`,
};
const ordinal = n => (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

const MILESTONES = [7, 14, 30, 50, 100, 150, 200, 250, 300, 365];
// A record only counts once there's a real one to beat
const RECORD_FLOOR = 5;

// Things worth saying as they happen, each with a key so it's said once: a frozen streak thawing, streak milestones
// and new records. A milestone's key is the day the streak reached it, however that's found, so the two ways below
// can't both tell the same one.
export function moments(players, today) {
  const out = new Map();
  const say = (key, text) => out.has(key) || out.set(key, { key, text });
  const hit = (p, from, to, on) => MILESTONES.filter(m => from < m && m <= to).forEach(m => say(`streak:${p.name}:${m}:${on}`, `${b(p.name)} hit a ${m}-day streak`));
  for (const p of players) {
    const c = count(p, today), s = streak(p, today);
    // Thaws from today or yesterday, whether or not there's anything in today: one that came in late last night,
    // after the day's last run, is told the next morning. Each with the length it thawed to, and any milestone the
    // thaw jumped over (it can add two days at once).
    for (const t of ice(p, today).thaws)
      if (t.on >= dayBefore(today) && t.from >= WORTH) {
        say(`thaw:${p.name}:${t.day}`, `${b(p.name)} thawed their streak, back to ${t.to} days`);
        hit(p, t.from, t.to, t.on);
      }
    if (!c) continue;
    // Milestones passed today: only when the streak grew today, since a frozen streak stands still and mustn't
    // repeat one, and every one passed, not just the one it's on
    hit(p, ice(p, dayBefore(today)).current, s, today);
    const best = bestBefore(p, today);
    if (best >= RECORD_FLOOR && c > best)
      say(`record:${p.name}:${today}`, `${b(p.name)} just broke their record: ${c} today, best before was ${best}`);
  }
  return [...out.values()];
}

// This week's leader, or null while it's a tie or nobody has anything
export function leader(players, today) {
  const rows = ranked(players.map(p => ({ name: p.name, n: total(p, weekOf(today), today) })), "n");
  return rows[0].n && rows[0].n !== rows[1]?.n ? rows[0] : null;
}
export const passed = (now, before, players, today) => {
  const was = total(players.find(p => p.name === before), weekOf(today), today);
  return `${b(now.name)} just passed ${b(before)} for the week, ${now.n} to ${was}`;
};

// Replies to the commands typed in the group

// /today: what everyone has in so far
export function todayBoard(players, today, timeZone = TIME_ZONE) {
  if (!players.some(p => p.days.has(today))) return `<b>Today</b>, ${show(today)}\nGitHub shows today from ${githubDayStarts(timeZone, "en-US")}.`;
  const rows = ranked(players.map(p => ({ name: p.name, n: count(p, today) })), "n");
  return [`<b>Today so far</b>, ${show(today)}`, ...rows.map(r => r.n ? `${html(r.name)}  ${r.n}` : `${html(r.name)}  nothing yet`)].join("\n");
}

// /week: this week so far, Monday to today
export function weekBoard(players, today) {
  const start = weekOf(today);
  const rows = ranked(players.map(p => ({ name: p.name, n: total(p, start, today) })), "n");
  return [`<b>This week</b>, ${show(start, { month: "short", day: "numeric" })} to ${show(today, { month: "short", day: "numeric" })}`,
    ...rows.map((r, i) => `${i + 1}. ${html(r.name)}  ${r.n}`), "", standing(rows, SO_FAR)].join("\n");
}

// /vs: two players head to head this week, a line a day from Monday to today, then the week's totals, who's ahead,
// the days each took and their streaks. A day GitHub doesn't show yet (early in the morning) shows as a dash.
export function versus([x, y], today) {
  const start = weekOf(today), dates = [];
  for (let d = start; d <= today; d = shift(d, 1)) dates.push(d);
  // Names over 10 letters are cut, so the table fits a phone
  const cut = s => (s.length > 10 ? s.slice(0, 9) + "…" : s);
  const w = Math.max(4, cut(x.name).length, cut(y.name).length);
  const row = (label, a, c) => `${label.padEnd(5)} ${String(a).padStart(w)}  ${String(c).padStart(w)}`;
  const won = [0, 0, 0]; // x's days, y's days, days level (with something in)
  const table = [row("", cut(x.name), cut(y.name)), ...dates.map(d => {
    if (!x.days.has(d) && !y.days.has(d)) return row(show(d, { weekday: "short" }), "–", "–");
    const a = count(x, d), c = count(y, d);
    if (a || c) won[a > c ? 0 : c > a ? 1 : 2]++;
    return row(show(d, { weekday: "short" }), a, c);
  })];
  const [a, c] = [total(x, start, today), total(y, start, today)];
  table.push(row("Week", a, c));
  const verdict = !a && !c ? "Nothing in yet this week from either."
    : a === c ? `Level, ${a} each.` : `${b(a > c ? x.name : y.name)} leads by ${Math.abs(a - c)}.`;
  const streakOf = p => { const s = ice(p, today); return `${html(p.name)} ${s.current}${s.frozen ? " (frozen)" : ""}`; };
  return [
    `<b>${html(x.name)} vs ${html(y.name)}</b>, this week (${show(start, { month: "short", day: "numeric" })} to ${show(today, { month: "short", day: "numeric" })})`,
    `<pre>${html(table.join("\n"))}</pre>`,
    verdict,
    `Days won: ${html(x.name)} ${won[0]}, ${html(y.name)} ${won[1]}${won[2] ? `, ${won[2]} level` : ""}`,
    `Streaks: ${streakOf(x)} · ${streakOf(y)}`,
  ].join("\n");
}

// /streaks: everyone's streak with freezes (and where a frozen one stands), their best in the past year, and GitHub's
// own streak beside it
export function streakBoard(players, today) {
  const rows = players.map(p => ({ name: p.name, s: ice(p, today), gh: strict(p, today) })).sort((a, c) => c.s.current - a.s.current);
  return [`<b>Streaks</b>`, ...rows.map(({ name, s, gh }) => {
    const frozen = s.frozen ? `, frozen: ${s.frozen.have} of ${s.frozen.need} to thaw ${thawBy(s.frozen, today)}` : "";
    return `${html(name)}  ${plural(s.current, "day")}${frozen}  (best ${s.longest}, GitHub's ${gh})`;
  }), "", `<i>Miss a day and a streak freezes instead of breaking; ${THAW} contributions over the next ${THAW_DAYS} days thaws it. One freeze a week.</i>`].join("\n");
}
