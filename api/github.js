// Where GitHub sends a player back after signing in for /private (the GitHub App's callback URL; see bot/private.mjs).
//
//   GET  ?code&state   state is the sealed link from /private: which chat, which player. The code says who signed in.
//                      Someone else's GitHub account stops here. Without the app installed, they're sent to install
//                      it, and come back here after. Then a page asks them to confirm, naming the chat.
//   POST confirm=…     the confirmation, sealed for that player and chat: only now does the chat get to see their
//                      private repositories' names, and the bot says so there
//
// Nothing here works for a link that's expired or been tampered with, and no GitHub token is kept.

import { appConfigured, loginFor, installationOf, installUrl, seal, unseal } from "../bot/githubapp.mjs";
import { store as database } from "../bot/store.mjs";
import { send as telegram } from "../bot/telegram.mjs";
import { html } from "../bot/game.mjs";
import { stopButton } from "../bot/private.mjs";
import { keyboard } from "../bot/keyboard.mjs";

const CONFIRM_MS = 10 * 60e3;
const same = (a, c) => a.toLowerCase() === c.toLowerCase();

// A small page in the site's paper and ink
function page(title, body, status = 200) {
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${html(title)}</title>
<style>
  body { margin: 0; background: #e9e2d2; color: #46433d; font: 15px/1.6 "IBM Plex Mono", ui-monospace, monospace; }
  main { max-width: 34em; margin: 0 auto; padding: 48px 20px; }
  h1 { font-size: 18px; margin: 0 0 16px; }
  p { margin: 0 0 14px; }
  button, .button { display: inline-block; font: inherit; font-weight: 600; padding: 10px 18px; border: 0; color: #e9e2d2; background: #46433d; text-decoration: none; cursor: pointer; }
  .quiet { color: #625d53; font-size: 13px; }
</style></head>
<body><main><h1>${html(title)}</h1>${body}</main></body></html>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "no-referrer" } });
}

const expired = () => page("This link has expired", "<p>Send /private in the Telegram chat again for a new one.</p>", 400);
const notSetUp = () => page("Not set up", "<p>Private repositories aren't set up for this bot yet.</p>", 404);

// The two answers, with the database, Telegram and GitHub to use: the real ones, or stand-ins for the tests
export function makeHandlers({ store = database, send = telegram, github = fetch } = {}) {
  return { GET: request => answer(request, github), POST: request => confirm(request, store, send) };
}
const handlers = makeHandlers();
export function GET(request) { return handlers.GET(request); }
export function POST(request) { return handlers.POST(request); }

async function answer(request, github) {
  if (!appConfigured()) return notSetUp();
  const q = new URL(request.url).searchParams, code = q.get("code"), sealed = q.get("state");
  // Back from installing the app without the link (GitHub doesn't always carry it through)
  if (!sealed) return page("The app is installed", "<p>Go back to the Telegram chat and open the /private link again to finish.</p>");
  const link = unseal(sealed);
  if (!link) return expired();
  if (!code) return page("Sign-in didn't finish", "<p>Open the /private link in the Telegram chat again.</p>", 400);

  let login;
  try { login = await loginFor(code, { request: github, signal: AbortSignal.timeout(10e3) }); }
  catch (e) { console.error(e); return page("Couldn't reach GitHub", "<p>Try the link again in a minute.</p>", 502); }
  if (!login) return page("Sign-in didn't finish", "<p>Open the /private link in the Telegram chat again.</p>", 400);
  if (!same(login, link.player))
    return page("That's a different GitHub account", `<p>You're signed in on GitHub as <b>${html(login)}</b>, but this link is for <b>${html(link.player)}</b>. Only ${html(link.player)} can allow it.</p>`, 403);

  let install;
  try { install = await installationOf(login, { request: github, signal: AbortSignal.timeout(10e3) }); }
  catch (e) { console.error(e); return page("Couldn't reach GitHub", "<p>Try the link again in a minute.</p>", 502); }
  if (!install)
    return page("First, install the app", `<p>Install it on your account and pick the repositories it may read. It can only read them, never change anything.</p>
<p><a class="button" href="${html(`${installUrl()}?state=${encodeURIComponent(sealed)}`)}">Install on GitHub</a></p>
<p class="quiet">GitHub brings you back here after. If it doesn't, open the /private link in Telegram again.</p>`);

  const confirm = seal({ chat: link.chat, title: link.title, player: link.player }, CONFIRM_MS);
  return page("Show your private repositories?", `<p>The names of the private repositories you commit to, and how many commits, will show in the bot's messages in <b>${html(link.title)}</b>, and nowhere else. The calendar page never shows them.</p>
<form method="post"><input type="hidden" name="confirm" value="${html(confirm)}"><p><button type="submit">Allow in ${html(link.title)}</button></p></form>
<p class="quiet">To take it back: /private off in that chat, or uninstall the app on GitHub, which stops it everywhere. If you didn't ask for this, just close this page.</p>`);
}

async function confirm(request, store, send) {
  if (!appConfigured()) return notSetUp();
  const ok = unseal((await request.formData()).get("confirm"));
  if (!ok) return expired();
  // Still a player there under that name: someone taken out since doesn't come back this way
  if (!(await store.players(ok.chat)).some(p => same(p.name, ok.player)))
    return page("Not a player there any more", `<p>${html(ok.player)} isn't playing in ${html(ok.title)} now.</p>`, 409);
  await store.allowPrivate(ok.chat, ok.player);
  try { await send(`<b>${html(ok.player)}</b>'s private repositories now show in this chat.`, ok.chat, keyboard(stopButton(ok.player))); }
  catch (e) { console.error(e); }
  return page("Done", `<p>Your private repositories now show in <b>${html(ok.title)}</b>. You can close this page.</p>
<p class="quiet">To take it back: /private off in that chat, or uninstall the app on GitHub, which stops it everywhere.</p>`);
}
