import { GRAY } from "./config.js";
import { state, focused, colorOf } from "./state.js";
import { $, dt, fmt } from "./util.js";

// Over a year, a 7-day average keeps the shape readable; shorter ranges show each day
export function series(rows) {
  const { players, data } = state;
  const win = rows.length > 120 ? 7 : 1;
  const first = data.indexOf(rows[0]); // the average at the start of the range reaches back into earlier days
  return rows.map((r, i) => {
    return players.map((_, s) => {
      let sum = 0, k = 0;
      for (let j = i - win + 1; j <= i; j++) {
        const row = j >= 0 ? rows[j] : data[first + j];
        if (row) { sum += row.counts[s]; k++; }
      }
      return sum / Math.max(1, k);
    });
  });
}

// The x axis spans the whole period, so a week or month in progress ends partway across.
// Within it, rows[i] sits at position off + i, where off is how many days of the period come before the first row.
export function drawChart(rows, vals, p) {
  const { players } = state;
  if (!rows.length) {
    $("chart").innerHTML = `<p class="error">No contributions to show for this ${p.kind} yet.</p>`;
    return;
  }
  const W = Math.max(320, $("chart").clientWidth || 980);
  const small = W < 600;
  const fs = small ? 10 : 11;
  const m = { t: small ? 84 : 96, r: 8, b: 36, l: 8 };
  const iw = W - m.l - m.r, ih = (small ? 300 : 420) - m.t - m.b;
  const len = p.dates.length, off = Math.max(0, p.dates.indexOf(rows[0].date));
  const xAt = k => m.l + (k / Math.max(1, len - 1)) * iw;
  const x = i => xAt(i + off);

  // Annotations are laid out first: if they need more than one row, the plot moves down to make room
  const labels = placeLabels(rows, vals, x, W, fs);
  const bandH = 3 * (fs + 3) + 12;
  m.t += Math.max(0, ...labels.map(l => l.row)) * bandH;
  const H = m.t + ih + m.b;

  const max = Math.max(1, ...vals.flat()) * 1.05;
  const y = v => m.t + ih - (v / max) * ih;
  const base = m.t + ih;

  const f = focused(), fi = players.indexOf(f), fc = colorOf(f);
  const others = players.length === 2 ? `${players[1 - fi].name} as a line` : players.length > 2 ? "everyone else as lines" : "";
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily contributions ${p.phrase}, ${f.name} as a hatched area${others ? " and " + others : ""}">`;
  svg += `<defs><pattern id="hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="9" stroke="${fc}" stroke-opacity="0.35" stroke-width="1"/></pattern></defs>`;

  const path = s => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v[s]).toFixed(1)}`).join("");

  // The highlighted player is a hatched area in their own color; the hatching also sets them apart for colorblind readers
  const lineF = path(fi);
  svg += `<path d="${lineF}L${x(rows.length - 1)},${base}L${x(0)},${base}Z" fill="${fc}" fill-opacity="0.08"/>`;
  svg += `<path d="${lineF}L${x(rows.length - 1)},${base}L${x(0)},${base}Z" fill="url(#hatch)"/>`;

  // Everyone else is a line: gray ones at the bottom, then colored ones, then the highlighted player's line on top.
  // Past two players the other colored lines step back, so the highlighted one stands out.
  const recede = players.length > 2;
  const lineAt = s => `<path d="${path(s)}" fill="none" stroke="${colorOf(players[s])}" stroke-width="${colorOf(players[s]) === GRAY ? 1.5 : recede ? 2 : 3}"${recede ? ' stroke-opacity="0.6"' : ""} stroke-linejoin="round" stroke-linecap="round"/>`;
  players.forEach((u, s) => { if (s !== fi && colorOf(u) === GRAY) svg += lineAt(s); });
  players.forEach((u, s) => { if (s !== fi && colorOf(u) !== GRAY) svg += lineAt(s); });
  svg += `<path d="${lineF}" fill="none" stroke="${fc}" stroke-width="2.5" stroke-linejoin="round"/>`;

  // A single day has no line to draw yet, so each player gets a dot
  if (rows.length === 1)
    players.forEach((u, s) => svg += `<circle cx="${x(0)}" cy="${y(vals[0][s])}" r="4" fill="${colorOf(u)}"/>`);

  // X labels: months for a year, every day for a week, a spread of dates for a month
  const label = (k, text) => svg += `<text x="${xAt(k)}" y="${H - 8}" text-anchor="${k === 0 ? "start" : k === len - 1 ? "end" : "middle"}" font-size="${fs}">${text}</text>`;
  if (p.kind === "year") {
    p.dates.forEach((d, k) => {
      if (dt(d).getDate() === 1 && (!small || dt(d).getMonth() % 2 === 0)) label(k, fmt(d, { month: "short" }));
    });
  } else if (p.kind === "week") {
    p.dates.forEach((d, k) => label(k, fmt(d, { weekday: "short" }) + (small ? "" : " " + dt(d).getDate())));
  } else {
    const step = Math.max(1, Math.round((len - 1) / (small ? 4 : 7)));
    for (let k = 0; k < len; k += step)
      if (k === 0 || len - 1 - k >= step * 0.6) label(k, fmt(p.dates[k]));
  }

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
  svg += `<rect id="hit" x="${m.l}" y="0" width="${iw}" height="${H}" fill="transparent"/></svg>`;
  $("chart").innerHTML = svg;

  const el = $("chart").querySelector("svg"), tip = $("tooltip"), xh = $("xhair"), plot = $("chart").parentElement;
  const show = e => {
    const p = el.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const loc = p.matrixTransform(el.getScreenCTM().inverse());
    const i = Math.max(0, Math.min(rows.length - 1, Math.round(((loc.x - m.l) / iw) * (len - 1)) - off));
    const cx = x(i); xh.setAttribute("x1", cx); xh.setAttribute("x2", cx); xh.setAttribute("opacity", 1);
    tip.innerHTML = `<div>${fmt(rows[i].date, { weekday: "short", month: "short", day: "numeric" })}</div>` +
      players.map((u, s) => `<div class="row"${u === f ? ' style="font-weight:500"' : ""}><i style="background:${colorOf(u)}"></i>${u.name}: ${rows[i].counts[s]}</div>`).join("");
    tip.style.opacity = 1;
    const pb = plot.getBoundingClientRect(), sb = el.getBoundingClientRect();
    const px = sb.left - pb.left + (cx / W) * sb.width, tw = tip.offsetWidth;
    tip.style.left = Math.max(0, px + 12 + tw > pb.width ? px - tw - 12 : px + 12) + "px";
    tip.style.top = (m.t / W * sb.width) + "px";
  };
  const hit = $("hit");
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerdown", show);
  hit.addEventListener("pointerleave", () => { tip.style.opacity = 0; xh.setAttribute("opacity", 0); });
}

// Picks the annotations (the biggest peak of the highlighted player and of the top two others in the range,
// and the most lopsided day) and gives each label a row and an x range. A label takes the spot nearest its
// point that clears every label and sideways leader in its row and every leader dropping from the rows above;
// if its row has no such spot, it tries the next.
function placeLabels(rows, vals, x, W, fs) {
  const { players } = state;
  const notes = [];
  const total = s => rows.reduce((a, r) => a + r.counts[s], 0);
  const fi = players.indexOf(focused());
  // Someone with nothing in the range has no busiest day, so they get no label
  [fi, ...players.map((_, s) => s).filter(s => s !== fi).sort((a, b) => total(b) - total(a))].slice(0, 3).filter(s => total(s) > 0).forEach(s => {
    let bi = 0; vals.forEach((v, i) => { if (v[s] > vals[bi][s]) bi = i; });
    notes.push({ i: bi, v: vals[bi][s], text: [`${players[s].name}'s`, `busiest ${rows.length > 120 ? "week" : "day"}`, fmt(rows[bi].date)] });
  });
  if (players.length > 1) {
    const spread = r => Math.max(...r.counts) - Math.min(...r.counts);
    let gi = 0; rows.forEach((r, i) => { if (spread(r) > spread(rows[gi])) gi = i; });
    if (!notes.some(n => Math.abs(n.i - gi) < rows.length * 0.08))
      notes.push({ i: gi, v: Math.max(...vals[gi]), text: ["Widest gap", fmt(rows[gi].date)] });
  }

  const charW = fs * 0.72, gap = 16, placed = [];
  notes.sort((a, b) => b.v - a.v).forEach(n => {
    const nx = x(n.i), bw = Math.max(...n.text.map(t => t.length)) * charW;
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
        placed.push({ ...n, nx, row, x0, x1: x0 + bw, seg: seg(x0) });
        break;
      }
    }
  });
  return placed;
}
