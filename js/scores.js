import { state, focused, colorOf } from "./state.js";
import { points, pointsIn, streaks } from "./stats.js";
import { periodOf, rowsIn } from "./periods.js";
import { $, fmt } from "./util.js";

// The scoreboard: a card per player, ranked by points in the range (see points in stats.js). Equal points share
// a rank; contributions and then list order decide which of them is shown first.
export function drawScores(rows) {
  const { players } = state;
  const f = focused(), n = v => v.toLocaleString();
  const stats = players.map((u, s) => {
    let score = 0, total = 0, active = 0, best = 0, bestDate = null;
    rows.forEach(r => { const c = r.counts[s]; score += points(c); total += c; if (c) active++; if (c > best) { best = c; bestDate = r.date; } });
    return { u, score, total, active, best, bestDate, ...streaks(s) };
  }).sort((a, b) => b.score - a.score || b.total - a.total || a.u.i - b.u.i);
  stats.forEach((st, k) => st.rank = k && st.score === stats[k - 1].score ? stats[k - 1].rank : k + 1);
  const top = stats[0].score, leaders = stats.filter(st => st.score === top).length;
  const runnerUp = stats.find(st => st.score < top);
  const pts = v => `${n(v)} point${v === 1 ? "" : "s"}`;
  const gap = st => players.length === 1 ? ""
    : st.score < top ? `${pts(top - st.score)} behind`
    : leaders === players.length ? "all level"
    : leaders > 1 ? "tied for the lead"
    : `leads by ${pts(top - runnerUp.score)}`;
  const won = lastWeeksWinners();
  const stat = (k, v) => `<span class="stat"><span>${k}</span><span>${v}</span></span>`;
  const dayCount = v => `${v} day${v === 1 ? "" : "s"}`;
  $("scores").innerHTML = stats.map(st => `
    <button type="button" class="card" data-name="${st.u.name}" aria-pressed="${players.length > 1 && st.u === f}" style="--c:${colorOf(st.u)}">
      <span class="who"><span class="rank">${st.rank}</span><span class="name">${st.u.name}</span></span>
      ${won.has(st.u) ? `<span class="won">Won last week</span>` : ""}
      <span class="total">${n(st.score)}<small>pts</small></span>
      <span class="gap">${gap(st)}</span>
      <span class="stats">
        ${stat("Contributions", n(st.total))}
        ${stat("Streak", dayCount(st.current))}
        ${stat("Best streak", dayCount(st.longest))}
        ${stat("Active days", st.active)}
        ${stat("Best day", st.best ? `${n(st.best)} · ${fmt(st.bestDate)}` : "–")}
      </span>
    </button>`).join("");
}

// Whoever scored the most points last week (Monday to Sunday), all of them on a tie. Nobody, if nobody scored
// or there's no one to beat.
function lastWeeksWinners() {
  const { players } = state;
  if (players.length < 2) return new Set();
  const scores = pointsIn(rowsIn(periodOf("week", 1))), top = Math.max(...scores);
  return new Set(top > 0 ? players.filter((_, s) => scores[s] === top) : []);
}
