// Run: node --test tests/stats.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { series, highest, planStart, targetOn, finishNum, paceOn, fastGoal, tidyPlan, weeklyRate, newPlan, dayNum, numDay } from "../stats.js";

const e = (day, time, lb) => ({ day, time, lb });
const at = (day, time) => new Date(`${day}T${time}:00`);
const D = "2026-12-12", back = (k) => numDay(dayNum(D) - k);
const plan = (o) => ({ ...newPlan(), goal: 180, weekly: 1, startDay: back(14), ...o });
// Started at 200 two weeks ago, so today's target is 198. Only `lb` is inside the last 7 days.
const now = (lb, time = "07:00") => [e(back(14), "07:00", 200), e(D, time, lb)];

test("several weigh-ins count once per day", () => {
  const p = series([e(back(1), "07:00", 200), e(D, "07:00", 190), e(D, "12:00", 192), e(D, "20:00", 194)]);
  assert.equal(p.at(-1).lb, 192); assert.equal(p.at(-1).count, 3); assert.equal(p.at(-1).trend, 196);
});
test("7-day average drops the 8th day", () => {
  const p = series([e(back(7), "07:00", 300), e(back(6), "07:00", 200), e(D, "07:00", 190)]);
  assert.equal(p.at(-1).trend, 195);
});
test("highest average, pace and finish date", () => {
  const p = series(now(198));
  assert.equal(highest(p).trend, 200);
  const s = planStart(p, plan());
  assert.equal(targetOn(dayNum(D), s, plan()), 198);
  assert.equal(numDay(finishNum(s, plan())), numDay(dayNum(back(14)) + 140));
  assert.equal(targetOn(dayNum(D) + 999, s, plan()), 180);
});
test("levels: on, over, exactly 2 over, well above, reached", () => {
  for (const [lb, kind] of [[197, "on"], [198, "on"], [198.1, "over"], [200, "over"], [200.1, "well"], [180, "reached"]])
    assert.equal(paceOn(now(lb), plan(), dayNum(D)).kind, kind, String(lb));
});
test("a new highest average does not reset the pace", () => assert.equal(paceOn(now(210), plan(), dayNum(D)).kind, "well"));
test("no plan and no recent weigh-in give no fast", () => {
  assert.equal(fastGoal(now(210), newPlan(), at(D, "12:00")).kind, "noplan");
  assert.equal(fastGoal([e(back(9), "07:00", 210)], plan(), at(D, "12:00")).kind, "nodata");
  assert.equal(fastGoal([], plan(), at(D, "12:00")).kind, "nodata");
});
test("fasting hours", () => {
  let f = fastGoal(now(199), plan(), at(D, "12:00")); assert.deepEqual([f.start, f.end, f.active], [20, 10, false]);
  f = fastGoal(now(203), plan(), at(D, "12:00")); assert.deepEqual([f.start, f.end, f.active], [18, 10, false]);
  f = fastGoal(now(199), plan(), at(D, "19:00")); assert.equal(f.active, false);
  f = fastGoal(now(199), plan(), at(D, "21:00")); assert.equal(f.active, true); assert.equal(f.left, 13);
});
test("locks at 6 PM", () => {
  const es = [...now(199), e(D, "19:30", 215)];
  assert.equal(fastGoal(es, plan(), at(D, "19:45")).kind, "over");
  assert.equal(paceOn(es, plan(), dayNum(D)).kind, "well");
});
test("the fast carries through the next morning, then ends", () => {
  const next = numDay(dayNum(D) + 1);
  let f = fastGoal([...now(199), e(next, "07:00", 180)], plan(), at(next, "08:30"));
  assert.equal(f.active, true); assert.equal(f.start, 20); assert.equal(f.left, 1.5);
  f = fastGoal([...now(199)], plan(), at(next, "10:00")); assert.equal(f.active, false);
});
test("first weigh-in after 6 PM still counts", () => assert.equal(fastGoal(now(199, "19:00"), plan(), at(D, "19:30")).kind === "nodata", false));
test("every choice of times is kept, ordered, and within 20 hours", () => {
  const stops = Array.from({ length: 12 }, (_, i) => 12 + i), eats = Array.from({ length: 9 }, (_, i) => 6 + i);
  let n = 0;
  for (const mild of stops) for (const strict of stops) for (const end of eats) {
    if (strict > mild || 24 - strict + end > 20) continue;
    for (const [k, vals] of [["mild", stops], ["strict", stops], ["end", eats]]) for (const v of vals) {
      const p = tidyPlan(plan({ mild, strict, end, [k]: v }), k); n++;
      assert.equal(p[k], v);
      assert.ok(p.strict <= p.mild && 24 - p.strict + p.end <= 20, JSON.stringify(p));
      assert.ok(stops.includes(p.mild) && stops.includes(p.strict) && eats.includes(p.end), JSON.stringify(p));
    }
  }
  assert.ok(n > 1000);
  assert.equal(tidyPlan(plan({ weekly: 9 }), "weekly").weekly, 2);
});
test("noon stop and 2 PM start", () => {
  const next = numDay(dayNum(D) + 1), noon = tidyPlan(plan({ strict: 12 }), "strict"); assert.equal(noon.end, 8);
  let f = fastGoal(now(203), noon, at(D, "12:30")); assert.deepEqual([f.start, f.end, f.active, f.left], [12, 8, true, 19.5]);
  const two = tidyPlan(plan({ end: 14 }), "end"); assert.equal(two.strict, 18);
  f = fastGoal(now(203), two, at(next, "13:00")); assert.deepEqual([f.active, f.left], [true, 1]);
  assert.equal(fastGoal(now(203), two, at(next, "14:00")).active, false);
});
test("weekly rate", () => {
  const es = Array.from({ length: 28 }, (_, i) => e(back(27 - i), "07:00", 200 - i / 7));
  assert.ok(Math.abs(weeklyRate(series(es)) + 1) < 1e-9); assert.equal(weeklyRate(series(now(199))), null);
});
