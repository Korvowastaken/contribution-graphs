import { state, duelPair, colorOf } from "./state.js";
import { METRICS } from "./stats.js";
import { $, dt, fmt, iso, localToday } from "./util.js";

// This calendar year under the calendar, January 1 to December 31, for the two players on it, scored the way picked
// at the top right. The line runs up to today; the rest of the year is still to come. Like the original chart, the
// line is a 7-day daily average, so the shape stays readable over a year; in days mode it's how many of the last 7
// days had any contribution. Hovering shows that one day's own numbers. The left player is the hatched area, the
// right the line. The month the calendar is showing is shaded.

const n = v => v.toLocaleString("en-US");

export function drawChart(onPickMonth) {
  const sides = duelPair().filter(Boolean);
  const { data } = state, metric = METRICS[state.metric], days = state.metric === "days";
  // Every date of this year, and the loaded days among them (the loaded year always reaches back past January 1)
  const now = new Date(), year = now.getFullYear(), yearDays = [];
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d = new Date(year, d.getMonth(), d.getDate() + 1)) yearDays.push(iso(d));
  const first = data.findIndex(r => r.date >= yearDays[0]);
  const rows = data.slice(first).filter(r => r.date <= yearDays.at(-1));
  const len = yearDays.length, off = yearDays.indexOf(rows[0].date); // rows[i] is day off + i of the year
  const idx = sides.map(u => state.players.indexOf(u));
  const colors = sides.map((u, side) => colorOf(u, side));
  // Each day's point: the 7 days ending on it (reaching back before the year where there's data), averaged,
  // or in days mode counted
  const vals = rows.map((_, i) => idx.map(s => {
    let sum = 0, k = 0;
    for (let j = Math.max(0, first + i - 6); j <= first + i; j++) { sum += metric.of(data[j].counts[s]); k++; }
    return days ? sum : sum / k;
  }));
  $("trend-title").textContent = `${year} · ${metric.chart}`;

  const W = Math.max(320, $("chart").clientWidth || 980);
  const small = W < 600;
  const fs = small ? 10 : 11;
  const m = { t: small ? 84 : 96, r: 8, b: 36, l: 8 };
  const iw = W - m.l - m.r, ih = (small ? 300 : 420) - m.t - m.b;
  const xAt = k => m.l + (k / (len - 1)) * iw; // day k of the year
  const x = i => xAt(off + i);                  // the loaded day rows[i]

  // Annotations are laid out first: if they need more than one row, the plot moves down to make room
  const labels = placeLabels(rows, vals, sides, x, W, fs);
  const bandH = 3 * (fs + 3) + 12;
  m.t += Math.max(0, ...labels.map(l => l.row)) * bandH;
  const H = m.t + ih + m.b;

  const max = Math.max(1, ...vals.flat()) * 1.05;
  const y = v => m.t + ih - (v / max) * ih;
  const base = m.t + ih;
  const path = s => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v[s]).toFixed(1)}`).join("");

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${year} so far, ${metric.chart}: ${sides[0].name} as a hatched area${sides[1] ? ` and ${sides[1].name} as a line` : ""}">`;
  svg += `<defs><pattern id="hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="9" stroke="${colors[0]}" stroke-opacity="0.35" stroke-width="1"/></pattern></defs>`;

  // The calendar's month, shaded behind the lines (when it's a month of this year)
  const shown = new Date(now.getFullYear(), now.getMonth() - state.monthsBack, 1);
  const inShown = rows.map((r, i) => { const d = dt(r.date); return d.getFullYear() === shown.getFullYear() && d.getMonth() === shown.getMonth() ? i : -1; }).filter(i => i >= 0);
  if (inShown.length) {
    const x0 = x(inShown[0]), x1 = x(inShown.at(-1));
    svg += `<rect x="${x0 - 2}" y="${m.t - 8}" width="${Math.max(4, x1 - x0 + 4)}" height="${base - m.t + 8}" fill="rgba(85, 82, 75, 0.1)"/>`;
  }

  // Left player: the hatched area, with its line; right player: a line on top
  const lineL = path(0);
  svg += `<path d="${lineL}L${x(rows.length - 1)},${base}L${x(0)},${base}Z" fill="${colors[0]}" fill-opacity="0.08"/>`;
  svg += `<path d="${lineL}L${x(rows.length - 1)},${base}L${x(0)},${base}Z" fill="url(#hatch)"/>`;
  svg += `<path d="${lineL}" fill="none" stroke="${colors[0]}" stroke-width="2.5" stroke-linejoin="round"/>`;
  if (sides[1]) svg += `<path d="${path(1)}" fill="none" stroke="${colors[1]}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  // The rest of the year, still to come: a dashed line along the bottom
  if (off + rows.length < len)
    svg += `<line x1="${x(rows.length - 1)}" x2="${xAt(len - 1)}" y1="${base}" y2="${base}" stroke="var(--ink)" stroke-width="1" stroke-dasharray="2 4" opacity="0.6"/>`;

  // Months along the bottom, the whole year (every other one on a phone). One right at either edge lines up inward
  // to stay whole. The calendar's month is always named, in bold, under its shading; on a phone, where only every
  // other month fits, the months either side of it step aside to make room.
  yearDays.forEach((date, k) => {
    const d = dt(date), apart = (d.getFullYear() - shown.getFullYear()) * 12 + d.getMonth() - shown.getMonth();
    const isShown = apart === 0;
    if (d.getDate() === 1 && (!small || isShown || (d.getMonth() % 2 === 0 && Math.abs(apart) !== 1))) {
      const anchor = xAt(k) > W - 20 ? "end" : xAt(k) < 20 ? "start" : "middle";
      svg += `<text x="${xAt(k)}" y="${H - 8}" text-anchor="${anchor}" font-size="${fs}"${isShown ? ' font-weight="600" style="fill: var(--ink-strong)"' : ""}>${fmt(date, { month: "short" })}</text>`;
    }
  });

  // Annotations: labels in rows above the plot, joined to their point by dotted leaders.
  // Labels in a row share a bottom edge, so a leader running sideways passes under the others' text, not through it.
  const lh = fs + 3;
  labels.forEach(l => {
    const ny = y(l.v);
    const labelBottom = fs + 2 + l.row * bandH + 2 * lh + 6, top = labelBottom - 6 - (l.text.length - 1) * lh;
    const anchor = l.x1 <= l.nx + 0.5 ? "end" : l.x0 >= l.nx - 0.5 ? "start" : "middle";
    const tx = anchor === "end" ? l.x1 : anchor === "start" ? l.x0 : (l.x0 + l.x1) / 2;
    if (l.nx < l.x0 || l.nx > l.x1)
      svg += `<line x1="${l.nx > l.x1 ? l.x1 + 4 : l.x0 - 4}" x2="${l.nx}" y1="${labelBottom}" y2="${labelBottom}" stroke="var(--ink)" stroke-width="1" stroke-dasharray="2 3"/>`;
    svg += `<line x1="${l.nx}" x2="${l.nx}" y1="${labelBottom}" y2="${ny - 4}" stroke="var(--ink)" stroke-width="1" stroke-dasharray="2 3"/>`;
    l.text.forEach((t, j) => svg += `<text x="${tx}" y="${top + j * lh}" text-anchor="${anchor}" font-size="${fs}">${t}</text>`);
  });

  svg += `<line id="xhair" y1="${m.t}" y2="${base}" stroke="var(--ink)" stroke-width="1" stroke-dasharray="2 3" opacity="0"/>`;
  // A dot on each line where the pointer is: the line's height there is the 7-day average shown in the details
  sides.forEach((_, s) => svg += `<circle class="avg-dot" r="5" fill="${colors[s]}" stroke="var(--paper)" stroke-width="2" opacity="0"/>`);
  // The whole width takes clicks and taps, so the first and last days of the year aren't on a knife edge
  svg += `<rect id="hit" x="0" y="0" width="${W}" height="${H}" fill="transparent" style="cursor: pointer"/></svg>`;
  $("chart").innerHTML = svg;

  const el = $("chart").querySelector("svg"), tip = $("tooltip"), xh = $("xhair"), plot = $("chart").parentElement;
  const dots = [...el.querySelectorAll(".avg-dot")];
  const at = e => {
    const p = el.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const loc = p.matrixTransform(el.getScreenCTM().inverse());
    // The day of the year under the pointer, as a loaded day; past today it's today, the last one there is
    return Math.max(0, Math.min(rows.length - 1, Math.round(((loc.x - m.l) / iw) * (len - 1)) - off));
  };
  const pinnedAt = () => rows.findIndex(r => r.date === pinned);

  // Hidden, the details box is taken out of the layout entirely, so a stale position can't widen the page
  const hide = () => {
    tip.style.display = "none"; tip.classList.remove("pinned");
    xh.setAttribute("opacity", 0); dots.forEach(d => d.setAttribute("opacity", 0));
  };
  // A day's details: on hover a preview, once clicked they stay open (with buttons) until closed. They give both
  // that day's own number and the line's value there (the 7-day average, or in days mode the count of the last 7),
  // so the line's height and the day's number don't seem to disagree.
  const show = (i, pin) => {
    const cx = x(i);
    xh.setAttribute("x1", cx); xh.setAttribute("x2", cx); xh.setAttribute("opacity", 1);
    dots.forEach((d, s) => { d.setAttribute("cx", cx); d.setAttribute("cy", y(vals[i][s])); d.setAttribute("opacity", 1); });
    const avg = v => (Math.round(v * 10) / 10).toLocaleString("en-US");
    const thatDay = s => {
      const c = rows[i].counts[idx[s]];
      return days ? (c ? "active" : rows[i].date === localToday() ? "not yet" : "no") : n(metric.of(c));
    };
    const heads = days ? ["That day", "Of last 7"] : ["That day", "7-day avg"];
    tip.innerHTML = `<div class="tip-head"><span>${fmt(rows[i].date, { weekday: "short", month: "short", day: "numeric" })}</span>` +
        (pin ? `<button type="button" class="tip-close" aria-label="Close these details">×</button>` : "") + `</div>` +
      `<div class="tip-grid"><span></span><span class="tip-col">${heads[0]}</span><span class="tip-col">${heads[1]}</span>` +
      sides.map((u, s) => `<span class="tip-name"><i style="background:${colors[s]}"></i>${u.name}</span><span class="tip-num">${thatDay(s)}</span><span class="tip-num">${days ? vals[i][s] : avg(vals[i][s])}</span>`).join("") +
      `</div><div class="tip-unit">${days ? "days with any contribution" : metric.unit === "pts" ? "points" : "contributions"}</div>` +
      (pin ? `<button type="button" class="tip-open">Show in calendar ↑</button>` : "");
    tip.classList.toggle("pinned", !!pin);
    tip.style.display = "block";
    const pb = plot.getBoundingClientRect(), sb = el.getBoundingClientRect();
    const px = sb.left - pb.left + (cx / W) * sb.width, tw = tip.offsetWidth;
    // Beside the point, on whichever side it fits, and never past either edge of the chart
    tip.style.left = Math.max(0, Math.min(pb.width - tw, px + 12 + tw > pb.width ? px - tw - 12 : px + 12)) + "px";
    tip.style.top = (m.t / W * sb.width) + "px";
  };
  // The day kept open, if any, else nothing
  const rest = () => { const i = pinnedAt(); if (i >= 0) show(i, true); else hide(); };
  const pin = i => { pinned = rows[i].date; show(i, true); };
  const unpin = () => { pinned = null; hide(); };
  const openInCalendar = () => {
    const d = dt(pinned);
    onPickMonth((now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth());
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    $("cal").scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  };
  rest(); // keeps a day open across redraws (a new score mode, a refresh, a resize)

  // Hovering previews a day only while none is kept open: with one open, its box stays put under the mouse, so its
  // buttons can be reached. Clicking another day moves it there.
  const hit = $("hit");
  hit.addEventListener("pointermove", e => { if (!pinned) show(at(e), false); });
  hit.addEventListener("pointerleave", () => { if (!pinned) hide(); });
  // Click a day to keep its details open; click it again to close them
  hit.addEventListener("click", e => { const i = at(e); if (pinned === rows[i].date) unpin(); else pin(i); });
  tip.onclick = e => {
    if (e.target.closest(".tip-close")) unpin();
    else if (e.target.closest(".tip-open")) openInCalendar();
  };
  // From the keyboard: Tab to the chart, ← → a day (with Shift a week), Enter to open it in the calendar, Esc to close
  el.setAttribute("tabindex", "0");
  el.addEventListener("keydown", e => {
    const i = pinnedAt();
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const step = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 7 : 1);
      pin(i < 0 ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, i + step)));
      e.preventDefault();
    } else if (e.key === "Enter" && i >= 0) openInCalendar();
    else if (e.key === "Escape") unpin();
  });
}

// The day whose details are kept open, as a date, so it survives the chart being redrawn
let pinned = null;
document.addEventListener("keydown", e => { if (e.key === "Escape" && pinned) { pinned = null; const t = $("tooltip"); t.style.display = "none"; t.classList.remove("pinned"); document.getElementById("xhair")?.setAttribute("opacity", 0); document.querySelectorAll("#chart .avg-dot").forEach(d => d.setAttribute("opacity", 0)); } });

// Picks the annotations (each player's busiest week, and the week with the widest gap between them) and gives
// each label a row and an x range. A label takes the spot nearest its point that clears every label and sideways
// leader in its row and every leader dropping from the rows above; if its row has no such spot, it tries the next.
function placeLabels(rows, vals, sides, x, W, fs) {
  const notes = [];
  sides.forEach((u, s) => {
    let bi = 0; vals.forEach((v, i) => { if (v[s] > vals[bi][s]) bi = i; });
    if (vals[bi][s] > 0) notes.push({ i: bi, v: vals[bi][s], text: [`${u.name}'s`, "busiest week", fmt(rows[bi].date)] });
  });
  if (sides.length > 1) {
    const spread = v => Math.abs(v[0] - v[1]);
    let gi = 0; vals.forEach((v, i) => { if (spread(v) > spread(vals[gi])) gi = i; });
    if (spread(vals[gi]) > 0 && !notes.some(nt => Math.abs(nt.i - gi) < rows.length * 0.08))
      notes.push({ i: gi, v: Math.max(...vals[gi]), text: ["Widest gap", fmt(rows[gi].date)] });
  }

  const charW = fs * 0.72, gap = 16, placed = [];
  notes.sort((a, b) => b.v - a.v).forEach(nt => {
    const nx = x(nt.i), bw = Math.max(...nt.text.map(t => t.length)) * charW;
    const natural = nx > W - 120 ? nx - bw : nx < 120 ? nx : nx - bw / 2;
    const off = x0 => Math.max(0, x0 - nx, nx - (x0 + bw));
    // The stretch of the row's bottom edge a sideways leader runs along, from the label to its point
    const seg = x0 => nx < x0 ? [nx, x0] : nx > x0 + bw ? [x0 + bw, nx] : null;
    const crosses = (a, b) => a && b && a[0] < b[1] + 6 && b[0] < a[1] + 6;
    for (let row = 0; ; row++) {
      const inRow = placed.filter(p => p.row === row);
      const leaders = placed.filter(p => p.row < row).map(p => p.nx);
      const fits = x0 => x0 >= 0 && x0 + bw <= W &&
        inRow.every(p => (x0 >= p.x1 + gap || x0 + bw <= p.x0 - gap) && !crosses(seg(x0), p.seg)) &&
        leaders.every(lx => lx < x0 - 6 || lx > x0 + bw + 6);
      const spots = [natural,
        ...inRow.flatMap(p => [p.x0 - gap - bw, p.x1 + gap]),
        ...leaders.flatMap(lx => [lx - 7 - bw, lx + 7])];
      const best = spots.filter(fits).sort((a, b) => off(a) - off(b))[0];
      // A fresh row takes the label unless a leader runs through it; on the fourth row, stop looking and accept an overlap
      if (best !== undefined || row >= 3) {
        const x0 = best !== undefined ? best : natural;
        placed.push({ ...nt, nx, row, x0, x1: x0 + bw, seg: seg(x0) });
        break;
      }
    }
  });
  return placed;
}
