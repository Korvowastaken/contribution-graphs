// Nudges the group on Telegram when someone hasn't contributed today and the day is nearly over.
// GitHub Actions runs it every hour (.github/workflows/reminders.yml); it sends only at the hours below.
//
//   node reminders/remind.mjs            send if it's one of the reminder hours
//   node reminders/remind.mjs --now      send now, whatever the time (if anyone has nothing in yet)
//   node reminders/remind.mjs --dry-run  print the message instead of sending it (combine with --now)
//   node reminders/remind.mjs --chats    list the chats the bot has been added to, to find the group's ID
//
// Needs TELEGRAM_BOT_TOKEN (from @BotFather) and, except for --chats, TELEGRAM_CHAT_ID in the environment.

import { PLAYERS, RISK_HOURS, TIME_ZONE, TELEGRAM } from "../js/config.js";

// The first nudge comes when the site starts showing "at risk" (6pm with 6 hours to go), the last 2 hours before midnight
const SEND_AT = [24 - RISK_HOURS, 22];

const args = new Set(process.argv.slice(2));
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat } = process.env;

const telegram = async (method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description}`);
  return j.result;
};

// The date and hour right now in the group's time zone
function now() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { today: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}

const dayBefore = d => new Date(Date.parse(d + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);

// One player's count today and streak, from the same public data as the site. Null if GitHub has no today for
// them yet (its days run on UTC, see js/calendar.js) or the service didn't answer.
async function player(name, today) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(`https://github-contributions-api.jogruber.de/v4/${name}?y=last`);
      if (!r.ok) throw new Error(r.status);
      const days = new Map((await r.json()).contributions.map(c => [c.date, c.count]));
      if (!days.has(today)) return null;
      let streak = 0;
      for (let d = days.get(today) ? today : dayBefore(today); days.get(d); d = dayBefore(d)) streak++;
      return { name, today: days.get(today), streak };
    } catch (e) {
      console.warn(`${name}: ${e.message}`);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  return null;
}

const html = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
// "@handle" pings them in the group; without a handle in js/config.js, the GitHub name
const who = name => TELEGRAM[name] ? `@${TELEGRAM[name].replace(/^@/, "")}` : `<b>${html(name)}</b>`;

function message(players, hour) {
  const behind = players.filter(p => !p.today), done = players.filter(p => p.today);
  if (!behind.length) return null;
  const left = 24 - hour;
  const lines = [`<b>${left} hour${left === 1 ? "" : "s"} left today</b>`, ""];
  for (const p of behind)
    lines.push(p.streak ? `${who(p.name)}: nothing yet, your ${p.streak}-day streak ends at midnight` : `${who(p.name)}: nothing yet today`);
  if (done.length) lines.push("", `Already in: ${done.map(p => `${html(p.name)} (${p.today} today)`).join(", ")}`);
  return lines.join("\n");
}

if (!token) throw new Error("Set TELEGRAM_BOT_TOKEN");

if (args.has("--chats")) {
  const updates = await telegram("getUpdates");
  const chats = new Map(updates.flatMap(u => Object.values(u)).filter(v => v?.chat).map(v => [v.chat.id, v.chat]));
  if (!chats.size) console.log("No chats yet. Add the bot to the group (or send it a message there), then run this again.");
  for (const c of chats.values()) console.log(`${c.id}\t${c.type}\t${c.title ?? c.username ?? ""}`);
  process.exit();
}

if (!chat) throw new Error("Set TELEGRAM_CHAT_ID (find it with --chats)");

const { today, hour } = now();
if (!args.has("--now") && !SEND_AT.includes(hour)) {
  console.log(`${hour}:00 in ${TIME_ZONE}, not a reminder hour (${SEND_AT.join(", ")})`);
  process.exit();
}

const players = (await Promise.all(PLAYERS.map(n => player(n, today)))).filter(Boolean);
if (!players.length) throw new Error("No data for anyone");
const text = message(players, hour);
if (!text) console.log("Everyone's in today, nothing to send");
else if (args.has("--dry-run")) console.log(text);
else { await telegram("sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }); console.log("Sent:\n" + text); }
