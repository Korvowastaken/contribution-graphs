// Wires the page together: loads the data, draws each part, and handles the controls.
// Each part of the page lives in its own module; there's no build step, so the browser loads these files as they are.
import { REFRESH_MS } from "./config.js";
import { state, focused, setFocus } from "./state.js";
import { load } from "./data.js";
import { drawScores } from "./scores.js";
import { series, drawChart } from "./chart.js";
import { drawBubbles } from "./weekdays.js";
import { $, list } from "./util.js";

function header() {
  const names = state.players.map(u => u.name), f = focused();
  $("title").textContent = "Daily GitHub contributions, " +
    (names.length === 1 ? names[0] : names.length === 2 ? `${f.name} compared to ${names.find(n => n !== f.name)}` :
     names.length <= 4 ? `${list(names)} compared` : `${names.length} players compared`);
  $("who").textContent = list(names);
}

function render() {
  const rows = state.data.slice(-state.days);
  const vals = series(rows);
  $("lead").textContent = `Contributions in the last ${rows.length} days` +
    (rows.length > 120 ? ", the chart drawn as a 7-day average." : ".") +
    (state.missing.length ? ` Couldn't load ${list(state.missing)}.` : "");
  drawScores(rows);
  drawChart(rows, vals);
  drawBubbles(rows);
}

async function refresh() {
  const result = await load();
  if (result === "failed") {
    if (!state.data) $("chart").innerHTML = `<p class="error">Couldn't reach the contribution data. Trying again in 5 minutes.</p>`;
    return;
  }
  if (result === "kept") return;
  $("stamp").textContent = "Updated " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ", refreshes every 5 minutes.";
  header();
  render();
}

// A card highlights its player. The cards get redrawn, so keyboard focus is put back on the one picked.
$("scores").addEventListener("click", e => {
  const b = e.target.closest(".card");
  if (!b || state.players.length < 2) return;
  setFocus(b.dataset.name);
  header();
  render();
  $("scores").querySelector(`[data-name="${state.focusName}"]`)?.focus();
});

document.querySelectorAll(".controls button").forEach(b => b.addEventListener("click", () => {
  state.days = +b.dataset.days;
  document.querySelectorAll(".controls button").forEach(o => o.setAttribute("aria-pressed", o === b));
  if (state.data) render();
}));
let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => state.data && render(), 150); });

header();
refresh();
setInterval(refresh, REFRESH_MS);
