// Talking to Telegram's Bot API with the token from @BotFather

const call = async (method, body = {}) => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Set TELEGRAM_BOT_TOKEN");
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description}`);
  return j.result;
};

// Posts to the group (TELEGRAM_CHAT_ID), with <b> and friends allowed
export const send = (text, chat = process.env.TELEGRAM_CHAT_ID) => {
  if (!chat) throw new Error("Set TELEGRAM_CHAT_ID (find it with --chats)");
  return call("sendMessage", { chat_id: chat, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
};

// The chats the bot has heard from lately (Telegram keeps a day of them)
export async function chats() {
  const updates = await call("getUpdates");
  return [...new Map(updates.flatMap(u => Object.values(u)).filter(v => v?.chat).map(v => [v.chat.id, v.chat])).values()];
}
