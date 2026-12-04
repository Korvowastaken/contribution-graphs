// The page's dropdowns (Streak and Score by at the top, the player on each calendar tab): a button that opens a card
// listing the choices. A listbox in the ARIA sense, so it works from the keyboard and with screen readers: ↓ ↑ (or
// Home, End) move, Enter or Space picks, Esc or Tab closes.
//
// The markup: an element holding a .menu-btn (with a .menu-current inside showing the choice) and a .menu-list of
// role="option" items, each with an id, a data-value and a <b> with its name. A menu that's drawn again (new data
// arriving, the page refreshing) has a data-menu name: if it was open, it opens again where it was.

// The arrow on a menu's button
export const CARET = '<svg class="caret" width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// The open one, if any: opening another, or a click anywhere outside it, closes it
let opened = null;
document.addEventListener("click", e => { if (opened && !opened.root.contains(e.target)) opened.close(false); });

// Wires up the menu in root; onPick(value) is called with the value of the option picked
export function initMenu(root, onPick) {
  const btn = root.querySelector(".menu-btn"), list = root.querySelector(".menu-list");
  const opts = [...list.querySelectorAll('[role="option"]')];
  const self = { root, key: root.dataset.menu, active: () => active };
  let active = 0;

  const mark = () => {
    opts.forEach((o, i) => o.classList.toggle("active", i === active));
    list.setAttribute("aria-activedescendant", opts[active].id);
    opts[active].scrollIntoView({ block: "nearest" });
  };
  const open = (at = null) => {
    opened?.close(false);
    list.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    active = at ?? Math.max(0, opts.findIndex(o => o.getAttribute("aria-selected") === "true"));
    mark();
    list.focus();
    opened = self;
  };
  self.close = (backToButton = true) => {
    if (list.hidden) return;
    list.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    if (opened === self) opened = null;
    if (backToButton) btn.focus();
  };
  const choose = i => {
    self.close();
    if (opts[i].getAttribute("aria-selected") !== "true") onPick(opts[i].dataset.value);
  };

  btn.addEventListener("click", () => (list.hidden ? open() : self.close()));
  // This menu drawn again in place of one that was open: open it again, on the same option
  if (self.key && opened?.key === self.key && !opened.root.isConnected) open(Math.min(opened.active(), opts.length - 1));
  btn.addEventListener("keydown", e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); } });
  list.addEventListener("keydown", e => {
    const keys = {
      ArrowDown: () => { active = (active + 1) % opts.length; mark(); },
      ArrowUp: () => { active = (active - 1 + opts.length) % opts.length; mark(); },
      Home: () => { active = 0; mark(); },
      End: () => { active = opts.length - 1; mark(); },
      Enter: () => choose(active),
      " ": () => choose(active),
      Escape: () => self.close(),
    };
    if (keys[e.key]) { e.preventDefault(); e.stopPropagation(); keys[e.key](); }
    else if (e.key === "Tab") self.close(false);
  });
  list.addEventListener("pointermove", e => {
    const o = e.target.closest('[role="option"]');
    if (o && opts.indexOf(o) !== active) { active = opts.indexOf(o); mark(); }
  });
  list.addEventListener("click", e => { const o = e.target.closest('[role="option"]'); if (o) choose(opts.indexOf(o)); });
}

// Marks the option with this value as the choice, and shows its name on the button
export function showChoice(root, value) {
  for (const o of root.querySelectorAll('[role="option"]')) {
    const on = o.dataset.value === value;
    o.setAttribute("aria-selected", on);
    if (on) root.querySelector(".menu-current").textContent = o.querySelector("b").textContent;
  }
}
