// Private repositories (bot/private.mjs, api/github.js): shown only in the chats each player allowed, after signing in
// on GitHub as themselves, and easy to take back. Against stand-ins for Redis, Telegram and GitHub.

import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { makeStore } from "../bot/store.mjs";
import { fakeRedis } from "./fake-redis.mjs";

process.env.GH_APP_ID = "123";
process.env.GH_APP_SLUG = "test-app";
process.env.GH_APP_CLIENT_ID = "client";
process.env.GH_APP_CLIENT_SECRET = "secret";
process.env.GH_APP_PRIVATE_KEY = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
const { answer, press } = await import("../bot/commands.mjs");
const { withPrivate } = await import("../bot/private.mjs");
const { makeHandlers } = await import("../api/github.js");
const { seal, unseal } = await import("../bot/githubapp.mjs");

const DAY = "2026-12-12";
const SAM = { first_name: "Sam", username: "sam_tg" };

// GitHub as far as these tests go: ana has the app installed (7), with one private repository she committed to on DAY;
// bob doesn't. Signing in with the code "ana" or "bob" is that person.
function fakeGitHub({ installed = true } = {}) {
  return async (url, init = {}) => {
    const u = new URL(url), json = (body, status = 200) => new Response(JSON.stringify(body), { status });
    if (u.pathname === "/login/oauth/access_token") return json({ access_token: `token-${JSON.parse(init.body).code}` });
    if (u.pathname === "/user") return json({ login: init.headers.authorization.replace("Bearer token-", "") });
    if (u.pathname === "/users/ana/installation") return installed ? json({ id: 7, account: { login: "ana" } }) : json({}, 404);
    if (u.pathname === "/app/installations/7/access_tokens") return installed ? json({ token: "t7", expires_at: "2099-01-01T00:00:00Z" }, 201) : json({}, 404);
    if (u.pathname === "/installation/repositories") return json({ repositories: [{ full_name: "ana/secret", private: true, pushed_at: `${DAY}T09:00:00Z` }] });
    if (u.pathname === "/repos/ana/secret/commits") return json([{}, {}, {}]);
    return json({}, 404);
  };
}

// Two chats where ana plays, as @sam_tg; her day: 9 contributions, 4 to a public repository and 5 private
async function setup() {
  const store = makeStore(fakeRedis());
  const days = async () => new Map([[DAY, 9]]);
  // The reply as { text, buttons }, or just its text
  const ask = (chat, text, from = SAM, title = `Chat ${chat}`) => {
    const [command, ...args] = text.slice(1).split(/\s+/);
    return answer({ chat, title, command, args, from }, { store, days }).then(r => (typeof r === "string" ? { text: r } : r));
  };
  const say = (...a) => ask(...a).then(r => r.text);
  const tap = (chat, data, from = SAM) => press({ chat, from, data }, { store, days });
  await say(-1, "/iam ana");
  await say(-2, "/iam ana");
  const ana = { name: "ana", tg: "sam_tg", days: new Map([[DAY, 9]]), repos: { repos: [{ name: "ana/site", commits: 4 }], private: 5 } };
  return { store, say, ask, tap, ana };
}

test("/private needs a player who joined, and an app that's set up; its link is for that player and chat", async () => {
  const { say, ask } = await setup();
  assert.match(await say(-1, "/private", { first_name: "Kim", username: "kim_tg" }), /^Join with \/iam/);
  const slug = process.env.GH_APP_SLUG;
  delete process.env.GH_APP_SLUG;
  assert.match(await say(-1, "/private"), /aren't set up/);
  process.env.GH_APP_SLUG = slug;
  const { buttons: [[allow]] } = await ask(-1, "/private", SAM, "The Team");
  assert.deepEqual([allow.text, allow.style], ["Allow in this chat", "success"]);
  const url = new URL(allow.url);
  assert.equal(url.origin + url.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "client");
  const link = unseal(url.searchParams.get("state"));
  assert.deepEqual({ ...link, exp: undefined }, { chat: -1, title: "The Team", player: "ana", exp: undefined });
});

test("allowed in one chat, private repositories show there and nowhere else", async () => {
  const { store, ana } = await setup();
  await store.allowPrivate(-1, "ana");
  const request = fakeGitHub();
  const [here] = await withPrivate([ana], -1, DAY, store, { request });
  assert.deepEqual(here.repos, { repos: [{ name: "ana/site", commits: 4 }, { name: "ana/secret", commits: 3, private: true }], private: 2 });
  const [there] = await withPrivate([ana], -2, DAY, store, { request });
  assert.deepEqual(there.repos, ana.repos);
  // Taking the app off on GitHub stops it everywhere, at once
  const [gone] = await withPrivate([ana], -1, DAY, store, { request: fakeGitHub({ installed: false }) });
  assert.deepEqual(gone.repos, ana.repos);
});

test("taken back by /private off, by taking the player out, and when the bot leaves; a new group ID keeps it", async () => {
  const { store, say, ask, tap } = await setup();
  await store.allowPrivate(-1, "ana");
  const shown = await ask(-1, "/private");
  assert.match(shown.text, /already show here/);
  assert.deepEqual(shown.buttons, [[{ text: "Stop showing", callback_data: "p:o:ana", style: "danger" }]]);
  // The Stop showing button: only for that player
  assert.deepEqual(await tap(-1, "p:o:ana", { first_name: "Kim", username: "kim_tg" }), { toast: "Only ana can stop this." });
  assert.deepEqual(await tap(-1, "p:o:ana"), { toast: "Stopped.", edit: { text: "<b>ana</b>'s private repositories no longer show here." } });
  assert.deepEqual(await store.privateNames(-1), []);
  await store.allowPrivate(-1, "ana");
  assert.match(await say(-1, "/private off"), /no longer show here/);
  assert.match(await say(-1, "/private off"), /weren't showing here/);
  assert.deepEqual(await store.privateNames(-1), []);

  await store.allowPrivate(-1, "ana");
  await say(-1, "/removeplayer ana");
  assert.deepEqual(await store.privateNames(-1), []);

  await store.allowPrivate(-2, "ana");
  await store.move(-2, -200);
  assert.deepEqual(await store.privateNames(-200), ["ana"]);
  assert.deepEqual(await store.privateNames(-2), []);
  await store.forget(-200);
  assert.deepEqual(await store.privateNames(-200), []);
});

test("the confirmation goes through only for that player, signed in on GitHub, and only for that chat", async () => {
  const { store } = await setup();
  const sent = [];
  const { GET, POST } = makeHandlers({ store, send: async (text, chat, extra) => sent.push({ chat, text, buttons: extra.reply_markup.inline_keyboard }), github: fakeGitHub() });
  const get = (code, state) => GET(new Request(`https://site/api/github?${new URLSearchParams({ ...(code && { code }), ...(state && { state }) })}`));
  const post = confirm => POST(new Request("https://site/api/github", { method: "POST", body: new URLSearchParams({ confirm }) }));
  const state = seal({ chat: -1, title: "The Team", player: "ana" }, 60e3);

  assert.match(await (await get(null, null)).text(), /The app is installed/);
  assert.equal((await get("ana", "forged.link")).status, 400);
  const other = await get("bob", state);
  assert.equal(other.status, 403);
  assert.match(await other.text(), /signed in on GitHub as <b>bob<\/b>, but this link is for <b>ana<\/b>/);

  const page = await (await get("ana", state)).text();
  assert.match(page, /in <b>The Team<\/b>, and nowhere else/);
  const confirm = page.match(/name="confirm" value="([^"]+)"/)[1];
  assert.deepEqual(await store.privateNames(-1), []); // not before the click
  assert.equal((await post(`${confirm}x`)).status, 400);
  assert.match(await (await post(confirm)).text(), /now show in <b>The Team<\/b>/);
  assert.deepEqual(await store.privateNames(-1), ["ana"]);
  assert.deepEqual(await store.privateNames(-2), []);
  assert.deepEqual(sent, [{ chat: -1, text: "<b>ana</b>'s private repositories now show in this chat.", buttons: [[{ text: "Stop showing", callback_data: "p:o:ana", style: "danger" }]] }]);

  // Taken out of the chat since: the old confirmation doesn't bring it back
  await store.stopPrivate(-1, "ana");
  await store.removePlayer(-1, "ana");
  assert.equal((await post(confirm)).status, 409);
  assert.deepEqual(await store.privateNames(-1), []);
});

test("without the app on their account, the player is sent to install it, and brought back with the same link", async () => {
  const { store } = await setup();
  const { GET } = makeHandlers({ store, send: async () => {}, github: fakeGitHub({ installed: false }) });
  const state = seal({ chat: -1, title: "The Team", player: "ana" }, 60e3);
  const page = await (await GET(new Request(`https://site/api/github?code=ana&state=${state}`))).text();
  assert.match(page, /First, install the app/);
  assert.ok(page.includes(`href="https://github.com/apps/test-app/installations/new?state=${state}"`));
});
