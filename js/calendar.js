import { state, duelPair, setDuel, colorOf } from "./state.js";
import { points, streaks, METRICS } from "./stats.js";
import { $, fmt, iso, localToday } from "./util.js";

// The contribution calendar: one month per page, two players side by side. Each day is a circle shaded by its points
// (see points in stats.js), each week row carries its score between the two, and each player's calendar tab
// shows their streak and today's count. ‹ and › turn the page like a wall calendar. Scores are kept the way
// picked at the top right (state.metric); the shading stays the same whichever it is.

const ALPHA = [0, 0.3, 0.52, 0.76, 1];
const TURN_MS = 640;
const rgb = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16)).join(", ");
const n = v => v.toLocaleString("en-US");
const plural = (v, word) => `${n(v)} ${word}${v === 1 ? "" : "s"}`;
const BLANK = `<span class="cal-day"><span class="cal-dot blank"></span></span>`;

let turning = null; // { from, to } in months back, while a page turns
export const isTurning = () => !!turning;

const monthStart = back => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth() - back, 1); };
// An earlier month is there to turn to while it still overlaps the loaded year
const canGoBack = back => { const f = monthStart(back); return iso(new Date(f.getFullYear(), f.getMonth(), 0)) >= state.data[0].date; };

// One month's page. Returns its markup and each side's score for the month.
function page(back, sides, turnClass) {
  const first = monthStart(back), y = first.getFullYear(), m = first.getMonth();
  const last = new Date(y, m + 1, 0), today = localToday(), score = METRICS[state.metric].of;
  const idx = sides.map(u => u && state.players.indexOf(u));
  const colors = sides.map((u, side) => u && colorOf(u, side));
  const pts = [0, 0], contrib = [0, 0], active = [0, 0];
  let rows = "";

  for (let mon = new Date(y, m, 1 - (first.getDay() + 6) % 7); mon <= last; mon = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7)) {
    const days = Array.from({ length: 7 }, (_, k) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + k));
    const week = [0, 0];
    let counted = false, live = false;
    const cells = sides.map((u, side) => days.map((day, col) => {
      if (day.getMonth() !== m || !u) return BLANK;
      const date = iso(day), r = state.byDate.get(date), c = r ? r.counts[idx[side]] : 0;
      if (date === today) live = true;
      if (r) { counted = true; week[side] += score(c); pts[side] += score(c); contrib[side] += c; active[side] += c ? 1 : 0; }
      if (!c && date === today) return dot("today", date, u.name, "Today", "nothing yet", side);
      if (!r || (!c && date > today)) return `<span class="cal-day"><span class="cal-dot later"></span></span>`;
      const when = `${fmt(date, { weekday: "short" })} ${fmt(date)}`;
      if (!c) return dot("none", date, u.name, when, "nothing", side);
      const p = points(c);
      return dot("", date, u.name, when, `${plural(c, "contribution")} · ${p} pt${p === 1 ? "" : "s"}`, side, `background: rgba(${rgb(colors[side])}, ${ALPHA[p]})`);
    }).join(""));

    const [a, b] = week;
    const shown = !counted ? `<span>·</span>`
      : !sides[1] ? `<b>${n(a)}</b>`
      : `${a >= b ? `<b>${n(a)}</b>` : `<span>${n(a)}</span>`} <span>–</span> ${b >= a ? `<b>${n(b)}</b>` : `<span>${n(b)}</span>`}`;
    const won = counted && !live && sides[1] && a !== b ? ` style="box-shadow: inset 0 -3px 0 ${colors[a > b ? 0 : 1]}"` : "";
    const long = (n(a) + n(b)).length > 5 ? " long" : ""; // big contribution counts get smaller type to fit
    rows += `<div class="cal-grid">
      <div class="cal-days">${cells[0]}</div>
      <div class="cal-week${live ? " live" : ""}${long}"${won}>${shown}</div>
      <div class="cal-days">${cells[1]}</div>
    </div>`;
  }

  const title = first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  // Under the month's name, the count the score isn't already showing
  const [what, tally] = state.metric === "contributions" ? ["active days", active] : ["contributions", contrib];
  const totals = sides[1] ? `${n(tally[0])} – ${n(tally[1])} ${what}` : `${n(tally[0])} ${what}`;
  return { pts, short: first.toLocaleDateString("en-US", { month: "short" }), html: `
    <div class="cal-page${turnClass ? " " + turnClass : ""}">
      <div class="cal-band">
        <button type="button" class="cal-nav" data-dir="-1" aria-label="Earlier month"${canGoBack(back) ? "" : " disabled"}>‹</button>
        <span class="title"><b>${title}</b><span>${totals}</span></span>
        <button type="button" class="cal-nav" data-dir="1" aria-label="Later month"${back > 0 ? "" : " disabled"}>›</button>
      </div>
      ${rows}
      <div class="cal-grid"><div class="cal-end"></div><span></span><div class="cal-end"></div></div>
    </div>` };
}

// A day: hover, tap or tab to it and its details show, on both players' sides at once; click it to keep them
// showing (see initCalendar). The details open toward the middle of the page so they never run off the screen,
// above the circle on the left player's side and below it on the right's, so the two pairs never cover each other.
function dot(kind, date, name, when, detail, side, style = "") {
  return `<span class="cal-day"><button type="button" class="cal-dot${kind ? " " + kind : ""}" data-date="${date}" aria-pressed="false" aria-label="${name}, ${when}: ${detail}"${style ? ` style="${style}"` : ""}><span class="cal-tip ${side ? "below at-end" : "above at-start"}" aria-hidden="true"><b>${when}</b><span>${detail}</span></span></button></span>`;
}

// A player's calendar tab: their name (a picker when there are more players to choose from), streak and today
function tab(u, side) {
  const letters = `<div class="cal-letters">${["M", "T", "W", "T", "F", "S", "S"].map(l => `<span>${l}</span>`).join("")}</div>`;
  if (!u) return `<div><div class="cal-tab"><span class="cal-name">No rival yet</span><span class="cal-today">Add a player to start a duel</span></div>${letters}</div>`;
  const s = state.players.indexOf(u), c = rgb(colorOf(u, side));
  const { current } = streaks(s), row = state.byDate.get(localToday()), today = row ? row.counts[s] : 0;
  const bg = `background: rgba(${c}, 0.2)`; // a plain tint, so the writing on the tab stays easy to read
  const name = state.players.length > 2
    ? `<select class="cal-pick" data-side="${side}" aria-label="${side ? "Right" : "Left"} player">${state.players.map(p =>
        `<option value="${p.name}"${p === u ? " selected" : ""}>${p.name}</option>`).join("")}</select>`
    : `<span class="cal-name">${u.name}</span>`;
  return `<div><div class="cal-tab" style="${bg}">
      <span class="line">${name}<span class="cal-streak${!today && current ? " risk" : ""}">streak ${current}${!today && current ? " at risk" : ""}</span></span>
      <span class="cal-today">${today ? `${plural(today, "contribution")} today` : "Nothing yet today"}</span>
    </div>${letters}</div>`;
}

export function drawCalendar() {
  const sides = duelPair(), back = state.monthsBack;
  let pages;
  if (!turning) pages = [page(back, sides, "")];
  // Later: this month's page lifts away over the binding. Earlier: the earlier page drops down onto it.
  else if (turning.to < turning.from) pages = [page(turning.to, sides, ""), page(turning.from, sides, "cal-up")];
  else pages = [page(turning.from, sides, ""), page(turning.to, sides, "cal-down")];
  const shown = pages.find((_, k) => !turning || (turning.to < turning.from ? k === 0 : k === 1));
  const score = sides[1] ? `${n(shown.pts[0])}–${n(shown.pts[1])}` : n(shown.pts[0]);
  $("cal").innerHTML = `
    <div class="cal-grid">
      ${tab(sides[0], 0)}
      <div class="cal-score"><b${score.length > 5 ? ' class="long"' : ""}>${score}</b><span><span class="unit">${METRICS[state.metric].unit}</span><span class="unit-short">${METRICS[state.metric].short}</span></span><span>${shown.short}</span></div>
      ${tab(sides[1], 1)}
    </div>
    <div class="cal-stage">${pages.map(p => p.html).join("")}</div>`;
  showSelected(); // a selected day stays selected through redraws (a refresh, a new score mode, turning back to it)

  // The key under the calendar: each step half the left player's color and half the right's, as bright as the days
  const tones = sides.filter(Boolean).map((u, side) => rgb(colorOf(u, side)));
  const step = a => tones.length > 1
    ? `linear-gradient(90deg, rgba(${tones[0]}, ${a}) 50%, rgba(${tones[1]}, ${a}) 50%)` : `rgba(${tones[0]}, ${a})`;
  $("key-scale").innerHTML = `less <i class="k0"></i>${ALPHA.slice(1).map(a => `<i style="background: ${step(a)}"></i>`).join("")} more`;
}

// Turns to any month (in months back from the current one) with the page-turn: by the arrows, or from the chart.
// `changed` runs once the calendar shows something new, so the chart below can follow it.
let changed = () => {};
export function goToMonth(to) {
  const from = state.monthsBack, dir = to < from ? 1 : -1;
  if (turning || to === from || to < 0 || !canGoBack(to - 1)) return;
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
    if (selected && !e.target.closest(".cal-dot[data-date], .cal-nav, .metric button, .cal-pick")) select(null);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && selected) select(null); });
  cal.addEventListener("click", e => {
    const d = e.target.closest(".cal-dot[data-date]");
    if (d) return select(selected === d.dataset.date ? null : d.dataset.date);
    const b = e.target.closest(".cal-nav");
    if (b && !b.disabled) goToMonth(state.monthsBack - +b.dataset.dir);
  });
  $("cal").addEventListener("change", e => {
    const sel = e.target.closest(".cal-pick");
    if (!sel) return;
    setDuel(+sel.dataset.side, sel.value);
    drawCalendar();
    changed();
    $("cal").querySelector(`.cal-pick[data-side="${sel.dataset.side}"]`)?.focus();
  });
}
