// The match commands. A match is a race between players in a chat over days they pick, by contributions:
//
//   /vs ben 2w tomorrow for loser buys coffee    you against ben, for 2 weeks from tomorrow, with a stake
//   /vs ben ana                                  you against ben and ana, a week from tomorrow (the defaults)
//   /accept 3, /decline 3                        everyone named has to accept within a day, or it's off
//   /matches                                     the chat's matches and how they stand
//   /cancel 3                                    whoever started it calls it off
//
// The players are known by the Telegram username they joined with (/iam), so a match can only include players who
// have one. The numbers and messages are in game.mjs; the hourly job posts the results and the morning lines.

import { now, html, matchBoard, matchName, lengthOf, ACCEPT_MS } from "./game.mjs";
import { shift, weekOf } from "../js/dates.js";

// The most matches a chat can have waiting or going at once, and the longest one, in days
export const MAX_MATCHES = 5, MAX_DAYS = 92;

const b = name => `<b>${html(name)}</b>`;
const same = (a, c) => a.toLowerCase() === c.toLowerCase();
const clean = s => s.trim().replace(/^@/, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/.*$/, "");
const ping = p => `@${p.tg}`;
const short = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

// The player sending the command, by their Telegram username
const sender = (list, from) => from?.username && list.find(p => p.tg && same(p.tg, from.username));
// A player named by their GitHub or Telegram username
const named = (list, s) => list.find(p => same(p.name, clean(s)) || (p.tg && same(p.tg, s.replace(/^@/, ""))));
// The chat's matches, without any nobody accepted in time. Those stay saved until the hourly job has said in the chat
// that they're off, so the commands save the whole list, not just these.
const live = (data, at) => data.list.filter(m => m.on || at - m.asked <= ACCEPT_MS);

const USAGE = "Start a match with /vs <i>player</i>, and optionally how long, when it starts and what's riding on it: /vs ben 2w tomorrow for loser buys coffee. Lengths: 5d, 2w, 1m. Starts: today, tomorrow (the default) or monday.";

// The words after /vs: the players, then in any order a length (3d, 2w, 1m), a start (today, tomorrow, monday), and
// after "for", the stake
export function parseMatch(args, today) {
  const at = args.findIndex(a => same(a, "for"));
  const words = at < 0 ? args : args.slice(0, at);
  const stake = at < 0 ? null : args.slice(at + 1).join(" ").slice(0, 80) || null;
  let length = 7, start = shift(today, 1);
  const names = [];
  for (const w of words) {
    const len = w.match(/^(\d+)([dwm])$/i);
    if (len) length = +len[1] * { d: 1, w: 7, m: 30 }[len[2].toLowerCase()];
    else if (same(w, "today")) start = today;
    else if (same(w, "tomorrow")) start = shift(today, 1);
    else if (same(w, "monday")) start = shift(weekOf(today), 7);
    else names.push(w);
  }
  return { names, length, start, stake };
}

async function vs({ chat, args, from, store }) {
  const list = await store.players(chat);
  if (!args.length) return USAGE;
  const me = sender(list, from);
  if (!me) return "Join with /iam <i>your GitHub username</i> first, so the bot knows which player you are.";
  const tz = await store.timeZone(chat), { today } = now(tz);
  const { names, length, start, stake } = parseMatch(args, today);
  if (!names.length) return `Against whom? ${USAGE}`;
  if (length < 1 || length > MAX_DAYS) return `A match can be 1 to ${MAX_DAYS} days long.`;
  const them = [];
  for (const n of names) {
    const p = named(list, n);
    if (!p) return `${b(clean(n))} isn't playing here. /players lists who is.`;
    if (p === me) return "You're in it already: name the players you're up against.";
    if (!p.tg) return `${b(p.name)} has no Telegram username here, so they couldn't /accept. They can join with /iam ${html(p.name)}.`;
    if (!them.includes(p)) them.push(p);
  }
  const data = await store.matches(chat), at = Date.now();
  const going = live(data, at);
  if (going.length >= MAX_MATCHES) return `This chat already has ${MAX_MATCHES} matches waiting or going, the most it can have. /matches lists them.`;
  const m = {
    id: data.next, by: me.name, players: [me.name, ...them.map(p => p.name)], accepted: [me.name],
    start, end: shift(start, length - 1), stake, asked: at, on: false,
  };
  await store.saveMatches(chat, { next: data.next + 1, list: [...data.list, m] });
  return [`${b(me.name)} challenges ${them.map(p => b(p.name)).join(" and ")}: ${lengthOf(length)}, ${short(m.start)} to ${short(m.end)}${stake ? `, for ${html(stake)}` : ""}.`,
    "", `${them.map(ping).join(" ")}: /accept ${m.id} to play, or /decline ${m.id}. It's off if not everyone accepts within a day.`].join("\n");
}

// The match the sender means: the one numbered, or the only one waiting on them
async function pick({ chat, args, from, store }, waiting) {
  const list = await store.players(chat), me = sender(list, from);
  if (!me) return { error: "Join with /iam <i>your GitHub username</i> first, so the bot knows which player you are." };
  const data = await store.matches(chat), going = live(data, Date.now());
  const mine = going.filter(m => m.players.includes(me.name) && waiting(m, me));
  const id = args[0] && +args[0].replace(/^#/, "");
  const m = id ? mine.find(x => x.id === id) : mine.length === 1 ? mine[0] : null;
  if (!m) return { error: id ? `There's no match #${id} for you to ${waiting.verb}. /matches lists them.` : mine.length ? `Which one? ${mine.map(x => `/${waiting.verb} ${x.id}`).join(", ")}` : `${waiting.none} /matches lists the chat's matches.` };
  return { me, m, data };
}

// Which of a player's matches each command can act on, and what to say when there are none
const waitingOn = (m, me) => !m.on && !m.accepted.includes(me.name);
const toAccept = Object.assign(waitingOn, { verb: "accept", none: "No match is waiting for you to accept." });
const toDecline = Object.assign((m, me) => waitingOn(m, me), { verb: "decline", none: "No match is waiting for you to decline." });
const toCancel = Object.assign((m, me) => m.by === me.name, { verb: "cancel", none: "You haven't started a match that's waiting or going." });

async function accept(ctx) {
  const { error, me, m, data } = await pick(ctx, toAccept);
  if (error) return error;
  m.accepted.push(me.name);
  m.on = m.players.every(n => m.accepted.includes(n));
  await ctx.store.saveMatches(ctx.chat, data);
  if (!m.on) return `${b(me.name)} is in. Waiting for ${m.players.filter(n => !m.accepted.includes(n)).map(b).join(" and ")}.`;
  return `${matchName(m)} is on: ${m.players.map(b).join(" vs ")}, ${short(m.start)} to ${short(m.end)}. Good luck.`;
}

async function decline(ctx) {
  const { error, me, m, data } = await pick(ctx, toDecline);
  if (error) return error;
  await ctx.store.saveMatches(ctx.chat, { ...data, list: data.list.filter(x => x !== m) });
  return `${b(me.name)} declined, so ${matchName(m)} is off.`;
}

async function cancel(ctx) {
  const { error, m, data } = await pick(ctx, toCancel);
  if (error) return error;
  await ctx.store.saveMatches(ctx.chat, { ...data, list: data.list.filter(x => x !== m) });
  return `${matchName(m)} is called off.`;
}

async function matches({ chat, store, days }) {
  const going = live(await store.matches(chat), Date.now());
  if (!going.length) return `No matches here yet. ${USAGE}`;
  const names = [...new Set(going.flatMap(m => m.players))];
  let players;
  try { players = await Promise.all(names.map(async name => ({ name, days: (await days(name)) ?? new Map() }))); }
  catch (e) { console.error(e); return "Couldn't reach GitHub's numbers just now. Try again in a minute."; }
  const { today } = now(await store.timeZone(chat));
  return going.map(m => matchBoard(m, players, today)).join("\n\n");
}

// For the command list in commands.mjs: how to use each, what it's for, and the handler
export const MATCH_COMMANDS = {
  vs: ["<player> [2w] [tomorrow] [for stake]", "Challenge players to a match", vs],
  accept: ["[match]", "Join a match you've been challenged to", accept],
  decline: ["[match]", "Turn down a match", decline],
  matches: ["", "The chat's matches and how they stand", matches],
  cancel: ["<match>", "Call off a match you started", cancel],
};
