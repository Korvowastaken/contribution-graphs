// Talking to Telegram's Bot API with the token from @BotFather

export const call = async (method, body = {}) => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Set TELEGRAM_BOT_TOKEN");
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!j.ok) {
    const e = new Error(`Telegram ${method}: ${j.description}`);
    // The bot was taken out of the chat, or the chat is gone: there's no posting there any more
    e.gone = j.error_code === 403 || /chat not found/i.test(j.description);
    // A group that became a supergroup, under its new ID
    e.migrateTo = j.parameters?.migrate_to_chat_id;
    throw e;
  }
  return j.result;
};

// Posts to a chat, with <b> and friends allowed
export const send = (text, chat, extra = {}) =>
  call("sendMessage", { chat_id: chat, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...extra });

// The bot itself (its username), asked once
let self;
export const me = () => (self ??= call("getMe"));

// The chats the bot has heard from lately (Telegram keeps a day of them). Only works while no webhook is set.
export async function chats() {
  const updates = await call("getUpdates");
  return [...new Map(updates.flatMap(u => Object.values(u)).filter(v => v?.chat).map(v => [v.chat.id, v.chat])).values()];
}
