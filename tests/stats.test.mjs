// Run: node --test tests/stats.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { series, highest, range30, planStart, scheduledOn, targetAverage, finishNum, paceOn, fastState, startOptions, makeFast, fastDay, fastStops, fastStep, hungerWins, SNACKS, upgradePlan, tidyPlan, weeklyRate, newPlan, dayNum, numDay } from "../stats.js";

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
test("30-day range covers today and the 29 days before, single weigh-ins", () => {
  const n = dayNum(D);
  assert.equal(range30([e(back(30), "07:00", 150)], n), null);
  assert.deepEqual(range30([e(back(30), "07:00", 150), e(back(29), "07:00", 222.9), e(D, "07:00", 220.6), e(D, "20:00", 222)], n), { low: 220.6, high: 222.9 });
});
test("highest average, pace and finish date", () => {
  const p = series(now(198));
  assert.equal(highest(p).trend, 200);
  const s = planStart(p, plan());
  assert.equal(scheduledOn(dayNum(D), s, plan()), 198);
  assert.equal(numDay(finishNum(s, plan())), numDay(dayNum(back(14)) + 140));
  assert.equal(scheduledOn(dayNum(D) + 999, s, plan()), 180);
});
test("levels: on, over, exactly 2 over, well above, reached", () => {
  for (const [lb, kind] of [[197, "on"], [198, "on"], [198.1, "over"], [200, "over"], [200.1, "well"], [180, "reached"]])
    assert.equal(paceOn(now(lb), plan(), dayNum(D)).kind, kind, String(lb));
});
// A flat first week at 220, then `perWeek` lost from day 0. `weigh` picks which days are logged.
const run = (perWeek, days, weigh = () => true, extra = 0) => {
  const es = [];
  for (let d = -6; d <= days; d++) if (d <= 0 || weigh(d)) es.push(e(numDay(dayNum("2026-06-01") + d), "07:00", 220 - (Math.max(0, d) * perWeek) / 7 + (d > 0 ? extra : 0)));
  return es;
};
const goal2 = { ...newPlan(), goal: 150, weekly: 2, startDay: "2026-06-01" };
const diffs = (make) => Array.from({ length: 60 }, (_, d) => d + 1).map((d) => paceOn(make(d), goal2, dayNum("2026-06-01") + d)).filter((p) => p.kind !== "nodata");
test("exactly on schedule never suggests a fast, daily or with missed days", () => {
  for (const weigh of [() => true, (d) => d % 2 === 0, (d) => d % 5 === 0, (d) => d % 7 < 2, (d) => d > 20])
    for (const p of diffs((d) => run(2, d, weigh))) assert.deepEqual([p.kind, Math.abs(p.diff)], ["on", 0]);
});
test("being behind still shows, by the full amount", () => {
  for (const p of diffs((d) => run(2, d, () => true, 1.5)).slice(7)) assert.deepEqual([p.kind, p.diff], ["over", 1.5]);
  assert.equal(diffs((d) => run(1, d)).at(-1).kind, "well", "losing half as fast as planned");
  assert.equal(diffs((d) => run(0, d)).at(2).kind, "over", "not losing is noticed within days");
});
test("losing faster than planned is on pace", () => assert.ok(diffs((d) => run(2.5, d)).every((p) => p.kind === "on")));
test("a new highest average does not reset the pace", () => assert.equal(paceOn(now(210), plan(), dayNum(D)).kind, "well"));
const st = (lb, fasts, when, p = plan()) => fastState(now(lb), p, fasts, when);
const next = numDay(dayNum(D) + 1);
test("no fast without a plan, recent weigh-in, or when on pace", () => {
  assert.equal(fastState(now(210), newPlan(), {}, at(D, "12:00")).state, "noplan");
  assert.equal(fastState([e(back(9), "07:00", 210)], plan(), {}, at(D, "12:00")).state, "nodata");
  assert.equal(st(197, {}, at(D, "12:00")).state, "on");
});
test("length depends on how far over", () => {
  assert.deepEqual([st(199, {}, at(D, "17:00")).state, st(199, {}, at(D, "17:00")).hours], ["offer", 14]);
  assert.equal(st(203, {}, at(D, "17:00")).hours, 16);
});
test("start times run from now to midnight, or 6 hours ahead if later", () => {
  const o = startOptions({}, at(D, "17:10"));
  assert.equal(+o[0], +at(D, "17:10")); assert.equal(+o[1], +at(D, "17:30")); assert.equal(+o.at(-1), +at(next, "00:00")); assert.equal(o.length, 15);
  assert.equal(+startOptions({}, at(D, "07:00")).at(-1), +at(next, "00:00"));
  assert.equal(+startOptions({}, at(next, "01:00")).at(-1), +at(next, "07:00"), "after midnight");
  assert.equal(+startOptions({}, at(D, "17:25"))[1], +at(D, "18:00"), "skips a slot only minutes away");
  assert.equal(+startOptions({}, at(D, "21:00")).at(-1), +at(next, "03:00"));
});
test("a chosen fast is scheduled, active, then done, and keeps its length", () => {
  const f = { [D]: makeFast(at(D, "20:00"), 14) };
  assert.equal(st(203, f, at(D, "18:00")).state, "scheduled");
  const a = st(203, f, at(next, "09:00")); assert.equal(a.state, "active"); assert.equal(+a.end, +at(next, "10:00"));
  assert.equal(st(203, f, at(next, "10:00")).state, "finished");
  f[D].log = [{ type: "seen" }];
  assert.equal(st(203, f, at(next, "10:00")).state, "offer", "a new day gets a new offer");
  assert.equal(st(203, { [D]: { ...makeFast(at(D, "05:00"), 8), log: [{ type: "seen" }] } }, at(D, "15:00")).state, "done");
});
test("at least 4 hours between fasts", () => {
  const o = startOptions({ [D]: makeFast(at(D, "20:00"), 14) }, at(next, "10:05"));
  assert.equal(+o[0], +at(next, "14:00")); assert.ok(o.length > 1);
});
test("skip lasts until 4 AM", () => {
  const f = { [D]: { skipped: true } };
  assert.equal(st(203, f, at(D, "22:00")).state, "skipped");
  assert.equal(st(203, f, at(next, "01:00")).state, "skipped");
  assert.equal(st(203, f, at(next, "07:00")).state, "offer");
  assert.equal(fastDay(at(next, "00:30")), D);
});
test("lengths stay in order, and old clock times convert", () => {
  let p = tidyPlan(plan({ short: 18 }), "short"); assert.deepEqual([p.short, p.long], [18, 18]);
  p = tidyPlan(plan({ long: 10 }), "long"); assert.deepEqual([p.short, p.long], [10, 10]);
  p = tidyPlan(plan({ short: 2, long: 40, weekly: 9 })); assert.deepEqual([p.short, p.long, p.weekly], [8, 24, 2]);
  const old = { goal: 180, weekly: 2, startDay: D, mild: 20, strict: 18, end: 10, over: 3 };
  assert.deepEqual(upgradePlan(old), { goal: 180, weekly: 2, startDay: D, over: 3, short: 14, long: 16, snacks: SNACKS });
  assert.deepEqual(upgradePlan(newPlan()), newPlan());
});
test("weekly rate", () => {
  const es = Array.from({ length: 28 }, (_, i) => e(back(27 - i), "07:00", 200 - i / 7));
  assert.ok(Math.abs(weeklyRate(series(es)) + 1) < 1e-9); assert.equal(weeklyRate(series(now(199))), null);
});
test("a 24-hour fast runs to the same time next day, then offers the next one after a 4-hour gap", () => {
  const f = { [D]: makeFast(at(D, "20:00"), 24) }, p = plan({ long: 24 });
  assert.equal(st(203, {}, at(D, "17:00"), p).hours, 24);
  assert.equal(st(203, f, at(next, "19:59"), p).state, "active");
  assert.equal(st(203, f, at(next, "20:00"), p).state, "finished");
  assert.equal(+startOptions(f, at(next, "20:00"))[0], +at(next, "24:00"));
});
const clock = (d) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
test("stops: short at first, the night as one stretch, none right before the end", () => {
  const go = (time, hours) => fastStops(at(D, time), new Date(+at(D, time) + hours * 3600000));
  assert.deepEqual(go("20:00", 14).map((s) => clock(s.at)), ["21:00", "22:00", "7:00"]);
  assert.deepEqual(go("20:00", 14).map((s) => s.bite), [true, false, true]);
  assert.deepEqual(go("20:00", 24).map((s) => clock(s.at)), ["21:00", "22:00", "7:00", "10:00", "13:00", "16:00", "19:00"]);
  assert.deepEqual(go("08:00", 8).map((s) => clock(s.at)), ["9:00", "10:00", "12:00", "15:00"]);
  assert.deepEqual(go("22:30", 8).map((s) => clock(s.at)), [], "too close to the end");
  assert.deepEqual(fastStops(at(next, "01:00"), at(next, "15:00")).map((s) => clock(s.at)), ["7:00", "8:00", "10:00", "13:00"]);
});
test("hungry: wait 15 minutes, ask again, and drop it if never answered", () => {
  const f = (...log) => ({ start: at(D, "19:30"), end: at(next, "09:30"), log }), ev = (type, time, day = D) => ({ type, at: at(day, time).toISOString() });
  const step = (fast, time, day = D) => fastStep(fast, at(day, time)).step;
  assert.equal(step(f(), "20:00"), "next"); assert.equal(step(f(), "20:30"), "reached");
  assert.equal(step(f(ev("made", "20:31")), "20:32"), "next");
  assert.equal(step(f(ev("made", "20:31")), "21:30"), "reached");
  assert.equal(step(f(ev("hungry", "20:10")), "20:24"), "wait"); assert.equal(step(f(ev("hungry", "20:10")), "20:25"), "still");
  assert.equal(step(f(ev("hungry", "20:10")), "07:30", next), "reached");
  assert.equal(step(f(ev("hungry", "20:10"), ev("snack", "20:26")), "20:27"), "snack");
  assert.equal(step(f(ev("hungry", "20:10"), ev("passed", "20:26")), "20:27"), "next");
  assert.equal(fastStep(f(ev("made", "07:01", next)), at(next, "08:00")).stop?.at.getHours(), undefined, "last stretch");
  assert.equal(hungerWins(["hungry", "passed", "hungry", "snack", "light", "hungry", "meal", "hungry"].map((type) => ({ type }))), 3);
});
test("a completed fast is celebrated once, before the next offer; a stopped or older one is not", () => {
  const f = makeFast(at(D, "20:00"), 14), state = (fast) => st(203, { [D]: fast }, at(next, "10:05")).state;
  assert.equal(state(f), "finished");
  assert.equal(state({ ...f, log: [{ type: "seen" }] }), "offer"); assert.equal(state({ ...f, log: [{ type: "stopped" }] }), "offer");
  assert.equal(state({ start: f.start, end: f.end, skipped: false }), "offer", "saved before logs existed");
});
test("an emptied list of light bites goes back to the starting one", () => {
  assert.deepEqual(tidyPlan(plan({ snacks: [" ", ""] })).snacks, SNACKS); assert.deepEqual(tidyPlan(plan({ snacks: [" olives ", ""] })).snacks, ["olives"]);
});
