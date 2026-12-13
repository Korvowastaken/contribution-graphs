// The GitHub App's side of private repositories (bot/githubapp.mjs), against a stand-in for GitHub's API

import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.GITHUB_APP_ID = "123";
process.env.GITHUB_APP_SLUG = "test-app";
process.env.GITHUB_APP_CLIENT_ID = "client";
process.env.GITHUB_APP_CLIENT_SECRET = "secret";
// As pasted into one line, with its line breaks written as \n
process.env.GITHUB_APP_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, "\\n");
const { appJwt, appConfigured, seal, unseal, privateCommits, loginFor, installationOf } = await import("../bot/githubapp.mjs");

test("the app signs in with a JWT made with its key, good for ten minutes", () => {
  assert.equal(appConfigured(), true);
  const at = Date.UTC(2026, 11, 13, 12), [head, body, sig] = appJwt(at).split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${body}`).verify(publicKey, sig, "base64url"));
  const claims = JSON.parse(Buffer.from(body, "base64url"));
  assert.deepEqual(claims, { iat: at / 1000 - 60, exp: at / 1000 + 540, iss: "123" });
});

test("a sealed link opens only unchanged and before it expires", () => {
  const token = seal({ chat: -1, player: "ana" }, 60e3, 1000);
  assert.deepEqual(unseal(token, 2000), { chat: -1, player: "ana", exp: 61000 });
  assert.equal(unseal(token, 61000), null); // expired
  const [body, sig] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ chat: -2, player: "ana", exp: 61000 })).toString("base64url");
  assert.equal(unseal(`${forged}.${sig}`, 2000), null);
  assert.equal(unseal(`${body}.${sig.slice(0, -2)}xx`, 2000), null);
  assert.equal(unseal("nonsense", 2000), null);
});

// GitHub as far as these tests go: one installation (7) with three repositories, two of them private
function fakeGitHub({ uninstalled = false } = {}) {
  const asked = [];
  const commits = { "ana/secret": 3, "ana/quiet": 0, "ana/public": 5 };
  const request = async (url, init = {}) => {
    asked.push(`${init.method ?? "GET"} ${url.replace("https://api.github.com", "")}`);
    const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
    const u = new URL(url);
    if (u.pathname === "/app/installations/7/access_tokens") return uninstalled ? json({}, 404) : json({ token: "t7", expires_at: "2099-01-01T00:00:00Z" }, 201);
    if (u.pathname === "/users/ana/installation") return uninstalled ? json({}, 404) : json({ id: 7, account: { login: "ana" } });
    if (u.pathname === "/installation/repositories") {
      // Two pages, to follow the Link header
      if (!u.searchParams.get("page")) return json({ repositories: [
        { full_name: "ana/secret", private: true, pushed_at: "2026-12-12T09:00:00Z" },
        { full_name: "ana/public", private: false, pushed_at: "2026-12-12T09:00:00Z" },
      ] }, 200, { link: '<https://api.github.com/installation/repositories?per_page=100&page=2>; rel="next"' });
      return json({ repositories: [
        { full_name: "ana/quiet", private: true, pushed_at: "2026-12-12T10:00:00Z" },
        { full_name: "ana/old", private: true, pushed_at: "2026-11-01T10:00:00Z" },
      ] });
    }
    const m = u.pathname.match(/^\/repos\/(ana\/\w+)\/commits$/);
    if (m) {
      assert.equal(u.searchParams.get("author"), "ana");
      assert.equal(u.searchParams.get("since"), "2026-12-12T00:00:00Z");
      assert.equal(u.searchParams.get("until"), "2026-12-13T00:00:00Z");
      return json(Array(commits[m[1]]).fill({}));
    }
    if (u.pathname === "/login/oauth/access_token") return json({ access_token: JSON.parse(init.body).code === "good" ? "user-token" : undefined });
    if (u.pathname === "/user") return json({ login: "ana" });
    return json({}, 404);
  };
  return { request, asked };
}

test("counts the day's commits in the private repositories the app may read", async () => {
  const gh = fakeGitHub();
  assert.deepEqual(await privateCommits(7, "ana", "2026-12-12", { request: gh.request }), [{ name: "ana/secret", commits: 3 }]);
  // Public repositories, and private ones not pushed to since the day began, aren't asked about
  assert.ok(!gh.asked.some(a => a.includes("/repos/ana/public/") || a.includes("/repos/ana/old/")));
  assert.deepEqual(await installationOf("ana", { request: gh.request }), { id: 7, account: "ana" });
});

test("an installation that's gone shows nothing private", async () => {
  const gh = fakeGitHub({ uninstalled: true });
  assert.equal(await privateCommits(8, "ana", "2026-12-12", { request: gh.request }), null);
  assert.equal(await installationOf("ana", { request: gh.request }), null);
});

test("signing in on GitHub says who the player is, or nobody for a bad code", async () => {
  const gh = fakeGitHub();
  assert.equal(await loginFor("good", { request: gh.request }), "ana");
  assert.equal(await loginFor("bad", { request: gh.request }), null);
});
