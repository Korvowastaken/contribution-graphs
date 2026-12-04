// The Telegram bot's hourly run (.github/workflows/telegram.yml). Each hour it posts to the group whatever is due:
//
//   9am      the morning scoreboard (yesterday, the streaks, any streak that froze or ended); on Mondays last week's
//            result first, and on the 1st last month's champion
//   6pm      a reminder for anyone with nothing in yet, when the site starts showing "at risk"
//   11pm     the day's end: how the day went, and a last call for anyone still on nothing
//   8am-11pm a frozen streak thawing, streak milestones, new records, and someone taking the lead for the week, as they
//            happen (a thaw late at night is told the next morning)
//
// It remembers what it has sent in a small state file (kept between runs by the workflow), so a run that comes late
// still sends what's due, and nothing goes out twice.
//
//   node bot/hourly.mjs                    the hourly run
//   node bot/hourly.mjs --send reminder    send one message now, whatever the time: reminder, dayend, morning, week or month
//   node bot/hourly.mjs --dry-run          print instead of sending, and don't save the state
//   node bot/hourly.mjs --chats            list the chats the bot is in, to find the group's ID
//
// Needs TELEGRAM_BOT_TOKEN (from @BotFather) and, except for --chats, TELEGRAM_CHAT_ID.

import { readFileSync, writeFileSync } from "node:fs";
import { RISK_HOURS } from "../js/config.js";
import { now, load, reminder, dayEnd, morning, weekResult, monthResult, moments, leader, passed } from "./game.mjs";
import { shift, weekOf } from "../js/dates.js";
import { send, chats } from "./telegram.mjs";

const MORNING = 9, MORNING_UNTIL = 12;            // a scoreboard that missed the morning isn't sent late in the day
const DAY_END = 23;
const EVENING = [24 - RISK_HOURS, DAY_END];          // the reminder at 6pm, the day's end at 11pm
const AWAKE = [8, 23];                              // the hours news can go out
const STATE = process.env.BOT_STATE || ".bot-state.json";

const argv = process.argv.slice(2);
const dry = argv.includes("--dry-run");
const force = argv.includes("--send") ? argv[argv.indexOf("--send") + 1] : null;

if (argv.includes("--chats")) {
  const list = await chats();
  if (!list.length) console.log("No chats yet. In the group, send /start@<the bot's username>, then run this again.");
  for (const c of list) console.log(`${c.id}\t${c.type}\t${c.title ?? c.username ?? ""}`);
  process.exit();
}

const post = async text => {
  if (!text) return;
  console.log(`${dry ? "Would send" : "Sending"}:\n${text}\n`);
  if (!dry) await send(text);
};

const { today, hour } = now();
const players = await load();

if (force) {
  const make = { reminder: () => reminder(players, today, hour), dayend: () => dayEnd(players, today), morning: () => morning(players, today), week: () => weekResult(players, today), month: () => monthResult(players, today) }[force];
  if (!make) throw new Error(`--send takes reminder, dayend, morning, week or month, not ${force}`);
  const text = make();
  if (!text) console.log("Nothing to say: everyone's in today");
  await post(text);
  process.exit();
}

let state = {};
try { state = JSON.parse(readFileSync(STATE, "utf8")); } catch { console.log("No saved state, starting fresh"); }
// Saved after every message, so a failure part way through doesn't repeat what already went out
const save = () => { if (!dry) writeFileSync(STATE, JSON.stringify(state, null, 1)); };

console.log(`${today} ${hour}:00`);

// The morning scoreboard, and before it how last month ended (on the 1st) and last week (on Mondays)
if (state.morning !== today && hour >= MORNING) {
  if (hour < MORNING_UNTIL) {
    if (today.endsWith("-01")) await post(monthResult(players, today));
    if (weekOf(today) === today) await post(weekResult(players, today));
    await post(morning(players, today));
  }
  state.morning = today;
  save();
}

// The evening: the reminder, then the day's end. Only the latest that's due goes out, once, so a run that comes late
// doesn't send both.
const slot = EVENING.filter(h => hour >= h).at(-1);
if (slot !== undefined) {
  if (state.reminded?.date !== today) state.reminded = { date: today, hours: [] };
  if (!state.reminded.hours.includes(slot)) {
    await post(slot === DAY_END ? dayEnd(players, today) : reminder(players, today, hour));
    state.reminded.hours = EVENING.filter(h => h <= slot);
    save();
  }
}

// Milestones, records and the lead, while people are awake. Outside those hours they wait: whatever is still true
// in the morning goes out then.
state.said ??= {};
if (hour >= AWAKE[0] && hour <= AWAKE[1]) {
  // All in one message, so it buzzes once
  const news = moments(players, today).filter(m => !state.said[m.key]);
  const top = leader(players, today), start = weekOf(today);
  if (state.lead?.week !== start) state.lead = { week: start, name: top?.name ?? null };
  else if (top && top.name !== state.lead.name) {
    if (state.lead.name && players.some(p => p.name === state.lead.name)) news.push({ text: passed(top, state.lead.name, players, today) });
    state.lead.name = top.name;
  }
  await post(news.map(m => m.text).join("\n"));
  for (const m of news) if (m.key) state.said[m.key] = today;
}

// Forget what was said more than two weeks ago
const old = shift(today, -14);
for (const [k, d] of Object.entries(state.said)) if (d < old) delete state.said[k];
save();
