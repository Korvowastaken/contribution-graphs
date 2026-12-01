import { PALETTE } from "./config.js";
import { state, colorOf } from "./state.js";
import { $, dt } from "./util.js";

// A row of circles per player, one per weekday, sized by their average contributions on that day in the range
export function drawBubbles(rows) {
  const { players } = state;
  const names = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
  const avg = players.map((_, s) => names.map((_, d) => {
    const r = rows.filter(r => (dt(r.date).getDay() + 6) % 7 === d);
    return r.reduce((a, x) => a + x.counts[s], 0) / Math.max(1, r.length);
  }));
  const W = Math.max(320, $("bubbles").clientWidth || 980), small = W < 600;
  // Rows get shorter past three players, so the section doesn't grow too tall
  const rowH = (small ? 90 : 130) * (players.length > 3 ? 0.7 : 1);
  const H = rowH * players.length + 40, colW = (W - (small ? 90 : 150)) / 7, left = small ? 90 : 150;
  const rMax = Math.min(colW, rowH) * 0.42, top = Math.max(0.01, ...avg.flat());
  const fs = small ? 9 : 11;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Average contributions per weekday for each person">`;
  players.forEach((u, s) => {
    const cy = rowH / 2 + s * rowH;
    svg += `<text x="0" y="${cy + 4}" font-size="${fs}">${small ? u.name.slice(0, 8) : u.name}</text>`;
    names.forEach((n, d) => {
      const cx = left + colW * d + colW / 2, r = Math.max(2, Math.sqrt(avg[s][d] / top) * rMax);
      svg += `<line x1="${cx}" x2="${cx}" y1="${cy - rowH * 0.46}" y2="${cy + rowH * 0.46}" stroke="var(--faint)" stroke-width="1" opacity="0.5"/>`;
      svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colorOf(u) === PALETTE[0] ? "var(--red-soft)" : colorOf(u)}"><title>${u.name}, ${n}: ${avg[s][d].toFixed(1)} a day</title></circle>`;
    });
  });
  names.forEach((n, d) => svg += `<text x="${left + colW * d + colW / 2}" y="${H - 8}" text-anchor="middle" font-size="${fs}">${n}</text>`);
  svg += `</svg>`;
  $("bubbles").innerHTML = svg;
}
