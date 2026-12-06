// Wires the page together: loads the data, draws the players bar, the calendar and this year's chart under it,
// and keeps them fresh: every couple of minutes while the page is on screen, and as soon as it's back on screen. Each part of the page lives in its own module; there's no build step, so the
// browser loads these files as they are.
import { REFRESH_MS, TELEGRAM_GROUP } from "./config.js";
import { state, setMetric, setStreak } from "./state.js";
import { initMenu, showChoice } from "./menu.js";
import { METRICS } from "./stats.js";
import { initPlayers, drawPlayers } from "./players.js";
import { load } from "./data.js";
import { drawCalendar, initCalendar, isTurning, goToMonth } from "./calendar.js";
import { drawChart } from "./chart.js";
import { drawBoard, initBoard } from "./board.js";
import { THAW, THAW_DAYS } from "./streak.js";
import { $, fmt, list, localToday } from "./util.js";
import { isNewVersion } from "./version.js";

// The chart follows the calendar: its shading marks the calendar's month, and its "Show in calendar" turns it
const chart = () => drawChart(goToMonth);

function render() {
  const today = localToday();
  $("date").textContent = `${fmt(today, { weekday: "short" })} ${fmt(today)}`;
  $("status").textContent = [state.missing.length ? `Couldn't load ${list(state.missing)}.` : "",
    state.stale.length ? `Couldn't update ${list(state.stale)} just now, so ${state.stale.length > 1 ? "theirs are" : "theirs is"} from earlier; trying again soon.` : ""].filter(Boolean).join(" ");
  drawPlayers();
  // A page turn in progress redraws when it finishes, with whatever data is newest then
  if (!isTurning()) drawCalendar();
  chart();
  drawBoard();
}

// One refresh at a time; `last` is when the newest data arrived
let busy = false, last = 0;
async function refresh() {
  if (busy) return;
  busy = true;
  const result = await load().finally(() => { busy = false; });
  if (result === "failed") {
    // With nothing on the page yet, say so where "Loading…" was and try again soon;
    // once something has loaded, a failed refresh just leaves it on show
    if (!state.data) {
      $("status").textContent = "Couldn't reach the contribution data. Trying again in 30 seconds.";
      setTimeout(refresh, 30 * 1000);
    }
    return;
  }
  last = Date.now();
  $("stamp").textContent = "Updated " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  render();
}

// Score by: Contributions / Points / Days, picked from the menu at the top right, with a line under the header
// saying how it works
function showMetric() {
  showChoice($("metric"), state.metric);
  $("metric-note").textContent = METRICS[state.metric].note;
}
initMenu($("metric"), m => {
  setMetric(m);
  showMetric();
  if (!state.data) return;
  if (!isTurning()) drawCalendar();
  chart();
  drawBoard();
});
showMetric();

// Streak: With freezes / GitHub, picked from the menu next to Score by
const STREAK_NOTES = {
  freezes: `Streaks with freezes: miss a day and the streak freezes instead of breaking. Thaw it with ${THAW} contributions over the next ${THAW_DAYS} days. One freeze a week.`,
  github: "Streaks as GitHub counts them: days in a row, and one missed day breaks it.",
};
// The menu says the rule too, for phones, where the line under the header is left out
$("streak-freezes").querySelector("span").textContent = `Miss a day and it freezes; ${THAW} over the next ${THAW_DAYS} days thaws it. One a week.`;
function showStreakMode() {
  showChoice($("streak"), state.streak);
  $("streak-note").textContent = STREAK_NOTES[state.streak];
}
initMenu($("streak"), s => {
  setStreak(s);
  showStreakMode();
  if (state.data && !isTurning()) drawCalendar();
  drawBoard();
});
showStreakMode();

// The group chat, when its invite link is set in config.js
if (TELEGRAM_GROUP) { $("group-link").href = TELEGRAM_GROUP; $("group-link").hidden = false; }

initPlayers();
drawPlayers();
// The chart and the standings follow the calendar's month and its two players
const follow = () => { chart(); drawBoard(); };
initCalendar(follow);
initBoard(() => { if (!isTurning()) drawCalendar(); follow(); }, goToMonth);
let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => state.data && chart(), 150); });
refresh();

// Fresh numbers every couple of minutes while the page is on screen (in a tab in the background it waits), and
// straight away on coming back to it after a while
setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (Date.now() - last > 30e3) refresh();
  checkVersion();
});

// A new version of the page put live while it's open: offer a reload, rather than reload in the middle of something
async function checkVersion() {
  if ($("update").hidden && await isNewVersion()) $("update").hidden = false;
}
$("update-btn").addEventListener("click", () => location.reload());
setTimeout(checkVersion, 5e3); // notes the files the page opened with
setInterval(() => { if (!document.hidden) checkVersion(); }, 10 * 60e3);
