// Buttons under the bot's messages (Telegram's inline keyboards). A reply to a command is either text, or
// { text, buttons }: buttons in rows, each made here. A button either opens a link or, pressed, comes back to the bot
// as its data, a short string like "m:a:3" (at most 64 bytes), handled by press in commands.mjs.
//
// style colors a button: "success" green, for going ahead; "danger" red, for turning down or taking out; "primary"
// blue. Left out, it's the app's usual color.

export const button = (text, data, style) => ({ text, callback_data: data, ...(style && { style }) });
export const link = (text, url, style) => ({ text, url, ...(style && { style }) });

// Telegram's reply_markup for some rows of buttons, or nothing for none
export const keyboard = rows => (rows?.length ? { reply_markup: { inline_keyboard: rows } } : {});

// The rows for a list of buttons, a few to a row
export const rows = (list, per = 2) => Array.from({ length: Math.ceil(list.length / per) }, (_, i) => list.slice(i * per, i * per + per));
