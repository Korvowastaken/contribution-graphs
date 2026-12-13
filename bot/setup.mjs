// Points the bot at the deployed site, once: Telegram then sends every message the bot gets to api/telegram.js,
// and the group's command menu lists the commands.
//
//   node bot/setup.mjs https://your-site.vercel.app    set the webhook and the command menu
//   node bot/setup.mjs --off                           take the webhook off again (needed for --chats)
//
// Needs TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET, the same values as on Vercel. Run it without the secret
// and it makes one up for you to use in both places.

import { randomBytes } from "node:crypto";
import { call, me } from "./telegram.mjs";
import { COMMANDS } from "./commands.mjs";

const arg = process.argv[2];
if (!arg) throw new Error("Usage: node bot/setup.mjs https://your-site.vercel.app  (or --off)");

if (arg === "--off") {
  await call("deleteWebhook");
  console.log("Webhook off. Commands go unanswered until it's set again.");
  process.exit();
}

const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
if (!secret) {
  console.log(`Set TELEGRAM_WEBHOOK_SECRET first, here and on Vercel. Here's a fresh one:\n\n  ${randomBytes(24).toString("hex")}\n`);
  process.exit(1);
}

const url = `${arg.replace(/\/+$/, "")}/api/telegram`;
// my_chat_member: the bot joining a chat (it says hello) or being taken out (it forgets the chat); callback_query:
// a button pressed under one of its messages
await call("setWebhook", { url, secret_token: secret, allowed_updates: ["message", "edited_message", "my_chat_member", "callback_query"] });
await call("setMyCommands", { commands: Object.entries(COMMANDS).map(([command, [, description]]) => ({ command, description })) });
const info = await call("getWebhookInfo");
console.log(`@${(await me()).username} now answers at ${info.url}`);
if (info.last_error_message) console.log(`Telegram's last error reaching it: ${info.last_error_message}`);
