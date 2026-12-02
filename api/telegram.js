// Vercel runs this when Telegram sends the bot a message (the webhook bot/setup.mjs sets). It only answers Telegram:
// each request has to carry the secret the webhook was set with, so nobody else can make the bot talk.
// On a deployment without TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET it does nothing.

import { handle } from "../bot/commands.mjs";

export async function POST(request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || !process.env.TELEGRAM_BOT_TOKEN) return new Response("Not set up", { status: 404 });
  if (request.headers.get("x-telegram-bot-api-secret-token") !== secret) return new Response("Forbidden", { status: 403 });
  try {
    await handle(await request.json());
  } catch (e) {
    // Still a 200, so Telegram doesn't keep resending a message that can't be answered
    console.error(e);
  }
  return new Response("ok");
}
