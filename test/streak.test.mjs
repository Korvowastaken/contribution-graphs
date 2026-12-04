// The streak with freezes (js/streak.js). Each case is a run of days from a Monday, and "today" is the last one.

import { test } from "node:test";
import assert from "node:assert/strict";
import { freezeStreak, THAW } from "../js/streak.js";
import { shift } from "../js/dates.js";

const MON = "2026-11-02"; // a Monday
// counts from Monday on: [[date, count]], and today as the last of them unless given
const days = (counts, start = MON) => counts.map((c, k) => [shift(start, k), c]);
const streak = (counts, today = shift(MON, counts.length - 1)) => freezeStreak(days(counts), today);
const [tue, wed, thu, fri] = [1, 2, 3, 4].map(k => shift(MON, k));

test("days in a row make a streak", () => {
  const s = streak([1, 3, 1]);
  assert.equal(s.current, 3);
  assert.equal(s.longest, 3);
  assert.equal(s.frozen, null);
  assert.equal(s.canFreeze, true);
});

test("an empty today doesn't break or freeze the streak", () => {
  const s = streak([1, 1, 0]);
  assert.equal(s.current, 2);
  assert.equal(s.frozen, null);
  assert.equal(s.marks.size, 0);
});

test("a missed day freezes the streak instead of breaking it", () => {
  const s = streak([1, 1, 0, 5]);
  assert.equal(s.current, 2);
  assert.deepEqual(s.frozen, { day: wed, by: fri, have: 5, need: THAW });
  assert.equal(s.marks.get(wed), "frozen");
  assert.equal(s.canFreeze, false);
});

test("a freeze thaws with enough contributions, and the thaw days count", () => {
  const s = streak([1, 1, 0, 12, 8]);
  assert.equal(s.current, 4);
  assert.equal(s.frozen, null);
  assert.equal(s.marks.get(wed), "thawed");
  assert.deepEqual(s.thaws, [{ day: wed, on: fri, from: 2, to: 4 }]);
});

test("a freeze can thaw on the day after the miss alone", () => {
  const s = streak([1, 1, 0, THAW]);
  assert.equal(s.current, 3);
  assert.deepEqual(s.thaws, [{ day: wed, on: thu, from: 2, to: 3 }]);
});

test("a second miss melts the freeze and breaks the streak", () => {
  const s = streak([1, 1, 0, 0, 1]);
  assert.equal(s.current, 1);
  assert.equal(s.longest, 2);
  assert.equal(s.marks.get(wed), "melted");
  assert.equal(s.frozen, null);
});

test("falling short by the deadline melts the freeze; the thaw days start a new streak", () => {
  const s = streak([1, 1, 0, 5, 5, 1]);
  assert.equal(s.marks.get(wed), "melted");
  assert.equal(s.current, 3); // Thursday, Friday and Saturday
  assert.equal(s.thaws.length, 0);
});

test("the deadline day isn't over until it's over: today can still thaw it", () => {
  const s = streak([1, 1, 0, 5, 5]);
  assert.deepEqual(s.frozen, { day: wed, by: fri, have: 10, need: THAW });
  assert.equal(s.current, 2);
});

test("one freeze a week: a second miss in the same week breaks the streak", () => {
  const s = streak([1, 0, THAW, 0, 1]);
  assert.equal(s.marks.get(tue), "thawed");
  assert.equal(s.marks.has(thu), false);
  assert.equal(s.current, 1);
  assert.equal(s.longest, 2);
});

test("with this week's freeze used, a miss tonight can't freeze", () => {
  assert.equal(streak([1, 0, THAW, 1]).canFreeze, false);
  // A new week brings a new freeze
  assert.equal(streak([1, 0, THAW, 1, 1, 1, 1, 1]).canFreeze, true);
});

test("no streak, nothing to freeze", () => {
  const s = streak([0, 0, 0]);
  assert.equal(s.current, 0);
  assert.equal(s.canFreeze, false);
  assert.equal(s.marks.size, 0);
});

test("days after today are left out", () => {
  const s = freezeStreak(days([1, 1, 0, 0, 0]), tue);
  assert.equal(s.current, 2);
  assert.equal(s.frozen, null);
});

test("a freeze waiting through an empty today is still frozen", () => {
  // Missed Friday; Saturday is today, with nothing in yet
  const s = streak([1, 1, 1, 1, 0, 0]);
  assert.deepEqual(s.frozen, { day: fri, by: shift(fri, 2), have: 0, need: THAW });
  assert.equal(s.marks.get(fri), "frozen");
  assert.equal(s.current, 4);
});
