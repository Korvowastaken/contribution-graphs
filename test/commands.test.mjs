// Each chat's players and settings (bot/store.mjs) and the commands that change them (bot/commands.mjs), against an
// in-memory stand-in for Redis and made-up GitHub users.

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeStore } from "../bot/store.mjs";
import { answer, MAX_PLAYERS } from "../bot/commands.mjs";
import { TIME_ZONE } from "../js/config.js";

// The few Redis commands the store uses, on plain Maps and Sets
function fakeRedis() {
  const db = new Map();
  const hash = k => db.get(k) ?? db.set(k, new Map()).get(k);
  const set = k => db.get(k) ?? db.set(k, new Set()).get(k);
  const run = ([cmd, k, ...a]) => ({
    GET: () => db.get(k) ?? null,
    SET: () => (db.set(k, a[0]), "OK"),
    DEL: () => +db.delete(k),
    HSET: () => { for (let i = 0; i < a.length; i += 2) hash(k).set(a[i], a[i + 1]); return a.length / 2; },
    HDEL: () => +hash(k).delete(a[0]),
    HGETALL: () => [...(db.get(k) ?? new Map())].flat(),
    SADD: () => (set(k).add(a[0]), 1),
    SREM: () => +set(k).delete(a[0]),
    SMEMBERS: () => [...(db.get(k) ?? [])],
  })[cmd]();
  return async command => run(command);
}

// GitHub as far as these tests go: who exists, with a year of nothing
const GITHUB = ["octocat", "torvalds", "SammyG02"];
const days = async name => (GITHUB.some(n => n.toLowerCase() === name.toLowerCase()) ? new Map() : null);
const setup = () => {
  const store = makeStore(fakeRedis());
  const say = (chat, text, from = { first_name: "Sam", username: "sam_tg" }) => {
    const [command, ...args] = text.slice(1).split(/\s+/);
    return answer({ chat, command, args, from }, { store, days });
  };
  return { store, say };
};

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

test("/vs: you against someone, any two by GitHub or Telegram name, or the only two there are", async () => {
  const { say } = setup();
  assert.match(await say(-1, "/vs"), /No players in this chat yet/);
  await say(-1, "/iam octocat"); // Sam, as @sam_tg
  await say(-1, "/addplayer torvalds @linus_t");
  assert.match(await say(-1, "/vs"), /^<b>octocat vs torvalds<\/b>, this week/);
  assert.match(await say(-1, "/vs torvalds"), /^<b>octocat vs torvalds<\/b>/);
  assert.match(await say(-1, "/vs @linus_t octocat"), /^<b>torvalds vs octocat<\/b>/);
  assert.match(await say(-1, "/vs nobody-here"), /<b>nobody-here<\/b> isn't playing here/);
  assert.match(await say(-1, "/vs octocat @sam_tg"), /Pick two different players/);
  await say(-1, "/addplayer SammyG02");
  // With three, plain /vs has to be told who; and someone who hasn't joined can't be "you"
  assert.match(await say(-1, "/vs"), /^Who against whom\?/);
  assert.match(await say(-1, "/vs torvalds", { first_name: "Kim", username: "kim_tg" }), /^Who against whom\?/);
  assert.match(await say(-1, "/vs torvalds sammyg02"), /^<b>torvalds vs SammyG02<\/b>/);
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
