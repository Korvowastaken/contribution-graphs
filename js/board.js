import { PALETTE } from "./config.js";
import { state, duelPair, setDuel, USERS } from "./state.js";
import { streaks, METRICS } from "./stats.js";
import { ICONS } from "./icons.js";
import { initMenu, CARET } from "./menu.js";
import { $, fmt, iso, dt, localToday } from "./util.js";
import { weekOf } from "./dates.js";
import { loadHistory, yearsOf, loadingHistory } from "./history.js";

// The standings, under the calendar: everyone in the group ranked over this week, the month on show in the calendar,
// or a year (this one so far, or one before it), kept the way picked at the top right. One line each: rank, name, a
// bar against the leader, the score. Clicking someone puts them on the calendar, against whoever is on the left.

const PERIODS = ["week", "month", "year"];
let period = "month";
// The year ranked with Year picked: this one, or one before it (see history.js)
let year = new Date().getFullYear();
try { const p = localStorage.getItem("board"); if (PERIODS.includes(p)) period = p; } catch (e) {}

// The first and last day counted, and the heading, for the period picked
function span() {
  const today = localToday();
  if (period === "week") {
    const from = weekOf(today);
    return { from, to: today, title: "This week", sub: `${fmt(from)} to ${fmt(today)}` };
  }
  if (period === "year") return { from: `${year}-01-01`, to: today, title: year === +today.slice(0, 4) ? `${year} so far` : `${year}`, sub: "" };
  const first = monthStart(state.monthsBack);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0), to = iso(last) < today ? iso(last) : today;
  return { from: iso(first), to, title: monthName(first), sub: "" };
}

const monthStart = back => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth() - back, 1); };
// "December", or "November 2025" for one in another year
const monthName = first => fmt(iso(first), { month: "long" }) + (first.getFullYear() !== new Date().getFullYear() ? ` ${first.getFullYear()}` : "");

// The heading's month or year as a menu (menu.js): [value, name] options, newest first
function titleMenu(what, title, opts, chosen) {
  return `<span class="menu board-pick" data-menu="board-${what}">
    <button type="button" class="menu-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="${what}: ${title}"><span class="menu-current">${title}</span>${CARET}</button>
    <ul class="menu-list" role="listbox" aria-label="${what}" tabindex="-1" hidden>${opts.map(([v, name]) =>
      `<li role="option" id="board-${what.toLowerCase()}-${v}" data-value="${v}" aria-selected="${v === chosen}"><b>${name}</b></li>`).join("")}</ul>
  </span>`;
}

// With Month picked: every month there's data for. Picking one turns the calendar to it, and the standings follow.
function months() {
  const opts = [];
  for (let back = 0; ; back++) {
    const first = monthStart(back), last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    if (iso(last) < state.data[0].date) break;
    opts.push([back, monthName(first)]);
  }
  return opts;
}
let onMonth = () => {};

// With Year picked: this year so far, and every year before it that anyone playing has contributions in
function years() {
  const now = new Date().getFullYear(), all = new Set([now]);
  for (const u of state.players) for (const y of Object.keys(yearsOf(u.name) ?? {})) all.add(+y);
  return [...all].sort((a, b) => b - a).map(y => [y, y === now ? `${y} so far` : `${y}`]);
}

// Days in a row with any contribution, at most, in a list of daily counts
const bestRun = counts => { let best = 0, run = 0; for (const c of counts) { run = c ? run + 1 : 0; best = Math.max(best, run); } return best; };

// A player's color: their own up to five players; past that, the calendar's red and blue for the two on show
function color(u, sides) {
  if (USERS.length <= PALETTE.length) return PALETTE[u.i];
  const side = sides.indexOf(u);
  return side >= 0 ? PALETTE[side] : "var(--ink)";
}

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function drawBoard() {
  const box = $("board");
  // With one player there's nobody to rank
  if (!state.data || state.players.length < 2) { box.hidden = true; return; }
  box.hidden = false;
  // Ranking by Year, the years before this one come from history.js: asked for the first time, they're on the way.
  // A year picked that nobody playing now has anything in goes back to this one.
  if (period === "year") {
    loadHistory(state.players.map(u => u.name), drawBoard);
    if (!loadingHistory() && !years().some(([y]) => y === year)) year = new Date().getFullYear();
  }
  const { from, to, title, sub } = span(), metric = METRICS[state.metric], sides = duelPair();
  const past = period === "year" && year < new Date().getFullYear();
  const rows = state.data.filter(r => r.date >= from && r.date <= to);
  // Each player's days in the period: a count a day, or null for a past year still on the way (or that couldn't load)
  const countsOf = (u, s) => {
    if (!past) return rows.map(r => r.counts[s]);
    const ys = yearsOf(u.name);
    return ys ? ys[year] ?? [] : null;
  };
  const days = past ? (new Date(year, 1, 29).getDate() === 29 ? 366 : 365) : Math.round((dt(to) - dt(from)) / 864e5) + 1;

  const board = state.players.map((u, s) => {
    const counts = countsOf(u, s);
    let score = 0, contrib = 0, active = 0;
    for (const c of counts ?? []) { score += metric.of(c); contrib += c; if (c) active++; }
    return { u, s, score, contrib, active, counts, best: past && counts ? bestRun(counts) : 0 };
  // Anyone whose year is still on the way goes last, with no place yet
  }).sort((a, b) => !a.counts - !b.counts || b.score - a.score || a.u.i - b.u.i);
  const waiting = board.filter(r => !r.counts);
  const top = board[0].score;

  // Equal scores share a place
  const place = board.map(r => (r.counts ? board.findIndex(q => q.counts && q.score === r.score) + 1 : null));
  // The line under each name says what the score doesn't: days active when scoring by contributions or points,
  // contributions when scoring by days
  const detail = r => state.metric === "days" ? plural(r.contrib, "contribution") : `${r.active} of ${days} days`;

  // Redrawing drops the focus, so keep it on the heading's menu when it was there
  const hadFocus = !!document.activeElement?.closest?.(".board-pick");
  if (period === "week") $("board-title").textContent = title;
  else {
    const isMonth = period === "month";
    $("board-title").innerHTML = isMonth ? titleMenu("Month", title, months(), state.monthsBack) : titleMenu("Year", title, years(), year);
    const menu = $("board-title").querySelector(".menu");
    initMenu(menu, v => { if (isMonth) onMonth(+v); else { year = +v; drawBoard(); } });
    if (hadFocus && menu.querySelector(".menu-list").hidden) menu.querySelector(".menu-btn").focus();
  }
  const note = waiting.length ? (loadingHistory() ? `loading ${year}…` : `couldn't load ${waiting.map(r => r.u.name).join(", ")}`) : "";
  $("board-sub").textContent = [sub, metric.unit === "pts" ? "points" : metric.unit, note].filter(Boolean).join(" · ");
  document.querySelectorAll("#board-period button").forEach(b => b.setAttribute("aria-pressed", b.dataset.period === period));

  $("board-list").innerHTML = board.map((r, i) => {
    const c = color(r.u, sides), shown = sides.includes(r.u);
    // This period's streak as it stands; for a year that's over, the longest run in it
    const { current, frozen } = past ? {} : streaks(r.s);
    const streak = past ? `best run ${r.best}` : `streak ${current}${frozen ? ` <span class="ice" title="Frozen">${ICONS.frozen}</span>` : ""}`;
    const width = top ? (r.score / top) * 100 : 0;
    const tied = place.filter(p => p === place[i]).length > 1;
    return `<li class="row${shown ? " shown" : ""}" style="--c: ${c}">
      <button type="button" data-name="${r.u.name}" aria-label="${!r.counts ? `${r.u.name}, ${loadingHistory() ? "loading" : "couldn't load"}` : `${place[i]}${tied ? ", tied" : ""}: ${r.u.name}, ${r.score} ${metric.unit}`}${shown ? ", on the calendar" : ". Show on the calendar"}">
        <span class="rank">${place[i] ?? ""}</span>
        <span class="who"><b>${r.u.name}</b><span>${r.counts ? `${streak} · ${detail(r)}` : "…"}</span></span>
        <span class="bar" aria-hidden="true"><i style="width: ${width}%"></i></span>
        <span class="score">${r.counts ? r.score : "–"}</span>
      </button>
    </li>`;
  }).join("");
}

// onShow runs after someone is put on the calendar, so the calendar and the chart can follow; goToMonth turns the
// calendar to a month picked here
export function initBoard(onShow, goToMonth) {
  onMonth = goToMonth;
  $("board-period").addEventListener("click", e => {
    const b = e.target.closest("button[data-period]");
    if (!b || b.dataset.period === period) return;
    period = b.dataset.period;
    try { localStorage.setItem("board", period); } catch (err) {}
    drawBoard();
  });
  $("board-list").addEventListener("click", e => {
    const b = e.target.closest("button[data-name]");
    if (!b) return;
    const u = state.players.find(p => p.name === b.dataset.name), sides = duelPair();
    if (!sides.includes(u)) { setDuel(1, u.name); onShow(); }
    // Bring the calendar into view, for when the standings are all that's on screen (on a phone, say)
    const cal = $("cal"), top = cal.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight * 0.6) cal.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  });
}
