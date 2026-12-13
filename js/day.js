import { state, duelPair, colorOf } from "./state.js";
import { $, fmt } from "./util.js";
import { loadRepos, reposFor, reposLines } from "./repos.js";

// Under the calendar, while a day is selected: a line with its date and "Details", which drops down the repositories
// each player on show committed to that day (repos.js). Closed at first, and nothing is asked for until it's opened.
// Whether it's open is remembered on this device, so whoever likes the details keeps them, and whoever doesn't never
// sees them.

let day = null;
let open = false;
try { open = localStorage.getItem("dayDetails") === "open"; } catch (e) {}

// Shows the line for this day, or hides it (null)
export function showDay(date) {
  day = date;
  draw();
}

export function initDay() {
  $("day-btn").addEventListener("click", () => {
    open = !open;
    try { localStorage.setItem("dayDetails", open ? "open" : "closed"); } catch (e) {}
    draw();
  });
}

// What a player's column says: their repositories that day, or why there aren't any to show
function linesFor(u, date) {
  const row = state.byDate.get(date), count = row ? row.counts[state.players.indexOf(u)] : 0;
  if (!count) return ["nothing that day"];
  loadRepos(u.name, date, draw);
  const got = reposFor(u.name, date);
  if (got?.data) {
    const lines = reposLines(u.name, got.data);
    // Contributions, but no commits: pull requests, issues or reviews
    return lines.length ? lines : ["no commits, other contributions"];
  }
  return got?.failed ? ["couldn't load the repositories"] : ["loading…"];
}

function draw() {
  const box = $("day");
  box.hidden = !day || !state.data;
  if (box.hidden) return;
  $("day-date").textContent = `${fmt(day, { weekday: "short" })} ${fmt(day)}`;
  $("day-btn").setAttribute("aria-expanded", open);
  const panel = $("day-panel");
  panel.hidden = !open;
  if (!open) return;
  panel.replaceChildren(...duelPair().map((u, side) => {
    const col = document.createElement("div");
    col.className = "day-col";
    if (!u) return col;
    col.style.setProperty("--c", colorOf(u, side));
    const name = document.createElement("b"), list = document.createElement("ul");
    name.append(document.createElement("i"), u.name);
    list.append(...linesFor(u, day).map(text => Object.assign(document.createElement("li"), { textContent: text })));
    col.append(name, list);
    return col;
  }));
}
