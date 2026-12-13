// Each chat's players and settings (bot/store.mjs) and the commands that change them (bot/commands.mjs), against an
// in-memory stand-in for Redis and made-up GitHub users.

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeStore } from "../bot/store.mjs";
import { answer, press, MAX_PLAYERS } from "../bot/commands.mjs";
import { parseMatch } from "../bot/matches.mjs";
import { TIME_ZONE } from "../js/config.js";
import { fakeRedis } from "./fake-redis.mjs";

// GitHub as far as these tests go: who exists, with a year of nothing
const GITHUB = ["octocat", "torvalds", "SammyG02"];
const days = async name => (GITHUB.some(n => n.toLowerCase() === name.toLowerCase()) ? new Map() : null);
const SAM = { id: 1, first_name: "Sam", username: "sam_tg" };
const setup = () => {
  const store = makeStore(fakeRedis());
  // The reply, with its buttons if it has any: { text, buttons }
  const ask = (chat, text, from = SAM) => {
    const [command, ...args] = text.slice(1).split(/\s+/);
    return answer({ chat, command, args, from }, { store, days }).then(r => (typeof r === "string" ? { text: r } : r));
  };
  // Just its text
  const say = (...a) => ask(...a).then(r => r.text);
  // A button pressed, by its data
  const tap = (chat, data, from = SAM) => press({ chat, from, data }, { store, days });
  return { store, say, ask, tap };
};
// The data of each button in a reply, row by row
const datas = r => r.buttons.map(row => row.map(x => x.callback_data ?? x.url));

test("a new chat has no players, and the scoreboards say how to add some", async () => {
  const { say } = setup();
  assert.match(await say(-1, "/today"), /No players in this chat yet/);
  assert.match(await say(-1, "/players"), /No players in this chat yet/);
});

test("/addplayer adds a GitHub user, with or without a Telegram username", async () => {
  const { store, say } = setup();
  assert.match(await say(-1, "/addplayer octocat"), /^Sam added <b>octocat<\/b>\./);
  assert.match(await say(-1, "/addplayer https://github.com/torvalds @linus_t"), /added <b>torvalds<\/b>, pinged as @linus_t/);
  assert.deepEqual(await store.players(-1), [{ name: "octocat", tg: null }, { name: "torvalds", tg: "linus_t" }]);
  assert.deepEqual(await store.chats(), ["-1"]);
});

test("/addplayer checks the name, and that GitHub has them", async () => {
  const { store, say } = setup();
  assert.match(await say(-1, "/addplayer"), /^Who\?/);
  assert.match(await say(-1, "/addplayer not_a_name"), /isn't a GitHub username/);
  assert.match(await say(-1, "/addplayer nobody-here"), /There's no GitHub user called <b>nobody-here<\/b>/);
  assert.match(await say(-1, "/addplayer octocat @no"), /isn't a Telegram username/);
  assert.deepEqual(await store.players(-1), []);
});

test("adding someone already in only changes who to ping", async () => {
  const { store, say } = setup();
  await say(-1, "/addplayer octocat");
  assert.match(await say(-1, "/addplayer OCTOCAT"), /<b>octocat<\/b> is already playing/);
  assert.match(await say(-1, "/addplayer Octocat @octo_cat"), /<b>octocat<\/b> now gets pinged as @octo_cat/);
  assert.deepEqual(await store.players(-1), [{ name: "octocat", tg: "octo_cat" }]);
});

test("/iam adds you, pinged by your own Telegram username", async () => {
  const { store, say } = setup();
  assert.match(await say(-1, "/iam SammyG02"), /added <b>SammyG02<\/b>, pinged as @sam_tg/);
  assert.match(await say(-1, "/iam SammyG02", { first_name: "Sam" }), /Set a Telegram username first/);
  assert.deepEqual(await store.players(-1), [{ name: "SammyG02", tg: "sam_tg" }]);
});

test("each chat keeps its own players", async () => {
  const { store, say } = setup();
  await say(-1, "/addplayer octocat");
  await say(-2, "/addplayer torvalds");
  assert.deepEqual((await store.players(-1)).map(p => p.name), ["octocat"]);
  assert.deepEqual((await store.players(-2)).map(p => p.name), ["torvalds"]);
  assert.deepEqual((await store.chats()).sort(), ["-1", "-2"]);
});

test("/removeplayer takes someone out; the last one out drops the chat from the hourly run", async () => {
  const { store, say } = setup();
  await say(-1, "/addplayer octocat");
  await say(-1, "/addplayer torvalds");
  assert.match(await say(-1, "/removeplayer someone"), /isn't playing here/);
  assert.match(await say(-1, "/removeplayer OCTOCAT"), /Sam took <b>octocat<\/b> out\.\n\n<b>Players<\/b>\n1\. torvalds/);
  await say(-1, "/removeplayer torvalds");
  assert.deepEqual(await store.chats(), []);
});

test("a chat can have at most MAX_PLAYERS players", async () => {
  const { store, say } = setup();
  for (let i = 0; i < MAX_PLAYERS; i++) await store.addPlayer(-1, `player${i}`, null);
  assert.match(await say(-1, "/addplayer octocat"), /the most it can have/);
});

test("/timezone shows the chat's time zone and changes it", async () => {
  const { store, say } = setup();
  assert.match(await say(-1, "/timezone"), new RegExp(`run on ${TIME_ZONE} time`));
  assert.match(await say(-1, "/timezone Mars/Olympus"), /isn't a time zone I know/);
  assert.match(await say(-1, "/timezone europe/berlin"), /now run on Europe\/Berlin time/);
  assert.equal(await store.timeZone(-1), "Europe/Berlin");
  assert.equal(await store.timeZone(-2), TIME_ZONE);
});

test("/site and /players link to the chat's players on the page", async () => {
  const { say } = setup();
  await say(-1, "/addplayer octocat");
  await say(-1, "/addplayer torvalds");
  assert.match(await say(-1, "/site"), /\?players=octocat,torvalds"/);
  assert.match(await say(-1, "/players"), /\?players=octocat,torvalds"/);
});

test("the scoreboards answer from the chat's own players", async () => {
  const { say } = setup();
  await say(-1, "/addplayer octocat");
  await say(-2, "/addplayer torvalds");
  const week = await say(-1, "/week");
  assert.match(week, /octocat/);
  assert.doesNotMatch(week, /torvalds/);
});

test("/vs reads the players, the length, the start and the stake, in any order", () => {
  const wed = "2026-11-04";
  assert.deepEqual(parseMatch(["ben", "2w", "today", "for", "loser", "buys", "coffee"], wed),
    { names: ["ben"], length: 14, start: wed, stake: "loser buys coffee" });
  assert.deepEqual(parseMatch(["ben", "ana"], wed), { names: ["ben", "ana"], length: 7, start: "2026-11-05", stake: null });
  assert.deepEqual(parseMatch(["monday", "1m", "@ben"], wed), { names: ["@ben"], length: 30, start: "2026-11-09", stake: null });
});

test("a match: challenged with /vs, accepted or declined, listed with /matches, called off with /cancel", async () => {
  const { store, say } = setup();
  const linus = { first_name: "Linus", username: "linus_t" };
  await say(-1, "/iam octocat"); // Sam, as @sam_tg
  await say(-1, "/addplayer torvalds @linus_t");
  await say(-1, "/addplayer SammyG02");
  assert.match(await say(-1, "/vs torvalds", { first_name: "Kim", username: "kim_tg" }), /^Join with \/iam/);
  assert.match(await say(-1, "/vs nobody-here"), /<b>nobody-here<\/b> isn't playing here/);
  assert.match(await say(-1, "/vs octocat"), /You're in it already/);
  assert.match(await say(-1, "/vs SammyG02"), /<b>SammyG02<\/b> has no Telegram username here/);
  assert.match(await say(-1, "/vs torvalds 9999d"), /1 to 92 days/);

  const asked = await say(-1, "/vs @linus_t 2w for coffee");
  assert.match(asked, /^<b>octocat<\/b> challenges <b>torvalds<\/b>: 2 weeks, .+, for coffee\./);
  assert.match(asked, /@linus_t: accept or decline within a day/);
  assert.match(await say(-1, "/accept"), /No match is waiting for you to accept/);
  assert.match(await say(-1, "/matches"), /Waiting for torvalds to \/accept 1/);
  assert.match(await say(-1, "/accept", linus), /^Match #1, for coffee is on: <b>octocat<\/b> vs <b>torvalds<\/b>/);
  assert.match(await say(-1, "/matches"), /Starts tomorrow/);

  await say(-1, "/vs torvalds 3d");
  // The only one waiting on him, so no number needed; with two waiting, he's asked which
  assert.match(await say(-1, "/accept", linus), /^Match #2 is on/);
  await say(-1, "/vs torvalds");
  await say(-1, "/vs torvalds 5d");
  assert.match(await say(-1, "/accept", linus), /^Which one\? \/accept 3, \/accept 4/);
  assert.match(await say(-1, "/accept 4", linus), /^Match #4 is on/);
  assert.match(await say(-1, "/decline 3", linus), /^<b>torvalds<\/b> declined, so Match #3 is off\./);
  assert.match(await say(-1, "/cancel 2", linus), /no match #2 for you to cancel/);
  assert.match(await say(-1, "/cancel 2"), /^Match #2 is called off\./);
  assert.deepEqual((await store.matches(-1)).list.map(m => m.id), [1, 4]);

  // Not accepted within a day: gone from /matches (the hourly job says it's off)
  await say(-1, "/vs torvalds");
  const data = await store.matches(-1);
  data.list.find(m => m.id === 5).asked -= 25 * 3600e3;
  await store.saveMatches(-1, data);
  const listed = await say(-1, "/matches");
  assert.match(listed, /Match #1/);
  assert.doesNotMatch(listed, /Match #5/);
  // ...but stays saved through other commands, for the hourly job to say it's off
  await say(-1, "/vs torvalds 3d");
  await say(-1, "/accept 6", linus);
  assert.deepEqual((await store.matches(-1)).list.map(m => m.id), [1, 4, 5, 6]);
});

test("a supergroup's new ID takes everything over; a chat the bot left is forgotten", async () => {
  const { store, say } = setup();
  await say(-1, "/addplayer octocat @octo_cat");
  await say(-1, "/timezone Asia/Tokyo");
  await store.saveState(-1, { morning: "2026-11-02" });
  await store.move(-1, -100);
  assert.deepEqual(await store.players(-100), [{ name: "octocat", tg: "octo_cat" }]);
  assert.equal(await store.timeZone(-100), "Asia/Tokyo");
  assert.deepEqual(await store.state(-100), { morning: "2026-11-02" });
  assert.deepEqual(await store.players(-1), []);
  assert.deepEqual(await store.chats(), ["-100"]);
  await store.forget(-100);
  assert.deepEqual(await store.chats(), []);
  assert.equal(await store.timeZone(-100), TIME_ZONE);
});

// Buttons under the bot's messages

const LINUS = { id: 2, first_name: "Linus", username: "linus_t" }, KIM = { id: 3, first_name: "Kim", username: "kim_tg" };
async function threePlayers() {
  const s = setup();
  await s.say(-1, "/iam octocat"); // Sam
  await s.say(-1, "/addplayer torvalds @linus_t");
  await s.say(-1, "/addplayer SammyG02 @kim_tg");
  return s;
}

test("a challenge has Accept and Decline, for the players in it only, and shows where it stands", async () => {
  const { store, ask, tap } = await threePlayers();
  const asked = await ask(-1, "/vs torvalds 2w");
  assert.deepEqual(datas(asked), [["m:a:1", "m:d:1"]]);
  assert.deepEqual(asked.buttons[0].map(x => x.style), ["success", "danger"]);

  assert.deepEqual(await tap(-1, "m:a:1", KIM), { toast: "This challenge isn't for you." });
  assert.deepEqual((await tap(-1, "m:a:1")).toast, "You're in already. Waiting for the others.");
  const on = await tap(-1, "m:a:1", LINUS);
  assert.equal(on.toast, "The match is on. Good luck!");
  assert.match(on.edit.text, /^<b>octocat<\/b> challenges <b>torvalds<\/b>: 2 weeks, .+\.\n\nMatch #1 is on\. Good luck\.$/);
  assert.equal(on.edit.buttons, undefined);
  assert.equal((await store.matches(-1)).list[0].on, true);
  // Pressed again later: nothing changes, and the buttons go
  assert.equal((await tap(-1, "m:d:1", LINUS)).toast, "Match #1 is already on.");

  // Declining calls it off; so does the one who started it pressing Decline
  await ask(-1, "/vs torvalds");
  assert.deepEqual(await tap(-1, "m:d:2", LINUS), { edit: { text: "<b>torvalds</b> declined, so Match #2 is off." } });
  await ask(-1, "/vs torvalds");
  assert.deepEqual(await tap(-1, "m:d:3"), { edit: { text: "<b>octocat</b> called off Match #3." } });
  assert.deepEqual(await tap(-1, "m:a:3", LINUS), { toast: "That match is over or called off.", edit: null });
  assert.deepEqual((await store.matches(-1)).list.map(m => m.id), [1]);
});

test("a group challenge shows who's in so far, and keeps its buttons until everyone has answered", async () => {
  const { tap, ask } = await threePlayers();
  await ask(-1, "/vs torvalds SammyG02");
  const half = await tap(-1, "m:a:1", LINUS);
  assert.equal(half.toast, "You're in.");
  assert.match(half.edit.text, /<b>torvalds<\/b> is in\. @kim_tg: accept or decline within a day/);
  assert.deepEqual(datas(half.edit), [["m:a:1", "m:d:1"]]);
  assert.match((await tap(-1, "m:a:1", KIM)).edit.text, /Match #1 is on/);
});

test("/vs on its own picks the opponent, the length and the start with buttons, for whoever started it", async () => {
  const { store, ask, tap } = await threePlayers();
  const first = await ask(-1, "/vs");
  assert.match(first.text, /<b>octocat<\/b>, who do you want to challenge\?/);
  assert.deepEqual(datas(first), [["w:1:torvalds", "w:1:SammyG02"], ["w:1:-"]]);
  assert.deepEqual(await tap(-1, "w:1:torvalds", LINUS), { toast: "Only the one who started this can pick. Start your own with /vs." });

  const length = (await tap(-1, "w:1:torvalds")).edit;
  assert.equal(length.text, "<b>octocat</b> vs <b>torvalds</b>: for how long?");
  assert.deepEqual(datas(length), [["w:1:torvalds:3", "w:1:torvalds:7"], ["w:1:torvalds:14", "w:1:torvalds:30"], ["w:1:-"]]);
  const when = (await tap(-1, "w:1:torvalds:14")).edit;
  assert.equal(when.text, "<b>octocat</b> vs <b>torvalds</b>, 2 weeks: starting when?");
  assert.deepEqual(datas(when), [["w:1:torvalds:14:t", "w:1:torvalds:14:n", "w:1:torvalds:14:m"], ["w:1:-"]]);

  const made = (await tap(-1, "w:1:torvalds:14:n")).edit;
  assert.match(made.text, /^<b>octocat<\/b> challenges <b>torvalds<\/b>: 2 weeks/);
  assert.deepEqual(datas(made), [["m:a:1", "m:d:1"]]);
  const [m] = (await store.matches(-1)).list;
  assert.deepEqual([m.players, m.end > m.start], [["octocat", "torvalds"], true]);

  assert.deepEqual(await tap(-1, "w:1:-"), { edit: { text: "Never mind, no match." } });
  assert.match((await tap(-1, "w:1:torvalds:99")).edit.text, /out of date/);
  // Nobody to pick from: the others haven't joined with a Telegram username
  const lone = setup();
  await lone.say(-2, "/iam octocat");
  await lone.say(-2, "/addplayer torvalds");
  assert.match(await lone.say(-2, "/vs"), /nobody here to challenge yet/);
});

test("/removeplayer on its own picks with buttons, then makes sure", async () => {
  const { store, ask, tap } = await threePlayers();
  assert.deepEqual(datas(await ask(-1, "/removeplayer")), [["r:1:octocat", "r:1:torvalds"], ["r:1:SammyG02"], ["r:1:-"]]);
  assert.match((await tap(-1, "r:1:torvalds", LINUS)).toast, /Only the one who asked/);
  const sure = (await tap(-1, "r:1:torvalds")).edit;
  assert.equal(sure.text, "Take <b>torvalds</b> out of this chat's game?");
  assert.deepEqual(sure.buttons[0].map(x => [x.callback_data, x.style]), [["r:1:torvalds:y", "danger"], ["r:1:-", undefined]]);
  assert.equal((await store.players(-1)).length, 3); // not before they're sure
  assert.match((await tap(-1, "r:1:torvalds:y")).edit.text, /^Sam took <b>torvalds<\/b> out\./);
  assert.deepEqual((await store.players(-1)).map(p => p.name), ["octocat", "SammyG02"]);
  assert.deepEqual(await tap(-1, "r:1:-"), { edit: { text: "Never mind, nobody was taken out." } });
});

test("a button from an older version of the bot just goes away", async () => {
  const { tap } = setup();
  assert.deepEqual(await tap(-1, "zz:1"), { toast: "That button doesn't do anything any more.", edit: null });
});
