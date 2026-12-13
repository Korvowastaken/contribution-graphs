// Private repositories' names, shown only in the Telegram chats each player allowed, one by one.
//
//   /private        in a chat: a button with a link for you alone, good for 30 minutes. Sign in on GitHub as that
//                   player, install the app on the repositories it may read (the first time), and confirm on a page
//                   that names the chat. Only then does that chat, and no other, see your private repositories' names.
//   /private off    takes it back in that chat, at once; so does the Stop showing button on the bot's messages about it
//
// Uninstalling the app on GitHub stops it in every chat at once. Taking the player or the bot out of a chat forgets
// it there too (store.mjs). The calendar page never shows a private name: it reads only what GitHub shows everyone.
//
// The Telegram username a player joined with isn't proof of who they are (anyone can /addplayer someone with any
// Telegram username), so GitHub is: the confirmation (api/github.js) only goes through for someone signed in on
// GitHub as that player.

import { html } from "./game.mjs";
import { appConfigured, canRead, authorizeUrl, seal, installationOf, privateCommits } from "./githubapp.mjs";
import { button, link } from "./keyboard.mjs";

export const LINK_MS = 30 * 60e3;

const b = name => `<b>${html(name)}</b>`;
const same = (a, c) => a.toLowerCase() === c.toLowerCase();
const sender = (list, from) => from?.username && list.find(p => p.tg && same(p.tg, from.username));
// The red button that takes it back, for that player: "p:o:<GitHub username>"
export const stopButton = name => [[button("Stop showing", `p:o:${name}`, "danger")]];

// /private and /private off
export async function privateCommand({ chat, title, args, from, store }) {
  const me = sender(await store.players(chat), from);
  if (!me) return "Join with /iam <i>your GitHub username</i> first, so the bot knows which player you are.";
  if (args[0] && same(args[0], "off"))
    return (await store.stopPrivate(chat, me.name))
      ? `${b(me.name)}'s private repositories no longer show here.`
      : `${b(me.name)}'s private repositories weren't showing here.`;
  if (args[0]) return "/private shows your private repositories' names in this chat only; /private off stops it.";
  if (!appConfigured()) return "Private repositories aren't set up for this bot yet (see the README: the GitHub App).";
  if ((await store.privateNames(chat)).some(n => same(n, me.name)))
    return { text: `${b(me.name)}'s private repositories already show here.`, buttons: stopButton(me.name) };
  const url = authorizeUrl(seal({ chat, title: title ?? "your chat with the bot", player: me.name }, LINK_MS));
  return {
    text: [`${b(me.name)}: to show your private repositories' names in this chat, and only here, sign in on GitHub as ${b(me.name)} with the button.`, "",
      "It's yours alone and works for 30 minutes. You pick which repositories the app may read, read-only. /private off here takes it back, and uninstalling the app on GitHub stops it everywhere."].join("\n"),
    buttons: [[link("Allow in this chat", url, "success")]],
  };
}

// Stop showing pressed: only that player can, by their Telegram username (taking it back needs no more proof than that)
async function pressStop({ chat, from, args: [, name], store }) {
  const me = sender(await store.players(chat), from);
  if (!me || !same(me.name, name)) return { toast: `Only ${name} can stop this.` };
  const was = await store.stopPrivate(chat, me.name);
  return { toast: "Stopped.", edit: { text: was ? `${b(me.name)}'s private repositories no longer show here.` : `${b(me.name)}'s private repositories weren't showing here.` } };
}
export const PRIVATE_PRESSES = { p: pressStop };

// Each player who allowed this chat gets their private repositories for the day added to player.repos (from
// withRepos in game.mjs), named and marked private; what's left of their private contributions stays a number. Anyone
// whose private repositories can't be read within ms, or who has taken the app off, shows as before. request is fetch,
// or a stand-in for the tests.
export async function withPrivate(players, chat, date, store, { ms = 10e3, request = fetch } = {}) {
  if (!canRead()) return players;
  const allowed = await store.privateNames(chat);
  if (!allowed.length) return players;
  const signal = AbortSignal.timeout(ms);
  return Promise.all(players.map(async p => {
    if (!p.repos || !allowed.some(n => same(n, p.name))) return p;
    try {
      const install = await installationOf(p.name, { request, signal });
      const named = install && (await privateCommits(install.id, p.name, date, { request, signal }));
      if (!named?.length) return p;
      const left = Math.max(0, p.repos.private - named.reduce((s, r) => s + r.commits, 0));
      const repos = [...p.repos.repos, ...named.map(r => ({ ...r, private: true }))].sort((x, y) => y.commits - x.commits);
      return { ...p, repos: { repos, private: left } };
    } catch (e) {
      console.error(`${p.name}'s private repositories: ${e.message}`);
      return p;
    }
  }));
}
