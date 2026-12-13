// What the bot sends Telegram for a command and for a button pressed (bot/commands.mjs, handle), with Telegram and the
// database stood in for at the network: the exact calls, so a button's spinner is always answered and the message
// changes the right way.

import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeRedis } from "./fake-redis.mjs";

process.env.UPSTASH_REDIS_REST_URL = "https://redis.test";
process.env.UPSTASH_REDIS_REST_TOKEN = "token";
process.env.TELEGRAM_BOT_TOKEN = "bot";

const redis = fakeRedis(), calls = [];
globalThis.fetch = async (url, init = {}) => {
  const json = body => new Response(JSON.stringify(body));
  if (url === "https://redis.test") return json({ result: await redis(JSON.parse(init.body)) });
  const method = url.match(/^https:\/\/api\.telegram\.org\/botbot\/(\w+)$/)?.[1];
  if (!method) throw new Error(`Unexpected request to ${url}`);
  const body = JSON.parse(init.body);
  calls.push({ method, ...body });
  if (method === "getMe") return json({ ok: true, result: { username: "testbot" } });
  // The same edit twice: Telegram refuses it
  if (method === "editMessageText" && calls.filter(c => c.method === method && c.text === body.text).length > 1)
    return json({ ok: false, error_code: 400, description: "Bad Request: message is not modified" });
  return json({ ok: true, result: {} });
};
const { handle } = await import("../bot/commands.mjs");

// Two players in chat -1: ana (Telegram @ana_tg, id 1) and bob (@bob_tg, id 2)
await redis(["HSET", "chat:-1:players", "ana", JSON.stringify({ tg: "ana_tg", added: 1 }), "bob", JSON.stringify({ tg: "bob_tg", added: 2 })]);
await redis(["SADD", "chats", "-1"]);
const ANA = { id: 1, first_name: "Ana", username: "ana_tg" }, BOB = { id: 2, first_name: "Bob", username: "bob_tg" };
const chat = { id: -1, type: "group", title: "The Team" };
// The calls made since the last look (leaving out getMe, the bot asking its own name)
const sent = () => calls.splice(0).filter(c => c.method !== "getMe");
const clear = () => calls.splice(0);

test("a reply with buttons goes out with them, as a reply to the command", async () => {
  clear();
  await handle({ message: { message_id: 10, chat, from: ANA, text: "/vs bob 2w" } });
  const [msg] = sent();
  assert.equal(msg.method, "sendMessage");
  assert.equal(msg.chat_id, -1);
  assert.equal(msg.parse_mode, "HTML");
  assert.deepEqual(msg.reply_parameters, { message_id: 10, allow_sending_without_reply: true });
  assert.deepEqual(msg.reply_markup.inline_keyboard, [[
    { text: "Accept", callback_data: "m:a:1", style: "success" },
    { text: "Decline", callback_data: "m:d:1", style: "danger" },
  ]]);
});

test("a button pressed is answered first, then its message changes; the same press twice is no trouble", async () => {
  clear();
  const tap = (from, data, id) => handle({ callback_query: { id, from, data, message: { message_id: 11, chat } } });
  await tap(BOB, "m:a:1", "q1");
  const [answer, edit] = sent();
  assert.deepEqual(answer, { method: "answerCallbackQuery", callback_query_id: "q1", text: "The match is on. Good luck!" });
  assert.equal(edit.method, "editMessageText");
  assert.deepEqual([edit.chat_id, edit.message_id, edit.parse_mode], [-1, 11, "HTML"]);
  assert.match(edit.text, /Match #1 is on\. Good luck\./);
  assert.equal(edit.reply_markup, undefined); // settled: the buttons go

  // Pressed again: already on, the same text again, which Telegram refuses; that's not an error worth more
  await tap(BOB, "m:a:1", "q2");
  assert.deepEqual(sent().map(c => c.method), ["answerCallbackQuery", "editMessageText"]);

  // A button nothing handles any more: answered, and its buttons taken off
  await tap(BOB, "zz:9", "q3");
  assert.deepEqual(sent(), [
    { method: "answerCallbackQuery", callback_query_id: "q3", text: "That button doesn't do anything any more." },
    { method: "editMessageReplyMarkup", chat_id: -1, message_id: 11, reply_markup: { inline_keyboard: [] } },
  ]);

  // Someone else's button: only a note to them, the message stays
  await handle({ message: { message_id: 12, chat, from: ANA, text: "/vs" } });
  sent();
  await tap(BOB, "w:1:bob", "q4");
  assert.deepEqual(sent(), [{ method: "answerCallbackQuery", callback_query_id: "q4", text: "Only the one who started this can pick. Start your own with /vs." }]);
});
