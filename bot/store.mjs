// What the bot remembers about each chat it's in: the players (added with /addplayer), the chat's time zone, and
// what it has already posted there, so nothing goes out twice. Kept in an Upstash Redis database, over its REST API,
// where both the Vercel function (the commands) and the hourly GitHub job can reach it.
//
// Keys:  chats                 the chats with players, a set of chat IDs
//        chat:<id>:players     a hash: GitHub username → { tg: Telegram username or null, added: when }
//        chat:<id>:tz          the chat's time zone, when it isn't TIME_ZONE in js/config.js
//        chat:<id>:state       the hourly job's memory of what it sent (only the hourly job writes it)
//        chat:<id>:matches     the chat's matches (/vs): { next: the next match's number, list: [match] }, see game.mjs
//        chat:<id>:private     the players who allowed this chat, and only this one, to see their private
//                              repositories' names (/private, see private.mjs): a list of GitHub usernames
//
// Needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, or KV_REST_API_URL and KV_REST_API_TOKEN, the names
// Vercel's Upstash integration gives them.

import { TIME_ZONE } from "../js/config.js";

const env = () => ({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
});
export const configured = () => { const { url, token } = env(); return !!(url && token); };

// One Redis command, such as ["HSET", key, field, value], and its result
async function redis(command) {
  const { url, token } = env();
  if (!url || !token) throw new Error("Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN");
  const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (j.error) throw new Error(`Redis ${command[0]}: ${j.error}`);
  return j.result;
}

const PARTS = ["players", "tz", "state", "matches", "private"];

// run takes one command and returns its result: Redis itself, or a stand-in for the tests
export function makeStore(run = redis) {
  const key = (chat, part) => `chat:${chat}:${part}`;
  const entries = async chat => {
    const flat = (await run(["HGETALL", key(chat, "players")])) || [];
    const out = [];
    for (let i = 0; i < flat.length; i += 2) out.push({ name: flat[i], ...JSON.parse(flat[i + 1]) });
    return out.sort((a, b) => a.added - b.added);
  };
  const store = {
    chats: async () => ((await run(["SMEMBERS", "chats"])) || []).map(String),
    // The chat's players, in the order they joined: [{ name, tg }]
    players: async chat => (await entries(chat)).map(({ name, tg }) => ({ name, tg: tg ?? null })),
    // Adds a player, or for one already in, changes their Telegram username (tg undefined keeps it)
    async addPlayer(chat, name, tg) {
      const old = (await entries(chat)).find(p => p.name.toLowerCase() === name.toLowerCase());
      if (old && old.name !== name) await run(["HDEL", key(chat, "players"), old.name]);
      await run(["HSET", key(chat, "players"), name, JSON.stringify({ tg: tg === undefined ? old?.tg ?? null : tg, added: old?.added ?? Date.now() })]);
      await run(["SADD", "chats", String(chat)]);
    },
    async removePlayer(chat, name) {
      await run(["HDEL", key(chat, "players"), name]);
      await store.stopPrivate(chat, name);
      if (!(await entries(chat)).length) await run(["SREM", "chats", String(chat)]);
    },
    timeZone: async chat => (await run(["GET", key(chat, "tz")])) || TIME_ZONE,
    setTimeZone: (chat, tz) => run(["SET", key(chat, "tz"), tz]),
    state: async chat => JSON.parse((await run(["GET", key(chat, "state")])) || "{}"),
    saveState: (chat, s) => run(["SET", key(chat, "state"), JSON.stringify(s)]),
    matches: async chat => JSON.parse((await run(["GET", key(chat, "matches")])) || '{"next":1,"list":[]}'),
    saveMatches: (chat, m) => run(["SET", key(chat, "matches"), JSON.stringify(m)]),
    // Who allowed this chat to see their private repositories' names
    privateNames: async chat => JSON.parse((await run(["GET", key(chat, "private")])) || "[]"),
    async allowPrivate(chat, name) {
      const names = await store.privateNames(chat);
      if (!names.some(n => n.toLowerCase() === name.toLowerCase())) await run(["SET", key(chat, "private"), JSON.stringify([...names, name])]);
    },
    // Takes it back; true if they had allowed it
    async stopPrivate(chat, name) {
      const names = await store.privateNames(chat), left = names.filter(n => n.toLowerCase() !== name.toLowerCase());
      if (left.length === names.length) return false;
      await run(left.length ? ["SET", key(chat, "private"), JSON.stringify(left)] : ["DEL", key(chat, "private")]);
      return true;
    },
    // The bot was taken out of the chat: forget it
    async forget(chat) {
      for (const part of PARTS) await run(["DEL", key(chat, part)]);
      await run(["SREM", "chats", String(chat)]);
    },
    // A group that became a supergroup gets a new ID: everything moves over to it
    async move(from, to) {
      for (const part of PARTS) {
        const type = part === "players" ? "HGETALL" : "GET";
        const v = await run([type, key(from, part)]);
        if (type === "GET" ? v != null : v?.length) await run(type === "GET" ? ["SET", key(to, part), v] : ["HSET", key(to, "players"), ...v]);
      }
      const had = (await entries(from)).length;
      await store.forget(from);
      if (had) await run(["SADD", "chats", String(to)]);
    },
  };
  return store;
}

export const store = makeStore();
