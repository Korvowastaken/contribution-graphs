import { PLAYERS, PALETTE } from "./config.js";
import { USERS, USERNAME, state, duelPair } from "./state.js";
import { $ } from "./util.js";

// The players bar under the header: everyone in the group, a × to take someone out, and + Add player.
// Changes go in the page's address (?players=a,b,c), so sharing the link shares the group, and the page reloads
// with the new list. The group everyone sees by default is the list in js/config.js.

const sameAsConfig = names => names.length === PLAYERS.length && names.every((n, i) => n.toLowerCase() === PLAYERS[i].toLowerCase());

function goTo(names) {
  const url = new URL(location.href);
  url.search = sameAsConfig(names) ? "" : `?players=${names.join(",")}`;
  location.assign(url);
}

export function drawPlayers() {
  const many = USERS.length > PALETTE.length; // past five, players have no color of their own (see colorOf)
  $("player-chips").innerHTML = USERS.map(u => {
    const missing = state.missing.includes(u.name);
    return `<span class="chip${missing ? " missing" : ""}"${missing ? ` title="Couldn't load ${u.name}"` : ""}>` +
      `<i style="background:${many ? "var(--ink)" : PALETTE[u.i]}"></i>${u.name}` +
      (USERS.length > 1 ? `<button type="button" class="chip-x" data-name="${u.name}" aria-label="Take ${u.name} out">×</button>` : "") +
      `</span>`;
  }).join("");
}

export function initPlayers() {
  const form = $("add-form"), input = $("add-name"), msg = $("add-msg"), addBtn = $("add-btn"), submit = form.querySelector('[type="submit"]');
  const say = (text, error) => { msg.textContent = text; msg.classList.toggle("error", !!error); };
  const open = () => { form.hidden = false; addBtn.setAttribute("aria-expanded", "true"); say(""); input.value = ""; input.focus(); };
  const close = () => { form.hidden = true; addBtn.setAttribute("aria-expanded", "false"); addBtn.focus(); };

  addBtn.addEventListener("click", () => (form.hidden ? open() : close()));
  $("add-cancel").addEventListener("click", close);
  form.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); close(); } });

  form.addEventListener("submit", async e => {
    e.preventDefault();
    // Takes a plain username, an @username, or a github.com profile link
    const name = input.value.trim().replace(/^@/, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/.*$/, "");
    if (!USERNAME.test(name)) return say("That isn't a GitHub username: letters, numbers and single hyphens, up to 39 characters.", true);
    if (USERS.some(u => u.name.toLowerCase() === name.toLowerCase())) return say(`${name} is already playing.`, true);
    say(`Checking ${name}…`);
    submit.disabled = true;
    try {
      const r = await fetch(`https://github-contributions-api.jogruber.de/v4/${name}?y=last`);
      if (r.status === 404) return say(`There's no GitHub user called ${name}.`, true);
      if (!r.ok) throw new Error(r.status);
    } catch (err) {
      return say("Couldn't check that name just now: the contribution data didn't answer. Try again in a minute.", true);
    } finally {
      submit.disabled = false;
    }
    // In: put them on the calendar's right side straight away, against whoever is on the left
    const left = duelPair()[0];
    try { localStorage.setItem("duel", JSON.stringify([left ? left.name : USERS[0].name, name])); } catch (err) {}
    say(`Adding ${name}…`);
    goTo([...USERS.map(u => u.name), name]);
  });

  $("player-chips").addEventListener("click", e => {
    const x = e.target.closest(".chip-x");
    if (x) goTo(USERS.map(u => u.name).filter(n => n !== x.dataset.name));
  });
}
