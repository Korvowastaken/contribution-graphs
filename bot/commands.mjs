// Answers the commands people type in the group. Telegram sends each message to api/telegram.js, which hands it here.

import { now, load, todayBoard, weekBoard, monthBoard, streakBoard, morning, weekResult, monthResult } from "./game.mjs";
import { send, me } from "./telegram.mjs";

const SITE = "https://contribution-graphs.vercel.app";

// Each command: what it says in Telegram's command menu, and its reply. Order is the menu's order.
export const COMMANDS = {
  today: ["Who has what in today", todayBoard],
  week: ["This week so far, Monday to today", weekBoard],
  month: ["This month so far", monthBoard],
  streaks: ["Everyone's streak, frozen or not, and their best", streakBoard],
  yesterday: ["Yesterday's scoreboard", morning],
  lastweek: ["How last week ended", weekResult],
  lastmonth: ["Last month's champion", monthResult],
  help: ["What the bot does", () => help()],
};

const help = () => [
  "<b>Contribution calendar</b>, the GitHub race",
  "",
  ...Object.entries(COMMANDS).filter(([c]) => c !== "help").map(([c, [about]]) => `/${c}  ${about}`),
  "",
  "Every day at 9am: yesterday's scoreboard (on Mondays, who won the week, and on the 1st, last month's champion). At 6pm: a reminder for anyone with nothing in yet. At 11pm: how the day went, with a last call. And news as it happens: a frozen streak thawing, streak milestones, records, a new leader for the week.",
  "",
  SITE,
].join("\n");

// "/week" or "/week@this_bot" → "week". Null for plain messages and for commands meant for another bot.
async function command(text = "") {
  const m = text.match(/^\/([a-z]+)(?:@(\w+))?(?:\s|$)/i);
  if (!m) return null;
  if (m[2] && m[2].toLowerCase() !== (await me()).username.toLowerCase()) return null;
  return m[1].toLowerCase() === "start" ? "help" : m[1].toLowerCase();
}

// One update from Telegram. Answers known commands in the chat they came from; ignores everything else.
export async function handle(update) {
  const msg = update.message ?? update.edited_message;
  const name = msg && await command(msg.text);
  if (!name || !COMMANDS[name]) return;
  const reply = async text => send(text, msg.chat.id, { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } });
  if (name === "help") return reply(help());
  let players;
  try { players = await fresh(); }
  catch (e) { console.error(e); return reply("Couldn't reach GitHub's numbers just now. Try again in a minute."); }
  return reply(COMMANDS[name][1](players, now().today));
}

// The numbers, reused for a minute while the function stays warm, so a burst of commands doesn't hit the
// contributions service's rate limit
let cache = { at: 0 };
async function fresh() {
  if (Date.now() - cache.at > 60e3) cache = { at: Date.now(), players: await load(1) };
  return cache.players;
}
