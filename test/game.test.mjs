// The Telegram bot's numbers and messages (bot/game.mjs), from made-up players. Without a Telegram username they're
// written in bold rather than pinged.

import { test } from "node:test";
import assert from "node:assert/strict";
import { shift } from "../js/dates.js";
import { THAW } from "../js/streak.js";
import { morning, moments, reminder, dayEnd, weekResult, monthResult, monthBoard, weekBoard, todayBoard, leader, streakBoard, matchBoard, matchNews, ACCEPT_MS } from "../bot/game.mjs";

const MON = "2026-11-02"; // a Monday
const day = k => shift(MON, k);
// A player with these counts on the days from start on, and no Telegram username unless given
const player = (name, counts, start = MON, tg = null) => ({ name, tg, days: new Map(counts.map((c, k) => [shift(start, k), c])) });
// For text with the thaw target in it, which follows THAW
const has = (text, part) => assert.ok(text.includes(part), `expected ${JSON.stringify(part)} in:\n${text}`);

test("a player with a Telegram username gets pinged in the reminder", () => {
  const text = reminder([player("ana", [1, 1, 0], MON, "ana_tg"), player("ben", [1, 1, 0])], day(2), 18);
  has(text, "@ana_tg: nothing yet.");
  has(text, "<b>ben</b>: nothing yet.");
});

test("morning: yesterday's scoreboard, ranked, with the streaks going", () => {
  const text = morning([player("ana", [1, 2, 0]), player("ben", [1, 4, 0])], day(2));
  assert.match(text, /^<b>Yesterday<\/b>, Tue, Nov 3\nben {2}4\nana {2}2\n/);
  assert.match(text, /Streaks: ben 2 · ana 2$/); // longest first; a tie keeps the scoreboard's order
});

test("morning: a streak that froze yesterday, and what thaws it", () => {
  const text = morning([player("ana", [1, 1, 0, 0])], day(3));
  has(text, `<b>ana</b>'s 2-day streak froze. ${THAW} more contributions by Friday thaws it.`);
  assert.match(text, /Streaks: ana 2 \(frozen\)/);
});

test("morning: a streak that ended by a miss with the week's freeze used", () => {
  const text = morning([player("ana", [1, 0, THAW, 0, 0])], day(4));
  assert.match(text, /<b>ana<\/b>'s 2-day streak ended\./);
});

test("morning: a streak that ended by its freeze melting", () => {
  const text = morning([player("ana", [1, 1, 0, 0, 0])], day(4));
  assert.match(text, /<b>ana<\/b>'s 2-day streak ended\./);
  assert.doesNotMatch(text, /froze/);
});

test("morning: a 1-day streak isn't worth a word", () => {
  const text = morning([player("ana", [0, 1, 0, 0])], day(3));
  assert.doesNotMatch(text, /streak froze|ended/);
});

test("moments: a streak milestone, once, keyed by the day it was reached", () => {
  const got = moments([player("ana", [1, 1, 1, 1, 1, 1, 1])], day(6));
  assert.deepEqual(got, [{ key: `streak:ana:7:${day(6)}`, text: "<b>ana</b> hit a 7-day streak" }]);
});

test("moments: a frozen streak standing still doesn't repeat its milestone", () => {
  assert.deepEqual(moments([player("ana", [1, 1, 1, 1, 1, 1, 1, 0, 5])], day(8)), []);
});

test("moments: a thaw, and the milestone it jumps over, told the same way today and tomorrow", () => {
  const counts = [1, 1, 1, 1, 1, 1, 0, THAW - 1, 1]; // thaws with today's last one
  const expected = [
    { key: `thaw:ana:${day(6)}`, text: "<b>ana</b> thawed their streak, back to 8 days" },
    { key: `streak:ana:7:${day(8)}`, text: "<b>ana</b> hit a 7-day streak" },
  ];
  assert.deepEqual(moments([player("ana", counts)], day(8)), expected);
  // Next morning, with nothing in yet: the same keys, so whatever already went out isn't said again
  assert.deepEqual(moments([player("ana", [...counts, 0])], day(9)), expected);
});

test("moments: a new best day, once there's a real record to beat", () => {
  assert.deepEqual(moments([player("ana", [5, 3, 9])], day(2)),
    [{ key: `record:ana:${day(2)}`, text: "<b>ana</b> just broke their record: 9 today, best before was 5" }]);
  assert.deepEqual(moments([player("ana", [3, 1, 4])], day(2)), []);
});

test("reminder: quiet when everyone's in", () => {
  assert.equal(reminder([player("ana", [1, 1]), player("ben", [0, 2])], day(1), 18), null);
});

test("reminder: says what a miss tonight would do to each streak", () => {
  const text = reminder([player("ana", [1, 1, 1, 0]), player("ben", [1, 0, THAW, 0]), player("cy", [0, 0, 0, 3])], day(3), 18);
  assert.match(text, /^<b>6 hours left today<\/b>/);
  assert.match(text, /<b>ana<\/b>: nothing yet\. Miss today and your 3-day streak freezes$/m);
  assert.match(text, /<b>ben<\/b>: nothing yet, your 2-day streak ends at midnight \(this week's freeze is used\)/);
  assert.match(text, /Already in: cy \(3 today\)/);
});

test("reminder: a frozen streak still short of thawing", () => {
  const text = reminder([player("ana", [1, 1, 0, 5])], day(3), 18);
  has(text, `<b>ana</b>: ${THAW - 5} more by Friday to thaw your frozen 2-day streak`);
});

test("reminder: leaves out anyone GitHub has no today for yet", () => {
  assert.equal(reminder([player("ana", [1, 1, 1])], day(3), 18), null);
});

test("day's end: everyone's count, who took the day, and a last call", () => {
  const text = dayEnd([player("ana", [1, 1, 4]), player("ben", [1, 1, 0])], day(2));
  assert.match(text, /^<b>Day's end<\/b>, Wed, Nov 4\nana {2}4\nben {2}0\n\n<b>ana<\/b> takes the day\./);
  assert.match(text, /<b>ben<\/b>: under an hour left, or your 2-day streak freezes$/m);
});

test("week result: the winner, or a tie", () => {
  const next = day(7);
  assert.match(weekResult([player("ana", [5, 5]), player("ben", [7])], next), /<b>ana<\/b> wins the week, 10 to 7\./);
  assert.match(weekResult([player("ana", [5]), player("ben", [5])], next), /A tie at the top, 5 each\./);
  assert.match(weekResult([player("ana", [0]), player("ben", [0])], next), /Nobody contributed last week\./);
});

test("month result: last month's champion, by contributions", () => {
  const nov = Array(30).fill(1);
  const ana = player("ana", [...nov, 0], "2026-11-01"), ben = player("ben", [...Array(10).fill(2), ...Array(21).fill(0)], "2026-11-01");
  const text = monthResult([ana, ben], "2026-12-01");
  assert.match(text, /^<b>November<\/b>, the month's result\n<b>ana<\/b> is November's champion, 30 to 20\./);
  assert.match(text, /1\. ana {2}30 {2}\(30 active days\)\n2\. ben {2}20 {2}\(10 active days\)/);
});

test("this week and this month so far: who leads, and by how much", () => {
  assert.match(weekBoard([player("ana", [3, 1]), player("ben", [1, 1])], day(1)), /<b>ana<\/b> leads by 2\./);
  assert.match(weekBoard([player("ana", [1]), player("ben", [1])], day(0)), /Tied at the top, 1 each\./);
  assert.match(monthBoard([player("ana", [0, 0]), player("ben", [0, 0])], day(1)), /Nobody's on the board yet\./);
  assert.match(monthBoard([player("ana", [2]), player("ben", [1])], day(0)), /^<b>November so far<\/b>, to the 2nd/);
});

test("this week's leader: nobody during a tie", () => {
  assert.equal(leader([player("ana", [1]), player("ben", [1])], day(0)), null);
  assert.deepEqual(leader([player("ana", [1]), player("ben", [2])], day(0)), { name: "ben", n: 2 });
});

test("today: says when GitHub will show the day, before it has", () => {
  assert.match(todayBoard([player("ana", [1])], day(1)), /GitHub shows today from \d{1,2}:\d{2}\s[AP]M\./); // \s: some builds put a narrow no-break space before AM
  assert.match(todayBoard([player("ana", [1, 0]), player("ben", [1, 2])], day(1)), /ben {2}2\nana {2}nothing yet$/);
});

test("today and the day's end say which repositories the day went to, when that's known", () => {
  const repos = { repos: [{ name: "ben/site", commits: 4 }, { name: "org/tool", commits: 1 }], private: 3 };
  const ben = { ...player("ben", [1, 8]), repos }, ana = player("ana", [1, 2]);
  has(todayBoard([ana, ben], day(1)), "ben  8  (site 4, org/tool 1, 3 private)\nana  2");
  has(dayEnd([ana, ben], day(1)), "ben  8  (site 4, org/tool 1, 3 private)\nana  2\n");
  // Nothing public and nothing private: the count alone
  has(todayBoard([{ ...ben, repos: { repos: [], private: 0 } }], day(1)), "ben  8");
});

test("streaks: with freezes beside GitHub's", () => {
  const text = streakBoard([player("ana", [1, 1, 0, 5])], day(3));
  has(text, `ana  2 days, frozen: 5 of ${THAW} to thaw by Friday  (best 2, GitHub's 1)`);
});

// A match between ana and ben over the first week, Monday to Sunday, for coffee
const match = (more = {}) => ({ id: 2, by: "ana", players: ["ana", "ben"], accepted: ["ana", "ben"], start: day(0), end: day(6), stake: "coffee", asked: 0, on: true, ...more });
const ana = player("ana", [3, 0, 5, 4, 4, 2, 2, 9]), ben = player("ben", [1, 2, 5, 1, 0, 0, 0, 9]);

test("a match as it stands: the day it's on, the standings and who leads", () => {
  const text = matchBoard(match(), [ana, ben], day(3));
  has(text, "<b>Match #2, for coffee</b>\nana vs ben: 1 week, Mon, Nov 2 to Sun, Nov 8\nDay 4 of 7");
  has(text, "1. ana  12  (3 active days)\n2. ben  9  (4 active days)");
  has(text, "<b>ana</b> leads by 3.");
  has(matchBoard(match(), [ana, ben], day(1)), "Level at the top, 3 each.");
  has(matchBoard(match({ start: day(2), end: day(8) }), [ana, ben], day(1)), "Starts tomorrow");
  has(matchBoard(match({ accepted: ["ana"], on: false }), [ana, ben], day(0)), "Waiting for ben to /accept 2");
});

test("the morning: a line for each match going or starting, and the result of one that ended", () => {
  const going = matchNews([match(), match({ id: 3, stake: null, start: day(2), end: day(15) })], [ana, ben], day(2), { morning: true });
  assert.deepEqual(going.lines, [
    "Match #2, for coffee, after day 2 of 7: ana 3 · ben 3",
    "Match #3 starts today: ana vs ben, 2 weeks",
  ]);
  assert.deepEqual(going.done, []);
  // Nothing about a match's days outside the morning
  assert.deepEqual(matchNews([match()], [ana, ben], day(7)).posts, []);
  const over = matchNews([match()], [ana, ben], day(7), { morning: true });
  assert.deepEqual(over.done, [2]);
  has(over.posts[0], "<b>Match #2, for coffee</b> is over\nana vs ben, Mon, Nov 2 to Sun, Nov 8\n<b>ana</b> wins, 20 to 9.");
});

test("a match nobody accepted within a day is called off, at any hour", () => {
  const waiting = match({ id: 4, accepted: ["ana"], on: false, asked: 1000 });
  assert.deepEqual(matchNews([waiting], [ana, ben], day(0), { at: 1000 + ACCEPT_MS }).done, []);
  const off = matchNews([waiting], [ana, ben], day(0), { at: 1001 + ACCEPT_MS });
  assert.deepEqual(off.done, [4]);
  assert.deepEqual(off.posts, ["Match #4, for coffee is off: <b>ben</b> didn't accept in time."]);
});
