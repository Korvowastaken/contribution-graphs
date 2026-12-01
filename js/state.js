import { PLAYERS, PALETTE, GRAY } from "./config.js";

// Only valid GitHub usernames get through, since names are written into the page
function readPlayers() {
  const q = new URLSearchParams(location.search).get("players");
  const names = (q || "").split(",").map(s => s.trim())
    .filter(s => /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(s))
    .filter((s, i, a) => a.findIndex(t => t.toLowerCase() === s.toLowerCase()) === i);
  return names.length ? names : PLAYERS;
}

export const USERS = readPlayers().map((name, i) => ({ name, i }));

export const state = {
  players: USERS, // the ones whose data loaded
  missing: [],    // the ones whose data didn't
  kind: "week",   // the range on show: "week", "month" or "year"
  offset: 0,      // how many weeks or months back from the current one
  data: null,     // [{ date, counts: [one per player] }]
  focusName: null,
};

// The highlighted player gets the hatched area. Clicking their card picks them, and it's remembered for next time.
try { state.focusName = localStorage.getItem("focus"); } catch (e) {}

export function setFocus(name) {
  state.focusName = name;
  try { localStorage.setItem("focus", name); } catch (e) {}
}

export const focused = () => state.players.find(u => u.name.toLowerCase() === (state.focusName || "").toLowerCase()) || state.players[0];
export const colorOf = u => USERS.length <= PALETTE.length ? PALETTE[u.i] : u === focused() ? PALETTE[0] : GRAY;
