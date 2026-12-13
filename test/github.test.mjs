import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCalendar, parseActivity } from "../bot/github.mjs";

// A calendar page shaped like GitHub's: a <td> per day, its count in a <tool-tip> elsewhere on the page, days in
// week columns rather than date order
function page(counts) {
  const start = Date.UTC(2025, 11, 14), cells = [], tips = [];
  counts.forEach((n, i) => {
    const date = new Date(start + i * 864e5).toISOString().slice(0, 10), id = `contribution-day-component-${i % 7}-${Math.floor(i / 7)}`;
    cells.push(`<td tabindex="0" data-ix="${Math.floor(i / 7)}" style="width: 10px" data-date="${date}" id="${id}" data-level="${Math.min(n, 4)}" role="gridcell" class="ContributionCalendar-day"></td>`);
    tips.push(`<tool-tip id="tooltip-${i}" for="${id}" popover="manual" class="sr-only position-absolute">${n ? `${n.toLocaleString("en-US")} contribution${n === 1 ? "" : "s"}` : "No contributions"} on some day.</tool-tip>`);
  });
  // GitHub lays the days out a weekday per row, so they come in that order, not by date
  const rows = [0, 1, 2, 3, 4, 5, 6].map(r => cells.filter((_, i) => i % 7 === r).join(""));
  return `<table><tbody>${rows.map(r => `<tr>${r}</tr>`).join("")}</tbody></table>${tips.join("\n")}`;
}

test("reads each day's count from its tooltip, in date order", () => {
  const counts = Array.from({ length: 365 }, (_, i) => [0, 1, 6, 1234][i % 4]);
  const days = parseCalendar(page(counts));
  assert.equal(days.length, 365);
  assert.deepEqual(days.map(d => d.count), counts);
  assert.equal(days[0].date, "2025-12-14");
  assert.equal(days.at(-1).date, "2026-12-13");
  assert.equal(days[2].level, 4);
});

test("refuses a page that isn't a contribution calendar", () => {
  assert.throws(() => parseCalendar("<html><body>Not found</body></html>"), /calendar/);
  // A tooltip saying something else means GitHub changed the page: better to fall back than to read it as 0
  assert.throws(() => parseCalendar(page(Array(365).fill(1)).replace("1 contribution on", "One thing on")), /read/);
});

// A profile's activity shaped like GitHub's: per month, a link to each repository and one to its commits, then the
// line for private work
const repo = (name, n) => `<li><a data-hovercard-type="repository" href="/${name}" class="Link">${name}</a>
  <a data-hydro-click="{}" href="/${name}/commits?author=ana&amp;since=2026-12-01&amp;until=2026-12-14" class="Link f6">${n} commit${n === 1 ? "" : "s"}</a></li>`;
const activity = (...months) => `<div class="js-contribution-activity">${months.join("")}</div>`;
const hidden = n => `<span class="f4 lh-condensed m-0 color-fg-muted">
            ${n}
            contribution${n === 1 ? "" : "s"}
            in private repositories
          </span>`;

test("reads the repositories committed to, most commits first, and the private contributions", () => {
  assert.deepEqual(parseActivity(activity(repo("ana/site", 3), repo("ana/big-thing", 1234), hidden(159))), {
    repos: [{ name: "ana/big-thing", commits: 1234 }, { name: "ana/site", commits: 3 }],
    private: 159,
  });
  // A span over two months lists them apart: each repository's commits, and the private work, add up
  assert.deepEqual(parseActivity(activity(repo("ana/site", 1), hidden(1), repo("ana/site", 2), repo("org/tool", 2), hidden(4))), {
    repos: [{ name: "ana/site", commits: 3 }, { name: "org/tool", commits: 2 }],
    private: 5,
  });
});

test("a day with nothing public is empty, and a page that isn't the activity is refused", () => {
  assert.deepEqual(parseActivity(activity(hidden(6))), { repos: [], private: 6 });
  assert.deepEqual(parseActivity(activity()), { repos: [], private: 0 });
  assert.throws(() => parseActivity("<html><body>Not found</body></html>"), /activity/);
});
