import { state } from "./state.js";
import { METRICS } from "./stats.js";
import { $ } from "./util.js";

// "Score by", top right: a button that opens a list of the ways to keep score. A listbox in the ARIA sense, so it
// works from the keyboard and with screen readers: ↓ ↑ (or Home, End) move, Enter or Space picks, Esc or Tab closes.

export function initMetricMenu(onPick) {
  const btn = $("metric-btn"), list = $("metric-list"), opts = [...list.querySelectorAll('[role="option"]')];
  let active = 0;

  const mark = () => {
    opts.forEach((o, i) => o.classList.toggle("active", i === active));
    list.setAttribute("aria-activedescendant", opts[active].id);
  };
  const open = () => {
    list.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    active = Math.max(0, opts.findIndex(o => o.dataset.metric === state.metric));
    mark();
    list.focus();
  };
  const close = (backToButton = true) => {
    if (list.hidden) return;
    list.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    if (backToButton) btn.focus();
  };
  const choose = i => { close(); onPick(opts[i].dataset.metric); };

  btn.addEventListener("click", () => (list.hidden ? open() : close()));
  btn.addEventListener("keydown", e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); } });
  list.addEventListener("keydown", e => {
    const keys = {
      ArrowDown: () => { active = (active + 1) % opts.length; mark(); },
      ArrowUp: () => { active = (active - 1 + opts.length) % opts.length; mark(); },
      Home: () => { active = 0; mark(); },
      End: () => { active = opts.length - 1; mark(); },
      Enter: () => choose(active),
      " ": () => choose(active),
      Escape: () => close(),
    };
    if (keys[e.key]) { e.preventDefault(); e.stopPropagation(); keys[e.key](); }
    else if (e.key === "Tab") close(false);
  });
  list.addEventListener("pointermove", e => { const o = e.target.closest('[role="option"]'); if (o) { active = opts.indexOf(o); mark(); } });
  list.addEventListener("click", e => { const o = e.target.closest('[role="option"]'); if (o) choose(opts.indexOf(o)); });
  // A click anywhere else closes it
  document.addEventListener("click", e => { if (!e.target.closest("#metric")) close(false); });
}

// Shows the current choice on the button and in the list, and the line under the header saying how it works
export function showMetric() {
  $("metric-current").textContent = $(`metric-${state.metric}`).querySelector("b").textContent;
  document.querySelectorAll('#metric-list [role="option"]').forEach(o => o.setAttribute("aria-selected", o.dataset.metric === state.metric));
  $("metric-note").textContent = METRICS[state.metric].note;
}
