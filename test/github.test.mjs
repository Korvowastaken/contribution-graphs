import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCalendar } from "../bot/github.mjs";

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
