// Answers the commands people type to the bot. Telegram sends each message to api/telegram.js, which hands it here.
// Each chat keeps its own players (added with /addplayer) and its own time zone, in the database (store.mjs).

import { USERNAME, SITE } from "../js/config.js";
import { now, fetchDays, html, todayBoard, weekBoard, monthBoard, streakBoard, morning, weekResult, monthResult, withRepos } from "./game.mjs";
import { MATCH_COMMANDS } from "./matches.mjs";
import { privateCommand, withPrivate } from "./private.mjs";
import { send, me } from "./telegram.mjs";
import { store as database, configured } from "./store.mjs";

// The most players a chat can have: each one is a request to the contribution data, which limits how often it's asked
export const MAX_PLAYERS = 15;

// "@octocat" or a github.com link → "octocat"
const clean = s => s.trim().replace(/^@/, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/.*$/, "");
// A Telegram username: 5 to 32 letters, digits and underscores
const TG = /^@?([a-z\d_]{5,32})$/i;
const b = name => `<b>${html(name)}</b>`;
const by = from => html(from?.first_name || from?.username || "Someone");
const same = (a, c) => a.toLowerCase() === c.toLowerCase();
const pageFor = list => `${SITE}/?players=${list.map(p => p.name).join(",")}`;
const NO_PLAYERS = "No players in this chat yet. Add yourself with /iam <i>your GitHub username</i>, or anyone with /addplayer <i>username</i>.";

// Who's playing here, and their page
function roster(list) {
  if (!list.length) return NO_PLAYERS;
  return [`<b>Players</b>`, ...list.map((p, i) => `${i + 1}. ${html(p.name)}${p.tg ? `  @${p.tg}` : ""}`),
    "", `<a href="${pageFor(list)}">See them on the calendar</a>`].join("\n");
}

// /addplayer octocat [@octo]: adds a GitHub user to this chat, checking GitHub has them; for one already in, a
// Telegram username updates who to ping. tg, when given, is the Telegram username to use (for /iam).
async function addPlayer({ chat, args, from, store, days }, tg) {
  if (!args[0]) return "Who? /addplayer <i>GitHub username</i>, and their Telegram username to ping them: /addplayer octocat @octo";
  const name = clean(args[0]);
  if (!USERNAME.test(name)) return `${html(args[0])} isn't a GitHub username: letters, numbers and single hyphens, up to 39 characters.`;
  if (tg === undefined && args[1]) {
    const m = args[1].match(TG);
    if (!m) return `${html(args[1])} isn't a Telegram username: 5 to 32 letters, numbers and underscores.`;
    tg = m[1];
  }
  const list = await store.players(chat), already = list.find(p => same(p.name, name));
  if (already) {
    if (tg === undefined || tg === already.tg) return `${b(already.name)} is already playing.`;
    await store.addPlayer(chat, already.name, tg);
    return `${b(already.name)} now gets pinged as @${tg}.`;
  }
  if (list.length >= MAX_PLAYERS) return `This chat has ${MAX_PLAYERS} players, the most it can have. Take someone out first with /removeplayer.`;
  let found;
  try { found = await days(name); } catch (e) { return "Couldn't check that name just now: the contribution data didn't answer. Try again in a minute."; }
  if (found === null) return `There's no GitHub user called ${b(name)}.`;
  await store.addPlayer(chat, name, tg ?? null);
  return `${by(from)} added ${b(name)}${tg ? `, pinged as @${tg}` : ""}.\n\n${roster(await store.players(chat))}`;
}

// /iam octocat: adds the sender as that GitHub user, or links them to that player, so reminders ping them
function iam(ctx) {
  if (!ctx.from?.username) return "Set a Telegram username first (Settings > Username), so the bot can ping you. Or just /addplayer <i>your GitHub username</i>.";
  if (!ctx.args[0]) return "Which GitHub user are you? /iam <i>your GitHub username</i>";
  return addPlayer(ctx, ctx.from.username);
}

async function removePlayer({ chat, args, from, store }) {
  if (!args[0]) return "Who? /removeplayer <i>GitHub username</i>";
  const name = clean(args[0]), p = (await store.players(chat)).find(q => same(q.name, name));
  if (!p) return `${b(name)} isn't playing here. /players lists who is.`;
  await store.removePlayer(chat, p.name);
  return `${by(from)} took ${b(p.name)} out.\n\n${roster(await store.players(chat))}`;
}

// /timezone: the chat's time zone, or /timezone Europe/Berlin to change it
async function timezone({ chat, args, store }) {
  const clock = tz => new Date().toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const when = "the scoreboard at 9am, the reminder at 6pm and the day's end at 11pm";
  if (!args[0]) {
    const tz = await store.timeZone(chat);
    return `This chat's days run on ${tz} time (${clock(tz)} there now): ${when}. To change it: /timezone <i>zone</i>, such as /timezone Europe/Berlin or /timezone America/New_York.`;
  }
  let tz;
  try { tz = new Intl.DateTimeFormat("en-US", { timeZone: args[0] }).resolvedOptions().timeZone; }
  catch (e) { return `${html(args[0])} isn't a time zone I know. Try one like Europe/Berlin, Asia/Tokyo or America/New_York.`; }
  await store.setTimeZone(chat, tz);
  return `This chat's days now run on ${tz} time, where it's ${clock(tz)}: ${when}.`;
}

async function site({ chat, store }) {
  const list = await store.players(chat);
  return list.length ? `<a href="${pageFor(list)}">This chat's players on the calendar</a>` : NO_PLAYERS;
}

// The commands, with how to use them and what they're for (also Telegram's command menu, in this order). The
// scoreboards answer from the chat's players; the rest set the chat up.
const BOARDS = {
  today: ["", "Who has what in today, and in which repositories", todayBoard],
  week: ["", "This week so far, Monday to today", weekBoard],
  month: ["", "This month so far", monthBoard],
  streaks: ["", "Everyone's streak, frozen or not, and their best", streakBoard],
  yesterday: ["", "Yesterday's scoreboard", morning],
  lastweek: ["", "How last week ended", weekResult],
  lastmonth: ["", "Last month's champion", monthResult],
};
const SETUP = {
  players: ["", "Who's playing in this chat", ({ chat, store }) => store.players(chat).then(roster)],
  iam: ["<github>", "Join as your GitHub username, and get pinged", iam],
  addplayer: ["<github> [@telegram]", "Add a GitHub user, with their Telegram username to ping them", addPlayer],
  removeplayer: ["<github>", "Take a player out", removePlayer],
  timezone: ["[zone]", "This chat's time zone, or change it", timezone],
  site: ["", "This chat's players on the calendar page", site],
  private: ["[off]", "Show your private repositories' names in this chat only, or stop", privateCommand],
};
export const COMMANDS = { ...SETUP, ...BOARDS, ...MATCH_COMMANDS, help: ["", "What the bot does"] };

const line = ([c, [usage, about]]) => `/${c}${usage ? ` ${html(usage)}` : ""}  ${about}`;
export const help = () => [
  "<b>Contribution calendar</b>, the GitHub race",
  "",
  "Each chat has its own players. Join with /iam <i>your GitHub username</i>.",
  "",
  ...Object.entries(SETUP).map(line),
  "",
  ...Object.entries(BOARDS).map(line),
  "",
  "<b>Matches</b>: race anyone here over the days you pick, by contributions. Everyone challenged has a day to /accept.",
  ...Object.entries(MATCH_COMMANDS).map(line),
  "",
  "Every day at 9am: yesterday's scoreboard and how each match stands (on Mondays, who won the week; on the 1st, last month's champion; and the result of any match that just ended). At 6pm: a reminder for anyone with nothing in yet. At 11pm: how the day went and which repositories it went to, with a last call. And news as it happens: a frozen streak thawing, streak milestones, records, a new leader for the week.",
  "",
  SITE,
].join("\n");

// Each GitHub user's year, reused for a minute while the function stays warm, so a burst of commands doesn't hit the
// contribution data's rate limit
const cache = new Map();
async function cachedDays(name) {
  const k = name.toLowerCase(), hit = cache.get(k);
  if (hit && Date.now() - hit.at < 60e3) return hit.days;
  const days = await fetchDays(name, 1);
  cache.set(k, { at: Date.now(), days });
  return days;
}

// One command in one chat → the reply. store and days (a GitHub user's year: Map, or null for no such user) are the
// database and the contribution data, or stand-ins for the tests.
export async function answer({ chat, title, command, args = [], from }, { store = database, days = cachedDays } = {}) {
  if (command === "help") return help();
  const own = SETUP[command] ?? MATCH_COMMANDS[command];
  if (own) return own[2]({ chat, title, args, from, store, days });
  const list = await store.players(chat);
  if (!list.length) return NO_PLAYERS;
  const tz = await store.timeZone(chat);
  let players;
  try { players = await Promise.all(list.map(async p => ({ ...p, days: (await days(p.name)) ?? new Map() }))); }
  catch (e) { console.error(e); return "Couldn't reach GitHub's numbers just now. Try again in a minute."; }
  const { today } = now(tz);
  // /today says where the day's work went, private repositories too where allowed; Telegram is waiting for the
  // answer, so GitHub gets only a few seconds for each
  if (command === "today") players = await withPrivate(await withRepos(players, today, 5e3), chat, today, store, { ms: 5e3 });
  return BOARDS[command][2](players, today, tz);
}

// "/addplayer@this_bot octocat @octo" → { command: "addplayer", args: ["octocat", "@octo"] }. Null for plain
// messages and for commands meant for another bot.
async function parse(text = "") {
  const m = text.match(/^\/([a-z]+)(?:@(\w+))?(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  if (m[2] && m[2].toLowerCase() !== (await me()).username.toLowerCase()) return null;
  const command = m[1].toLowerCase();
  return { command: command === "start" ? "help" : command, args: (m[3] || "").split(/\s+/).filter(Boolean) };
}

// One update from Telegram: a command to answer, the bot joining or leaving a chat, or a group becoming a supergroup
export async function handle(update) {
  const member = update.my_chat_member;
  if (member) {
    const [was, is] = [member.old_chat_member.status, member.new_chat_member.status];
    const out = s => s === "left" || s === "kicked";
    if (out(is)) return configured() && database.forget(member.chat.id);
    if (out(was) && member.chat.type !== "private") return send(help(), member.chat.id);
    return;
  }
  const msg = update.message ?? update.edited_message;
  if (!msg) return;
  if (msg.migrate_to_chat_id) return configured() && database.move(msg.chat.id, msg.migrate_to_chat_id);
  const cmd = await parse(msg.text);
  if (!cmd || !COMMANDS[cmd.command]) return;
  const reply = text => send(text, msg.chat.id, { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } });
  if (!configured() && cmd.command !== "help") return reply("This bot can't remember players yet: its database isn't set up (see the README).");
  return reply(await answer({ chat: msg.chat.id, title: msg.chat.title, ...cmd, from: msg.from }));
}
