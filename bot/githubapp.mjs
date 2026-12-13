// The GitHub App that lets a player show the names of their private repositories, in the Telegram groups they allow
// (see private.mjs, and the README for setting it up). A player installs the app on their own account, picking the
// repositories it may read (read-only); the app then reads which of those they committed to on a day.
//
// Here: signing in as the app (a JWT made with its private key), the short-lived token for one installation, finding
// a player's installation, proving who someone is on GitHub (the sign-in during /private), the private repositories
// committed to on a day, and the signed links that carry a request from Telegram to GitHub and back.
//
// Needs GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET and GITHUB_APP_PRIVATE_KEY. Without
// them the app isn't set up: /private says so, and nothing private is ever shown.

import { createHmac, createSign, timingSafeEqual } from "node:crypto";

const API = "https://api.github.com";
const env = () => ({
  id: process.env.GITHUB_APP_ID,
  slug: process.env.GITHUB_APP_SLUG,
  clientId: process.env.GITHUB_APP_CLIENT_ID,
  clientSecret: process.env.GITHUB_APP_CLIENT_SECRET,
  // A key pasted into one line keeps its line breaks as "\n"
  key: process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n"),
});
// Everything needed to read a player's private repositories (the hourly job only has these two)
export const canRead = () => { const e = env(); return !!(e.id && e.key); };
// And to sign players in, for /private
export const appConfigured = () => { const e = env(); return !!(e.id && e.key && e.slug && e.clientId && e.clientSecret); };

const base64url = b => Buffer.from(b).toString("base64url");

// The app's own short proof of who it is, good for ten minutes (backdated a minute, for clocks that differ)
export function appJwt(at = Date.now(), { id, key } = env()) {
  const now = Math.floor(at / 1000);
  const body = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: String(id) }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(key, "base64url")}`;
}

// One call to GitHub's API: the JSON answer, or null for 404 (a player without the app, a repository it can't see).
// request is fetch, or a stand-in for the tests.
async function api(path, auth, { request = fetch, method = "GET", signal } = {}) {
  const r = await request(path.startsWith("http") ? path : API + path, {
    method, signal, headers: { accept: "application/vnd.github+json", authorization: auth, "user-agent": "contribution-graphs", "x-github-api-version": "2022-11-28" },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${method} ${path}: HTTP ${r.status}`);
  return { body: await r.json(), link: r.headers.get("link") ?? "" };
}

// The installation of the app on a player's account, or null if they haven't installed it (or have taken it off)
export async function installationOf(login, opts = {}) {
  const r = await api(`/users/${encodeURIComponent(login)}/installation`, `Bearer ${appJwt()}`, opts);
  return r && { id: r.body.id, account: r.body.account?.login };
}

// A token for one installation, good for an hour; kept for most of that, so a run reading many players asks once each
const tokens = new Map();
async function installationToken(id, opts = {}) {
  const had = tokens.get(id);
  if (had && had.until > Date.now() + 5 * 60e3) return had.token;
  const r = await api(`/app/installations/${id}/access_tokens`, `Bearer ${appJwt()}`, { ...opts, method: "POST" });
  if (!r) return null;
  tokens.set(id, { token: r.body.token, until: Date.parse(r.body.expires_at) });
  return r.body.token;
}

// The next page from a Link header, if there's one
const nextPage = link => link.match(/<([^>]+)>;\s*rel="next"/)?.[1] ?? null;

// The private repositories the player committed to on a day (GitHub's day, in UTC), among those the installation can
// read: [{ name, commits }], most commits first. Commits count on each repository's default branch, as on GitHub's
// graph. Null when the installation is gone (uninstalled): then nothing private shows anywhere.
export async function privateCommits(installation, login, date, opts = {}) {
  const token = await installationToken(installation, opts);
  if (!token) return null;
  const auth = `token ${token}`, start = `${date}T00:00:00Z`;
  const until = new Date(Date.parse(start) + 864e5).toISOString().replace(".000", "");
  // The private repositories pushed to since the day began: only those can have commits from it
  const repos = [];
  for (let url = "/installation/repositories?per_page=100"; url;) {
    const r = await api(url, auth, opts);
    if (!r) return null;
    repos.push(...r.body.repositories.filter(x => x.private && x.pushed_at >= start));
    url = nextPage(r.link);
  }
  const counted = await Promise.all(repos.map(async repo => {
    let commits = 0;
    for (let url = `/repos/${repo.full_name}/commits?author=${encodeURIComponent(login)}&since=${start}&until=${until}&per_page=100`; url;) {
      const r = await api(url, auth, opts);
      if (!r) break; // an empty repository, or one taken out of the installation just now
      commits += r.body.length;
      url = nextPage(r.link);
    }
    return { name: repo.full_name, commits };
  }));
  return counted.filter(r => r.commits).sort((a, b) => b.commits - a.commits || (a.name < b.name ? -1 : 1));
}

// Signing in on GitHub as the app (the user authorization of a GitHub App): where to send the player, and, with the
// code GitHub sends back, who they are. The token that comes with it is only used for that, then dropped.
export const authorizeUrl = state => `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(env().clientId)}&state=${encodeURIComponent(state)}`;
export const installUrl = () => `https://github.com/apps/${env().slug}/installations/new`;

export async function loginFor(code, { request = fetch, signal } = {}) {
  const { clientId, clientSecret } = env();
  const r = await request("https://github.com/login/oauth/access_token", {
    method: "POST", signal,
    headers: { accept: "application/json", "content-type": "application/json", "user-agent": "contribution-graphs" },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
  });
  const { access_token: token } = await r.json();
  if (!token) return null;
  const me = await api("/user", `Bearer ${token}`, { request, signal });
  return me?.body.login ?? null;
}

// Signed, expiring messages carried in links and forms: base64url(JSON).signature. Signed with a key made from the
// app's client secret, which only the server has, so nobody can forge a link for a player or a group.
const signer = () => createHmac("sha256", `private-repos:${env().clientSecret}`);
export function seal(data, ms, at = Date.now()) {
  const body = base64url(JSON.stringify({ ...data, exp: at + ms }));
  return `${body}.${signer().update(body).digest("base64url")}`;
}
// The data, or null if the signature is wrong or it has expired
export function unseal(token, at = Date.now()) {
  const [body, sig] = String(token).split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(signer().update(body).digest("base64url")), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString());
    return data.exp > at ? data : null;
  } catch (e) { return null; }
}
