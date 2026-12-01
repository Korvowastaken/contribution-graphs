// Wires the page together: loads the data and draws the calendar, and refreshes both every 5 minutes.
// Each part of the page lives in its own module; there's no build step, so the browser loads these files as they are.
import { REFRESH_MS } from "./config.js";
import { METRICS } from "./stats.js";
import { state, setMetric } from "./state.js";
import { load } from "./data.js";
import { drawCalendar, initCalendar, isTurning } from "./calendar.js";
import { $, fmt, list, localToday } from "./util.js";

function render() {
  const today = localToday();
  $("date").textContent = `${fmt(today, { weekday: "short" })} ${fmt(today)}`;
  $("who").textContent = list(state.players.map(u => u.name));
  $("status").textContent = state.missing.length ? `Couldn't load ${list(state.missing)}.` : "";
  // A page turn in progress redraws when it finishes, with whatever data is newest then
  if (!isTurning()) drawCalendar();
}

async function refresh() {
  const result = await load();
  if (result === "failed") {
    // With nothing on the page yet, say so where "Loading…" was and try again soon;
    // once something has loaded, a failed refresh just leaves it on show
    if (!state.data) {
      $("status").textContent = "Couldn't reach the contribution data. Trying again in 30 seconds.";
      setTimeout(refresh, 30 * 1000);
    }
    return;
  }
  if (result === "kept") return;
  $("stamp").textContent = "Updated " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ", refreshes every 5 minutes.";
  render();
}

// Score by: Points / Contributions / Days
const metricButtons = document.querySelectorAll(".metric button");
const showMetric = () => {
  metricButtons.forEach(b => b.setAttribute("aria-pressed", b.dataset.metric === state.metric));
  $("metric-note").textContent = METRICS[state.metric].note;
};
metricButtons.forEach(b => b.addEventListener("click", () => {
  setMetric(b.dataset.metric);
  showMetric();
  if (state.data && !isTurning()) drawCalendar();
}));
showMetric();

initCalendar();
refresh();
setInterval(refresh, REFRESH_MS);
