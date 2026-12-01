// Wires the page together: loads the data, draws each part, and handles the controls.
// Each part of the page lives in its own module; there's no build step, so the browser loads these files as they are.
import { REFRESH_MS } from "./config.js";
import { state, focused, setFocus } from "./state.js";
import { load } from "./data.js";
import { drawScores } from "./scores.js";
import { series, drawChart } from "./chart.js";
import { periodOf, rowsIn, canGoBack } from "./periods.js";
import { drawToday } from "./today.js";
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
  const p = periodOf(state.kind, state.offset), rows = rowsIn(p);
  $("period").textContent = p.name;
  $("prev").disabled = !canGoBack(p);
  $("next").disabled = p.offset === 0;
  $("prev").setAttribute("aria-label", `Earlier ${p.kind}`);
  $("next").setAttribute("aria-label", `Later ${p.kind}`);
  $("lead").textContent = `Standings ${p.phrase}.` +
    (p.kind === "year" ? " The chart shows contributions as a 7-day average." : "") +
    (state.missing.length ? ` Couldn't load ${list(state.missing)}.` : "");
  $("weekdays-title").textContent = p.kind === "week" ? "Contributions by day of the week" : "Average contributions by day of the week";
  drawToday();
  drawScores(rows);
  drawChart(rows, series(rows), p);
  drawBubbles(rows);
}

async function refresh() {
  const result = await load();
  if (result === "failed") {
    // With nothing on the page yet, say so where "Loading…" was and try again soon;
    // once something has loaded, a failed refresh just leaves it on show
    if (!state.data) {
      $("lead").textContent = "Couldn't reach the contribution data. Trying again in 30 seconds.";
      setTimeout(refresh, 30 * 1000);
    }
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

// Week, Month or Year starts at the current one; the arrows step back and forward from there
document.querySelectorAll(".kinds button").forEach(b => b.addEventListener("click", () => {
  state.kind = b.dataset.kind;
  state.offset = 0;
  document.querySelectorAll(".kinds button").forEach(o => o.setAttribute("aria-pressed", o === b));
  if (state.data) render();
}));
$("prev").addEventListener("click", () => { state.offset++; render(); });
$("next").addEventListener("click", () => { state.offset = Math.max(0, state.offset - 1); render(); });
let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => state.data && render(), 150); });

header();
refresh();
setInterval(refresh, REFRESH_MS);
