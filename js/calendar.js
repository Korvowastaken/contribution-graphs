import { RISK_HOURS } from "./config.js";
import { state, duelPair, setDuel, colorOf } from "./state.js";
import { points, streaks, badges, METRICS } from "./stats.js";
import { $, fmt, iso, localToday } from "./util.js";
// GitHub's public graph, the one the data comes from, starts each day at midnight UTC, so east of UTC there's no data
// for today for the first few hours, even if someone has contributed. This says when it arrives.
import { githubDayStarts } from "./dates.js";
import { ICONS } from "./icons.js";
import { initMenu, CARET } from "./menu.js";
import { loadRepos, reposOf, reposLines } from "./repos.js";

// The contribution calendar: one month per page, two players side by side. Each day is a circle shaded by its points
// (see points in stats.js), each week row carries its score between the two, and each player's calendar tab
// shows their streak and today's count. ‹ and › turn the page like a wall calendar. Scores are kept the way
// picked at the top right (state.metric); the shading stays the same whichever it is.

// A day's shade, by its points: the player's color laid over the paper, a little more each step, and at the top step
// deepened toward the ink, so the busiest days still stand out from the merely busy ones
const STEPS = [null, [0.2, 0], [0.5, 0], [1, 0], [1, 0.32]]; // [how much of the color, how much darker]
const PAPER = [233, 226, 210], DEEP = [46, 44, 40];
const shade = (hex, p) => {
  const [a, d] = STEPS[p], c = rgb(hex).split(", ").map(Number);
  return `rgb(${c.map((v, k) => Math.round((PAPER[k] * (1 - a) + v * a) * (1 - d) + DEEP[k] * d)).join(", ")})`;
};
const TURN_MS = 720; // a little longer than the turn itself (700ms in style.css), so it always finishes first
const rgb = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16)).join(", ");
const n = v => v.toLocaleString("en-US");
const plural = (v, word) => `${n(v)} ${word}${v === 1 ? "" : "s"}`;
const BLANK = `<span class="cal-day"><span class="cal-dot blank"></span></span>`;

let turning = null; // { from, to } in months back, while a page turns
export const isTurning = () => !!turning;

const monthStart = back => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth() - back, 1); };
// An earlier month is there to turn to while it still overlaps the loaded year
const canGoBack = back => { const f = monthStart(back); return iso(new Date(f.getFullYear(), f.getMonth(), 0)) >= state.data[0].date; };

// One month, in the parts the calendar is made of: each player's page (a row of days per week and the bottom edge),
// the middle (the month's name and each week's score), and the arrows that sit on the dark band either side.
// Also each side's score for the month.
function page(back, sides) {
  const first = monthStart(back), y = first.getFullYear(), m = first.getMonth();
  const last = new Date(y, m + 1, 0), today = localToday(), score = METRICS[state.metric].of;
  const idx = sides.map(u => u && state.players.indexOf(u));
  const colors = sides.map((u, side) => u && colorOf(u, side));
  // With freezes, the days that froze a streak, and what became of each (see streak.js)
  const ice = sides.map((u, side) => (u && state.streak === "freezes" ? streaks(idx[side]) : null));
  const ICE = { frozen: s => `frozen, ${s.frozen.have} of ${s.frozen.need} to thaw`, thawed: () => "froze · thawed", melted: () => "froze · broke" };
  const pts = [0, 0], contrib = [0, 0], active = [0, 0];
  const dayRows = [[], []], weeks = [];

  for (let mon = new Date(y, m, 1 - (first.getDay() + 6) % 7); mon <= last; mon = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7)) {
    const days = Array.from({ length: 7 }, (_, k) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + k));
    const week = [0, 0];
    let counted = false, live = false;
    const cells = sides.map((u, side) => days.map((day, col) => {
      if (day.getMonth() !== m || !u) return BLANK;
      const date = iso(day), r = state.byDate.get(date), c = r ? r.counts[idx[side]] : 0;
      if (date === today) live = true;
      if (r) { counted = true; week[side] += score(c); pts[side] += score(c); contrib[side] += c; active[side] += c ? 1 : 0; }
      if (!c && date === today) return dot("today", date, u.name, "Today", r ? "nothing yet" : `on GitHub from ${githubDayStarts()}`, side);
      if (!r || (!c && date > today)) return `<span class="cal-day"><span class="cal-dot later"></span></span>`;
      const when = `${fmt(date, { weekday: "short" })} ${fmt(date)}`;
      const mark = ice[side]?.marks.get(date);
      if (!c && mark) return dot(`none ice ${mark}`, date, u.name, when, `nothing · ${ICE[mark](ice[side])}`, side);
      if (!c) return dot("none", date, u.name, when, "nothing", side);
      const p = points(c);
      return dot("", date, u.name, when, `${plural(c, "contribution")} · ${p} pt${p === 1 ? "" : "s"}`, side, `background: ${shade(colors[side], p)}`, true);
    }).join(""));

    const [a, b] = week;
    const shown = !counted ? `<span>·</span>`
      : !sides[1] ? `<b>${n(a)}</b>`
      : `${a >= b ? `<b>${n(a)}</b>` : `<span>${n(a)}</span>`} <span>–</span> ${b >= a ? `<b>${n(b)}</b>` : `<span>${n(b)}</span>`}`;
    const won = counted && !live && sides[1] && a !== b ? `; box-shadow: inset 0 -3px 0 ${colors[a > b ? 0 : 1]}` : "";
    const long = (n(a) + n(b)).length > 5 ? " long" : ""; // big contribution counts get smaller type to fit
    cells.forEach((c, side) => dayRows[side].push(`<div class="cal-days">${c}</div>`));
    weeks.push((row, extra) => `<div class="cal-week${live ? " live" : ""}${long}${extra}" style="grid-column: 2; grid-row: ${row}${won}">${shown}</div>`);
  }

  const title = first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  // Under the month's name, the count the score isn't already showing
  const [what, tally] = state.metric === "contributions" ? ["active days", active] : ["contributions", contrib];
  const totals = sides[1] ? `${n(tally[0])} – ${n(tally[1])} ${what}` : `${n(tally[0])} ${what}`;
  const arrow = side => side
    ? `<button type="button" class="cal-nav" data-dir="1" aria-label="Later month"${back > 0 ? "" : " disabled"}>›</button>`
    : `<button type="button" class="cal-nav" data-dir="-1" aria-label="Earlier month"${canGoBack(back) ? "" : " disabled"}>‹</button>`;
  return {
    back, pts, weeks, rows: weeks.length,
    short: first.toLocaleDateString("en-US", { month: "short" }),
    long: first.toLocaleDateString("en-US", { month: "long" }),
    middle: extra => `<div class="cal-band-mid${extra}" style="grid-column: 2; grid-row: 1"><b>${title}</b><span>${totals}</span></div>`,
    band: s => `<div class="cal-band-side${s ? " right" : ""}" style="grid-column: ${s ? 3 : 1}; grid-row: 1">${arrow(s)}</div>`,
    side: s => `${dayRows[s].join("")}<div class="cal-end"></div>`,
  };
}

// The champion of a month that's over: the one top score of all the players (not just the two on show), kept the
// way picked at the top right. The same rule as the months-won badges (see badges in stats.js): whole months only, so none for
// the current month or for one the data starts partway through, none for a tie, and none without a rival. The bot's
// month result always counts contributions, so with Points or Days picked here the two can name different champions.
function champion(back) {
  if (back <= 0 || state.players.length < 2) return null;
  const first = iso(monthStart(back));
  if (first < state.data[0].date) return null;
  const score = METRICS[state.metric].of, month = first.slice(0, 7), totals = state.players.map(() => 0);
  for (const r of state.data) if (r.date.startsWith(month)) r.counts.forEach((c, i) => (totals[i] += score(c)));
  const top = Math.max(...totals);
  return top > 0 && totals.filter(t => t === top).length === 1 ? state.players[totals.indexOf(top)] : null;
}

// A day: hover, tap or tab to it and its details show, on both players' sides at once; click it to keep them
// showing (see initCalendar). The details open toward the middle of the page so they never run off the screen,
// above the circle on the left player's side and below it on the right's, so the two pairs never cover each other.
// A day with contributions (worked) has room in its details for the repositories they went to (see showRepos).
function dot(kind, date, name, when, detail, side, style = "", worked = false) {
  const label = `${name}, ${when}: ${detail}`;
  return `<span class="cal-day"><button type="button" class="cal-dot${kind ? " " + kind : ""}" data-date="${date}"${worked ? ` data-name="${name}" data-label="${label}"` : ""} aria-pressed="false" aria-label="${label}"${style ? ` style="${style}"` : ""}><span class="cal-tip ${side ? "below at-end" : "above at-start"}" aria-hidden="true"><b>${when}</b><span>${detail}</span>${worked ? `<span class="cal-repos"></span>` : ""}</span></button></span>`;
}

// A player's calendar tab: their name (a picker when there are more players to choose from), streak and today
function tab(u, side) {
  const letters = `<div class="cal-letters">${["M", "T", "W", "T", "F", "S", "S"].map(l => `<span>${l}</span>`).join("")}</div>`;
  if (!u) return `<div><div class="cal-tab"><span class="cal-name">No rival yet</span><span class="cal-today">Add a player to start a duel</span></div>${letters}</div>`;
  const s = state.players.indexOf(u), c = rgb(colorOf(u, side));
  const { current, frozen, canFreeze } = streaks(s), row = state.byDate.get(localToday()), today = row ? row.counts[s] : 0;
  const bg = `background: rgba(${c}, 0.2)`; // a plain tint, so the writing on the tab stays easy to read
  // At risk only near the end of the day: nothing in yet, and RISK_HOURS or fewer left before midnight
  const now = new Date(), hoursLeft = 24 - now.getHours() - now.getMinutes() / 60;
  const late = row && !today && current > 0 && hoursLeft <= RISK_HOURS;
  // With freezes, a miss tonight only freezes the streak while this week's freeze is still there; otherwise it's at risk
  const risk = late && !canFreeze, freezing = late && canFreeze;
  const flag = risk ? " at risk" : frozen ? ` <span title="Frozen">${ICONS.frozen}</span>` : freezing ? " · freezes tonight" : "";
  const line = !row ? `<span class="wide-only">GitHub shows today</span><span class="narrow-only">Today</span> from ${githubDayStarts()}`
    : frozen ? `Frozen: ${frozen.have} of ${frozen.need} to thaw, by ${fmt(frozen.by, { weekday: "short" })}`
    : today ? `${plural(today, "contribution")} today` : "Nothing yet today";
  // With more players than the two on show, the name opens a menu of them all (menu.js)
  const who = side ? "Right player" : "Left player";
  const name = state.players.length > 2
    ? `<span class="menu cal-menu" data-side="${side}" data-menu="pick-${side}">
        <button type="button" class="menu-btn cal-pick" aria-haspopup="listbox" aria-expanded="false" aria-label="${who}: ${u.name}"><span class="menu-current">${u.name}</span>${CARET}</button>
        <ul class="menu-list" role="listbox" aria-label="${who}" tabindex="-1" hidden>${state.players.map((p, i) =>
          `<li role="option" id="pick-${side}-${i}" data-value="${p.name}" aria-selected="${p === u}"><b>${p.name}</b></li>`).join("")}</ul>
      </span>`
    : `<span class="cal-name">${u.name}</span>`;
  return `<div><div class="cal-tab" style="${bg}">
      <span class="line">${name}<span class="cal-streak${risk ? " risk" : frozen || freezing ? " frozen" : ""}">streak ${current}${flag}</span></span>
      <span class="line"><span class="cal-today">${line}</span>${badgeRow(s)}</span>
    </div>${letters}</div>`;
}

// A player's badges, at the end of their tab's second line. Each says what it's for on hover and to screen readers.
function badgeRow(s) {
  const list = badges(s);
  return list.length ? `<span class="cal-badges">${list.map(b =>
    `<span class="badge" title="${b.title}" aria-label="${b.title}">${ICONS[b.icon]}${b.n > 1 ? `<small>${b.n}</small>` : ""}</span>`).join("")}</span>` : "";
}

// The calendar: the tabs, then the sheet. The sheet is a grid of three columns: each player's page on either side,
// the middle with the week scores, and across the top the dark band (the arrows either side, the month's name in the
// middle). Each page spans its rows under the band and lines them up with the sheet's (a subgrid), so the days and
// the week scores stay level. Turning a month turns only the two pages, hinged on the band's bottom edge like a wall
// calendar's binding; the band and the middle stay put, and the middle fades in the month being turned to.
let lastShown = null; // the month the middle showed last time, so it only fades in when it changes
export function drawCalendar() {
  const sides = duelPair(), back = state.monthsBack;
  // Later: each side's page lifts away over the binding. Earlier: the earlier page drops down onto it.
  // The page beneath (cal-under) takes the turning page's shadow.
  const layers = !turning ? [[back, ""]]
    : turning.to < turning.from ? [[turning.to, "cal-under"], [turning.from, "cal-up"]]
    : [[turning.from, "cal-under"], [turning.to, "cal-down"]];
  const pages = layers.map(([b, cls]) => ({ ...page(b, sides), cls }));
  const shown = pages.find(p => p.back === (turning ? turning.to : back));
  const fade = lastShown !== null && lastShown !== shown.back ? " cal-fade" : "";
  lastShown = shown.back;
  const tall = Math.max(...pages.map(p => p.rows));
  const sidePages = s => pages.map(p =>
    `<div class="cal-side${p.cls ? " " + p.cls : ""}" style="grid-column: ${s ? 3 : 1}; grid-row: 2 / span ${p.rows + 1}">${p.side(s)}</div>`).join("");
  const score = sides[1] ? `${n(shown.pts[0])}–${n(shown.pts[1])}` : n(shown.pts[0]);
  // A month that's over has a champion: the score underlined in their color like a won week, and a crown (their name
  // shows on hover and is read out, without taking a line that would make finished months taller)
  const champ = champion(shown.back);
  // In the champion's color when they're one of the two on show; otherwise a plain ink underline, since past five
  // players a color only says which side someone is on, and an off-page champion has no side
  const side = champ ? sides.indexOf(champ) : -1;
  const won = champ ? ` style="text-decoration-color: ${side >= 0 ? colorOf(champ, side) : "var(--ink-strong)"}"` : "";
  const label = !champ ? `<span>${shown.short}</span>`
    : `<span class="champ" title="${champ.name} won ${shown.long}" aria-label="${shown.short}, won by ${champ.name}">${shown.short} ${ICONS.month}</span>`;
  const before = $("cal").querySelector(".cal-sheet")?.offsetHeight;
  $("cal").innerHTML = `
    <div class="cal-grid">
      ${tab(sides[0], 0)}
      <div class="cal-score${fade}${champ ? " has-champ" : ""}"><b${score.length > 5 ? ' class="long"' : ""}${won}>${score}</b><span><span class="unit">${METRICS[state.metric].unit}</span><span class="unit-short">${METRICS[state.metric].short}</span></span>${label}</div>
      ${tab(sides[1], 1)}
    </div>
    <div class="cal-sheet${turning ? (turning.to < turning.from ? " turning-up" : " turning-down") : ""}" style="grid-template-rows: auto repeat(${tall}, auto) auto">
      ${shown.band(0)}${shown.middle(fade)}${shown.band(1)}
      ${sidePages(0)}
      ${shown.weeks.map((w, k) => w(k + 2, fade)).join("")}
      ${sidePages(1)}
    </div>`;
  glideHeight($("cal").querySelector(".cal-sheet"), before);
  // Picking a player for a side (picking the one on the other side swaps them over)
  $("cal").querySelectorAll(".cal-menu").forEach(m => initMenu(m, name => {
    setDuel(+m.dataset.side, name);
    drawCalendar();
    changed();
    $("cal").querySelector(`.cal-menu[data-side="${m.dataset.side}"] .menu-btn`)?.focus();
  }));
  showSelected(); // a selected day stays selected through redraws (a refresh, a new score mode, turning back to it)

  // The key under the calendar: each step half the left player's color and half the right's, as bright as the days
  const tones = sides.filter(Boolean).map((u, side) => colorOf(u, side));
  const step = p => tones.length > 1
    ? `linear-gradient(90deg, ${shade(tones[0], p)} 50%, ${shade(tones[1], p)} 50%)` : shade(tones[0], p);
  $("key-scale").innerHTML = `less <i class="k0"></i>${[1, 2, 3, 4].map(p => `<i style="background: ${step(p)}"></i>`).join("")} more`;
}

// When a month has a different number of weeks than the last, the sheet's height glides to its new size instead of
// jumping, so nothing below it snaps. Growing, the extra row is revealed from the bottom; the top isn't clipped,
// so the turning pages can still rise above it.
function glideHeight(el, from) {
  const to = el.offsetHeight;
  if (!from || Math.abs(from - to) < 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.style.height = `${from}px`;
  el.style.clipPath = "inset(-100vh -100vw 0 -100vw)";
  el.getBoundingClientRect(); // start from the old height
  el.style.transition = "height 380ms cubic-bezier(0.37, 0, 0.18, 1)";
  el.style.height = `${to}px`;
  el.addEventListener("transitionend", () => { el.style.height = el.style.transition = el.style.clipPath = ""; }, { once: true });
}

// Turns to any month (in months back from the current one) with the page-turn: by the arrows, or from the chart.
// `changed` runs once the calendar shows something new, so the chart below can follow it.
let changed = () => {};
let queued = null; // a month asked for during a turn, gone to when it ends
export function goToMonth(to) {
  if (turning) { queued = to; return; }
  const from = state.monthsBack, dir = to < from ? 1 : -1;
  if (to === from || to < 0 || !canGoBack(to - 1)) return;
  const hadFocus = !!document.activeElement?.closest?.(".cal-nav"); // redrawing the page drops focus, so note it first
  turning = { from, to };
  drawCalendar();
  setTimeout(() => {
    state.monthsBack = to;
    turning = null;
    drawCalendar();
    changed();
    // Keep the keyboard where it was: on the same arrow, or the other one if this end is reached
    if (hadFocus) {
      const navs = [...$("cal").querySelectorAll(".cal-nav")];
      (navs.find(b => +b.dataset.dir === dir && !b.disabled) || navs.find(b => !b.disabled))?.focus();
    }
    if (queued !== null) { const next = queued; queued = null; goToMonth(next); }
  }, TURN_MS);
}

// The selected day, as a date: both players' circles for it are ringed and keep their details showing
let selected = null;
function showSelected() {
  $("cal").querySelectorAll(".cal-dot[data-date]").forEach(d => {
    const on = d.dataset.date === selected;
    d.classList.toggle("selected", on);
    d.setAttribute("aria-pressed", on);
  });
  for (const d of $("cal").querySelectorAll(".cal-dot.selected[data-name]")) loadRepos(d.dataset.name, d.dataset.date, showRepos);
  showRepos();
}

// The selected day's repositories, in each player's details, as they arrive (repos.js); screen readers hear them too
function showRepos() {
  for (const d of $("cal").querySelectorAll(".cal-dot.selected[data-name]")) {
    const data = reposOf(d.dataset.name, d.dataset.date), lines = data ? reposLines(d.dataset.name, data) : [];
    d.querySelector(".cal-repos").replaceChildren(...lines.map(text => Object.assign(document.createElement("span"), { textContent: text })));
    d.setAttribute("aria-label", d.dataset.label + (lines.length ? `. ${lines.join(", ")}` : ""));
  }
}
const select = date => { selected = date; showSelected(); };

export function initCalendar(onChange) {
  changed = onChange;
  const cal = $("cal");
  // Hovering or tabbing to a day shows its details on both sides: the same date in the other player's column too
  const pair = (e, on) => {
    const d = e.target.closest(".cal-dot[data-date]");
    if (!d || (!on && d.contains(e.relatedTarget))) return;
    cal.querySelectorAll(`.cal-dot[data-date="${d.dataset.date}"]`).forEach(x => x.classList.toggle("tip-on", on));
  };
  cal.addEventListener("pointerover", e => pair(e, true));
  cal.addEventListener("pointerout", e => pair(e, false));
  cal.addEventListener("focusin", e => pair(e, true));
  cal.addEventListener("focusout", e => pair(e, false));
  // Clicking a day selects it, clicking it again lets go; so does clicking anywhere else, or Esc. Turning the page,
  // changing the score or the players isn't letting go: the day is still selected when its month is back on show.
  document.addEventListener("click", e => {
    if (selected && !e.target.closest(".cal-dot[data-date], .cal-nav, .menu, .board-list button, .board-period")) select(null);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && selected) select(null); });
  cal.addEventListener("click", e => {
    const d = e.target.closest(".cal-dot[data-date]");
    if (d) return select(selected === d.dataset.date ? null : d.dataset.date);
    const b = e.target.closest(".cal-nav");
    if (b && !b.disabled) goToMonth(state.monthsBack - +b.dataset.dir);
  });
}
