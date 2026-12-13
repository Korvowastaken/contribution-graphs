// The Telegram bot's hourly run (.github/workflows/telegram.yml). Each hour it goes through every chat with players
// (added there with /addplayer) and posts whatever is due, on that chat's own clock (/timezone):
//
//   9am      the morning scoreboard (yesterday, the streaks, any streak that froze or ended); on Mondays last week's
//            result first, and on the 1st last month's champion
//   6pm      a reminder for anyone with nothing in yet, when the site starts showing "at risk"
//   11pm     the day's end: how the day went, and a last call for anyone still on nothing
//   8am-11pm a frozen streak thawing, streak milestones, new records, and someone taking the lead for the week, as they
//            happen (a thaw late at night is told the next morning); and any match (/vs) nobody accepted in time is
//            called off
//   9am      too: a line in the scoreboard for each match going, and the result of any that ended yesterday
//
// It remembers what it has sent in each chat (bot/store.mjs), so a run that comes late still sends what's due, and
// nothing goes out twice.
//
//   node bot/hourly.mjs                            the hourly run, for every chat
//   node bot/hourly.mjs --send reminder            send one message now, whatever the time: reminder, dayend, morning,
//                                                  week or month
//   node bot/hourly.mjs --chat -100123 ...         only that chat
//   node bot/hourly.mjs --dry-run ...              print instead of sending, and don't save what was sent
//   node bot/hourly.mjs --chats                    list the chats the bot has heard from lately
//
// Needs TELEGRAM_BOT_TOKEN, and the database's UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.

import { RISK_HOURS } from "../js/config.js";
import { now, fetchDays, withRepos, reminder, dayEnd, morning, weekResult, monthResult, moments, leader, passed, matchNews } from "./game.mjs";
import { shift, weekOf } from "../js/dates.js";
import { send, chats as recentChats } from "./telegram.mjs";
import { store } from "./store.mjs";
import { withPrivate } from "./private.mjs";

const MORNING = 9, MORNING_UNTIL = 12;            // a scoreboard that missed the morning isn't sent late in the day
const DAY_END = 23;
const EVENING = [24 - RISK_HOURS, DAY_END];          // the reminder at 6pm, the day's end at 11pm
const AWAKE = [8, 23];                              // the hours news can go out
const MESSAGES = { reminder, dayend: dayEnd, morning, week: weekResult, month: monthResult };

const argv = process.argv.slice(2);
const option = flag => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : null);
const dry = argv.includes("--dry-run");
const force = option("--send"), only = option("--chat");

if (argv.includes("--chats")) {
  const list = await recentChats();
  if (!list.length) console.log("No chats yet. In the group, send /start@<the bot's username>, then run this again.");
  for (const c of list) console.log(`${c.id}\t${c.type}\t${c.title ?? c.username ?? ""}`);
  process.exit();
}
if (force && !MESSAGES[force]) throw new Error(`--send takes ${Object.keys(MESSAGES).join(", ")}, not ${force}`);

// Every chat's players, and each GitHub user's past year, fetched once however many chats they're in
const chats = await Promise.all((only ? [only] : await store.chats()).map(async id =>
  ({ id, list: await store.players(id), tz: await store.timeZone(id) })));
const names = [...new Map(chats.flatMap(c => c.list).map(p => [p.name.toLowerCase(), p.name])).values()];
const years = new Map();
await Promise.all(names.map(async name => {
  try { years.set(name.toLowerCase(), (await fetchDays(name)) ?? new Map()); }
  catch (e) { console.error(`Couldn't load ${e.message}`); }
}));
console.log(`${chats.length} chats, ${names.length} players, ${years.size} loaded`);

let failed = false;
for (const chat of chats) {
  try { await run(chat); }
  catch (e) {
    if (e.migrateTo) { await store.move(chat.id, e.migrateTo); console.log(`${chat.id} is now ${e.migrateTo}; moved it over`); }
    else if (e.gone) { await store.forget(chat.id); console.log(`${chat.id}: the bot isn't in this chat any more; forgot it`); }
    else { console.error(`${chat.id}:`, e); failed = true; }
  }
}
if (failed) process.exitCode = 1;

async function run({ id, list, tz }) {
  if (!list.length) return;
  // Nothing is said from half the picture: a chat waits while anyone's numbers can't be loaded
  const missing = list.filter(p => !years.has(p.name.toLowerCase()));
  if (missing.length) return console.log(`${id}: skipped, couldn't load ${missing.map(p => p.name).join(", ")}`);
  const players = list.map(p => ({ ...p, days: years.get(p.name.toLowerCase()) }));
  const { today, hour } = now(tz);
  console.log(`${id}: ${today} ${hour}:00 ${tz}, ${list.length} players`);
  const post = async text => {
    if (!text) return;
    console.log(`${dry ? "Would send" : "Sending"}:\n${text}\n`);
    if (!dry) await send(text, id);
  };

  // The players with where their day went, for the day's end: public repositories, and private ones if this chat
  // was allowed them
  const withWork = async () => withPrivate(await withRepos(players, today), id, today, store);

  if (force) {
    const text = MESSAGES[force](force === "dayend" ? await withWork() : players, today, hour);
    if (!text) console.log("Nothing to say: everyone's in today");
    return post(text);
  }

  const state = await store.state(id);
  // Saved after every message, so a failure part way through doesn't repeat what already went out
  const save = () => (dry ? null : store.saveState(id, state));

  // Matches (bot/matches.mjs): the ones posted about are taken off the list once the posts are out. The list is read
  // again just before saving, so a match started in the meantime isn't lost.
  const games = async isMorning => matchNews((await store.matches(id)).list, players, today, { morning: isMorning });
  const drop = async done => {
    if (!done.length || dry) return;
    const fresh = await store.matches(id);
    await store.saveMatches(id, { ...fresh, list: fresh.list.filter(m => !done.includes(m.id)) });
  };
  if (hour >= AWAKE[0] && hour <= AWAKE[1]) {
    const offs = await games(false);
    for (const text of offs.posts) await post(text);
    await drop(offs.done);
  }

  // The morning scoreboard, and before it how last month ended (on the 1st) and last week (on Mondays), and how any
  // match that ended yesterday came out; the scoreboard has a line for each match going
  if (state.morning !== today && hour >= MORNING) {
    if (hour < MORNING_UNTIL) {
      if (today.endsWith("-01")) await post(monthResult(players, today));
      if (weekOf(today) === today) await post(weekResult(players, today));
      const m = await games(true);
      for (const text of m.posts) await post(text);
      await post([morning(players, today), ...(m.lines.length ? ["", ...m.lines] : [])].join("\n"));
      await drop(m.done);
    }
    state.morning = today;
    await save();
  }

  // The evening: the reminder, then the day's end. Only the latest that's due goes out, once, so a run that comes
  // late doesn't send both.
  const slot = EVENING.filter(h => hour >= h).at(-1);
  if (slot !== undefined) {
    if (state.reminded?.date !== today) state.reminded = { date: today, hours: [] };
    if (!state.reminded.hours.includes(slot)) {
      await post(slot === DAY_END ? dayEnd(await withWork(), today) : reminder(players, today, hour));
      state.reminded.hours = EVENING.filter(h => h <= slot);
      await save();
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
  await save();
}
