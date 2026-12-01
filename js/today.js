import { state, colorOf } from "./state.js";
import { streaks } from "./stats.js";
import { $, fmt, localToday } from "./util.js";

// Who has contributed today (in the viewer's own time zone), and whose streak ends at midnight if they don't.
// It doesn't depend on the week, month or year on show. Each line is name, today's count, streak, in columns
// that line up across players.
export function drawToday() {
  const { players, data } = state;
  const today = localToday(), row = data.find(r => r.date === today);
  const items = players.map((u, s) => ({ u, count: row ? row.counts[s] : 0, streak: streaks(s).current }));
  const done = items.filter(it => it.count).length;
  const status = it => !it.streak ? "no streak"
    : it.count ? `${it.streak}-day streak`
    : `<b>${it.streak}-day streak at risk</b>`;
  $("today").innerHTML = `
    <p class="today-head"><span>Today · ${fmt(today, { weekday: "short" })} ${fmt(today)}</span>
      <span>${players.length > 1 ? `${done} of ${players.length} have contributed` : ""}</span></p>
    <ul class="today-list${players.length > 4 ? " many" : ""}">${items.map(it => `
      <li><span class="name"><i style="background:${colorOf(it.u)}"></i>${it.u.name}</span>
        <span class="count${it.count ? " done" : ""}">${it.count.toLocaleString()}</span>
        <span class="status">${status(it)}</span></li>`).join("")}
    </ul>`;
}
