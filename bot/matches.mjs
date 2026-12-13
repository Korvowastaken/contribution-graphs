// The match commands. A match is a race between players in a chat over days they pick, by contributions:
//
//   /vs                                          buttons: pick who to challenge, how long, and when it starts
//   /vs ben 2w tomorrow for loser buys coffee    the same in one go, with a stake if wanted
//   /vs ben ana                                  you against ben and ana, a week from tomorrow (the defaults)
//   Accept, Decline (buttons on the challenge), or /accept 3, /decline 3
//                                                everyone named has to accept within a day, or it's off
//   /matches                                     the chat's matches and how they stand
//   /cancel 3                                    whoever started it calls it off (or presses Decline on it)
//
// The players are known by the Telegram username they joined with (/iam), so a match can only include players who
// have one. The numbers and messages are in game.mjs; the hourly job posts the results and the morning lines.

import { now, html, matchBoard, matchName, lengthOf, ACCEPT_MS } from "./game.mjs";
import { shift, weekOf } from "../js/dates.js";
import { button, rows } from "./keyboard.mjs";

// The most matches a chat can have waiting or going at once, and the longest one, in days
export const MAX_MATCHES = 5, MAX_DAYS = 92;

const b = name => `<b>${html(name)}</b>`;
const same = (a, c) => a.toLowerCase() === c.toLowerCase();
const clean = s => s.trim().replace(/^@/, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/.*$/, "");
const short = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const daysIn = m => Math.round((Date.parse(m.end) - Date.parse(m.start)) / 864e5) + 1;

// The player sending the command or pressing the button, by their Telegram username
const sender = (list, from) => from?.username && list.find(p => p.tg && same(p.tg, from.username));
// A player named by their GitHub or Telegram username
const named = (list, s) => list.find(p => same(p.name, clean(s)) || (p.tg && same(p.tg, s.replace(/^@/, ""))));
// The chat's matches, without any nobody accepted in time. Those stay saved until the hourly job has said in the chat
// that they're off, so the commands save the whole list, not just these.
const live = (data, at) => data.list.filter(m => m.on || at - m.asked <= ACCEPT_MS);

const JOIN = "Join with /iam <i>your GitHub username</i> first, so the bot knows which player you are.";
const USAGE = "Start a match with /vs and pick from the buttons, or all at once: /vs ben 2w tomorrow for loser buys coffee. Lengths: 5d, 2w, 1m. Starts: today, tomorrow (the default) or monday.";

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

// A challenge as it stands, with Accept and Decline under it while anyone still has to answer
function challenge(m, list) {
  const head = `${b(m.by)} challenges ${m.players.filter(n => n !== m.by).map(b).join(" and ")}: ${lengthOf(daysIn(m))}, ${short(m.start)} to ${short(m.end)}${m.stake ? `, for ${html(m.stake)}` : ""}.`;
  if (m.on) return { text: `${head}\n\n${matchName(m)} is on. Good luck.` };
  const waiting = m.players.filter(n => !m.accepted.includes(n)), tg = n => list.find(p => same(p.name, n))?.tg;
  const others = m.accepted.filter(n => n !== m.by);
  return {
    text: `${head}\n\n${others.length ? `${others.map(b).join(" and ")} ${others.length > 1 ? "are" : "is"} in. ` : ""}`
      + `${waiting.map(n => (tg(n) ? `@${tg(n)}` : b(n))).join(" ")}: accept or decline within a day, or it's off.`,
    buttons: [[button("Accept", `m:a:${m.id}`, "success"), button("Decline", `m:d:${m.id}`, "danger")]],
  };
}

// Starts a match from me against them, if the chat has room for another: the challenge, or why not
async function begin(chat, store, me, them, { length, start, stake }) {
  const data = await store.matches(chat), at = Date.now(), list = await store.players(chat);
  if (live(data, at).length >= MAX_MATCHES) return `This chat already has ${MAX_MATCHES} matches waiting or going, the most it can have. /matches lists them.`;
  const m = {
    id: data.next, by: me.name, players: [me.name, ...them.map(p => p.name)], accepted: [me.name],
    start, end: shift(start, length - 1), stake, asked: at, on: false,
  };
  await store.saveMatches(chat, { next: data.next + 1, list: [...data.list, m] });
  return challenge(m, list);
}

// /vs: on its own, the buttons to pick with; with words, a challenge straight away
async function vs({ chat, args, from, store }) {
  const list = await store.players(chat), me = sender(list, from);
  if (!me) return JOIN;
  if (!args.length) return pickOpponent(list, me, from);
  const { today } = now(await store.timeZone(chat));
  const { names, length, start, stake } = parseMatch(args, today);
  if (!names.length) return `Against whom? ${USAGE}`;
  if (length < 1 || length > MAX_DAYS) return `A match can be 1 to ${MAX_DAYS} days long.`;
  const them = [];
  for (const n of names) {
    const p = named(list, n);
    if (!p) return `${b(clean(n))} isn't playing here. /players lists who is.`;
    if (p === me) return "You're in it already: name the players you're up against.";
    if (!p.tg) return `${b(p.name)} has no Telegram username here, so they couldn't accept. They can join with /iam ${html(p.name)}.`;
    if (!them.includes(p)) them.push(p);
  }
  return begin(chat, store, me, them, { length, start, stake });
}

// /vs on its own: picking with buttons, one step at a time, only by whoever started it. Their Telegram id is in each
// button's data, "w:<id>:<opponent>:<length>:<start>", filled in as they go.
const LENGTHS = [[3, "3 days"], [7, "1 week"], [14, "2 weeks"], [30, "1 month"]];
const STARTS = [["t", "Today"], ["n", "Tomorrow"], ["m", "Monday"]];
const neverMind = id => [button("Never mind", `w:${id}:-`)];

function pickOpponent(list, me, from) {
  const them = list.filter(p => p !== me && p.tg);
  if (!them.length) return "There's nobody here to challenge yet: the others join with /iam <i>their GitHub username</i>.";
  return { text: `${b(me.name)}, who do you want to challenge?`, buttons: [...rows(them.map(p => button(p.name, `w:${from.id}:${p.name}`))), neverMind(from.id)] };
}

async function pressPick({ chat, from, args: [id, name, length, when], store }) {
  if (String(from.id) !== id) return { toast: "Only the one who started this can pick. Start your own with /vs." };
  if (name === "-") return { edit: { text: "Never mind, no match." } };
  const list = await store.players(chat), me = sender(list, from), them = list.find(p => p.name === name);
  if (!me) return { edit: { text: "No match: join with /iam first." } };
  if (!them?.tg) return { edit: { text: `${b(name)} isn't playing here any more.` } };
  const vsLine = `${b(me.name)} vs ${b(name)}`;
  if (!length) return { edit: { text: `${vsLine}: for how long?`, buttons: [...rows(LENGTHS.map(([n, label]) => button(label, `w:${id}:${name}:${n}`))), neverMind(id)] } };
  if (!LENGTHS.some(([n]) => n === +length)) return { edit: { text: "That button is out of date. Start again with /vs." } };
  if (!when) return { edit: { text: `${vsLine}, ${lengthOf(+length)}: starting when?`, buttons: [STARTS.map(([k, label]) => button(label, `w:${id}:${name}:${length}:${k}`)), neverMind(id)] } };
  const { today } = now(await store.timeZone(chat));
  const start = { t: today, n: shift(today, 1), m: shift(weekOf(today), 7) }[when];
  if (!start) return { edit: { text: "That button is out of date. Start again with /vs." } };
  const made = await begin(chat, store, me, [them], { length: +length, start, stake: null });
  return { edit: typeof made === "string" ? { text: made } : made };
}

// The match the sender means: the one numbered, or the only one waiting on them
async function pick({ chat, args, from, store }, waiting) {
  const list = await store.players(chat), me = sender(list, from);
  if (!me) return { error: JOIN };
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

// What accepting and dropping a match do, for the commands and the buttons alike
async function acceptIt({ chat, store }, { me, m, data }) {
  m.accepted.push(me.name);
  m.on = m.players.every(n => m.accepted.includes(n));
  await store.saveMatches(chat, data);
}
const dropIt = ({ chat, store }, { m, data }) => store.saveMatches(chat, { ...data, list: data.list.filter(x => x !== m) });

async function accept(ctx) {
  const got = await pick(ctx, toAccept);
  if (got.error) return got.error;
  await acceptIt(ctx, got);
  const { me, m } = got;
  if (!m.on) return `${b(me.name)} is in. Waiting for ${m.players.filter(n => !m.accepted.includes(n)).map(b).join(" and ")}.`;
  return `${matchName(m)} is on: ${m.players.map(b).join(" vs ")}, ${short(m.start)} to ${short(m.end)}. Good luck.`;
}

async function decline(ctx) {
  const got = await pick(ctx, toDecline);
  if (got.error) return got.error;
  await dropIt(ctx, got);
  return `${b(got.me.name)} declined, so ${matchName(got.m)} is off.`;
}

async function cancel(ctx) {
  const got = await pick(ctx, toCancel);
  if (got.error) return got.error;
  await dropIt(ctx, got);
  return `${matchName(got.m)} is called off.`;
}

// Accept or Decline pressed on a challenge ("m:a:3", "m:d:3"). Only the players in it can answer; the one who started
// it pressing Decline calls it off. The challenge then shows where it stands, without buttons once it's settled.
async function pressAnswer({ chat, from, args: [verb, id], store }) {
  const list = await store.players(chat), me = sender(list, from);
  const data = await store.matches(chat), m = live(data, Date.now()).find(x => x.id === +id);
  if (!m) return { toast: "That match is over or called off.", edit: null };
  if (m.on) return { toast: `Match #${m.id} is already on.`, edit: challenge(m, list) };
  if (!me || !m.players.includes(me.name)) return { toast: "This challenge isn't for you." };
  const got = { me, m, data };
  if (verb === "d") {
    await dropIt({ chat, store }, got);
    return { edit: { text: me.name === m.by ? `${b(me.name)} called off ${matchName(m)}.` : `${b(me.name)} declined, so ${matchName(m)} is off.` } };
  }
  if (m.accepted.includes(me.name)) return { toast: "You're in already. Waiting for the others." };
  await acceptIt({ chat, store }, got);
  return { toast: m.on ? "The match is on. Good luck!" : "You're in.", edit: challenge(m, list) };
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
  vs: ["[player] [2w] [tomorrow] [for stake]", "Challenge players to a match", vs],
  accept: ["[match]", "Join a match you've been challenged to", accept],
  decline: ["[match]", "Turn down a match", decline],
  matches: ["", "The chat's matches and how they stand", matches],
  cancel: ["<match>", "Call off a match you started", cancel],
};
// And their buttons, by the first part of the button's data
export const MATCH_PRESSES = { m: pressAnswer, w: pressPick };
