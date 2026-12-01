import { state, focused, colorOf } from "./state.js";
import { streaks } from "./stats.js";
import { $, fmt } from "./util.js";

// The scoreboard: a card per player, everyone ranked by contributions in the range. Equal totals share a rank;
// active days and then list order decide which of them is shown first.
export function drawScores(rows) {
  const { players } = state;
  const f = focused(), n = v => v.toLocaleString();
  const stats = players.map((u, s) => {
    let total = 0, active = 0, best = 0, bestDate = null;
    rows.forEach(r => { const c = r.counts[s]; total += c; if (c) active++; if (c > best) { best = c; bestDate = r.date; } });
    return { u, total, active, best, bestDate, ...streaks(s) };
  }).sort((a, b) => b.total - a.total || b.active - a.active || a.u.i - b.u.i);
  stats.forEach((st, k) => st.rank = k && st.total === stats[k - 1].total ? stats[k - 1].rank : k + 1);
  const top = stats[0].total, leaders = stats.filter(st => st.total === top).length;
  const runnerUp = stats.find(st => st.total < top);
  const gap = st => players.length === 1 ? "contributions"
    : st.total < top ? `${n(top - st.total)} behind`
    : leaders === players.length ? "all level"
    : leaders > 1 ? "tied for the lead"
    : `leads by ${n(top - runnerUp.total)}`;
  const stat = (k, v) => `<span class="stat"><span>${k}</span><span>${v}</span></span>`;
  const dayCount = v => `${v} day${v === 1 ? "" : "s"}`;
  $("scores").innerHTML = stats.map(st => `
    <button type="button" class="card" data-name="${st.u.name}" aria-pressed="${players.length > 1 && st.u === f}" style="--c:${colorOf(st.u)}">
      <span class="who"><span class="rank">${st.rank}</span><span class="name">${st.u.name}</span></span>
      <span class="total">${n(st.total)}</span>
      <span class="gap">${gap(st)}</span>
      <span class="stats">
        ${stat("Streak", dayCount(st.current))}
        ${stat("Best streak", dayCount(st.longest))}
        ${stat("Active days", st.active)}
        ${stat("Best day", st.best ? `${n(st.best)} · ${fmt(st.bestDate)}` : "–")}
      </span>
    </button>`).join("");
}
