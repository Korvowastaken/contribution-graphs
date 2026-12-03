import { PLAYERS, PALETTE } from "./config.js";

// A GitHub username: letters, digits and single hyphens between them, up to 39 characters
export const USERNAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

// The players: ?players=a,b,c in the page's address (how players added on the page are kept), else the list in
// config.js. Only valid GitHub usernames get through, since names are written into the page.
function readPlayers() {
  const q = new URLSearchParams(location.search).get("players");
  const names = (q || "").split(",").map(s => s.trim())
    .filter(s => USERNAME.test(s))
    .filter((s, i, a) => a.findIndex(t => t.toLowerCase() === s.toLowerCase()) === i);
  return names.length ? names : PLAYERS;
}

export const USERS = readPlayers().map((name, i) => ({ name, i }));

export const state = {
  players: USERS,   // the ones whose data loaded
  missing: [],      // the ones whose data didn't
  data: null,       // [{ date, counts: [one per player] }], oldest first
  byDate: new Map(),
  monthsBack: 0,    // the month on show: 0 is the current one
  duel: [],         // the names on the left and right of the calendar
  metric: "contributions", // how to keep score: "contributions", "points" or "days" (see METRICS in stats.js)
  streak: "freezes", // which streak the tabs show: "freezes" (the house rule, see streak.js) or "github" (strict)
};

// The two players in the duel and the way of keeping score are remembered for next time
try { state.duel = JSON.parse(localStorage.getItem("duel")) || []; } catch (e) {}
try { const m = localStorage.getItem("metric"); if (["contributions", "points", "days"].includes(m)) state.metric = m; } catch (e) {}
try { const k = localStorage.getItem("streak"); if (["freezes", "github"].includes(k)) state.streak = k; } catch (e) {}

export function setMetric(m) {
  state.metric = m;
  try { localStorage.setItem("metric", m); } catch (e) {}
}

export function setStreak(k) {
  state.streak = k;
  try { localStorage.setItem("streak", k); } catch (e) {}
}

export function setDuel(side, name) {
  const pair = duelPair().map(u => u && u.name);
  // Picking the player already on the other side swaps the two over
  if (pair[1 - side] && pair[1 - side].toLowerCase() === name.toLowerCase()) pair[1 - side] = pair[side];
  pair[side] = name;
  state.duel = pair;
  try { localStorage.setItem("duel", JSON.stringify(pair)); } catch (e) {}
}

// [left, right]: the remembered pair where they loaded, else the first players in the list.
// With only one player there's no right side.
export function duelPair() {
  const find = n => state.players.find(u => n && u.name.toLowerCase() === n.toLowerCase());
  const left = find(state.duel[0]) || state.players[0];
  const right = [find(state.duel[1]), ...state.players].find(u => u && u !== left) || null;
  return [left, right];
}

// Colors go by place in the list, never by rank, so nobody's color changes when the standings do.
// Past five players there aren't enough distinct colors, so the left side is red and the right blue.
export const colorOf = (u, side) => USERS.length <= PALETTE.length ? PALETTE[u.i] : PALETTE[side];
