// The rules: averages, target pace and fasting goals. No storage or screen code here.
// Days are "YYYY-MM-DD" and times "HH:MM", both as read on the phone's clock.
const DAY = 86400000;
const two = (n) => String(n).padStart(2, "0");
export const dayNum = (d) => Math.round(Date.parse(d + "T00:00:00Z") / DAY);
export const numDay = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const localDay = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const localTime = (d = new Date()) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const round1 = (v) => Math.round(v * 10) / 10;

export const FAST_MAX = 20; // hours; the longest fast the app will suggest, leaving at least 4 to eat
export const STOP_HOURS = [12, 23]; // choices for "stop eating": noon to 11 PM
export const EAT_HOURS = [6, 14]; // choices for "eat again": 6 AM to 2 PM
export const WEEKLY_MAX = 2; // lb
export const newPlan = () => ({ goal: null, weekly: 1, startDay: null, mild: 20, strict: 18, end: 10, over: 2 });

// One point per day, oldest first. lb = that day's average.
// trend = the 7-day average: the mean of the daily averages in the 7 days ending that day.
export function series(entries) {
  const days = new Map();
  for (const e of entries) {
    const d = days.get(e.day) ?? { day: e.day, n: dayNum(e.day), sum: 0, count: 0 };
    d.sum += e.lb; d.count++;
    days.set(e.day, d);
  }
  const pts = [...days.values()].sort((a, b) => a.n - b.n).map(({ sum, ...d }) => ({ ...d, lb: sum / d.count }));
  let lo = 0;
  pts.forEach((p, i) => {
    while (pts[lo].n < p.n - 6) lo++;
    const w = pts.slice(lo, i + 1);
    p.trend = w.reduce((s, q) => s + q.lb, 0) / w.length;
  });
  return pts;
}

// Highest 7-day average so far.
export const highest = (pts) => pts.reduce((a, p) => (!a || p.trend > a.trend ? p : a), null);

// Where the pace line begins. Read from the weigh-ins each time, so fixing a typo fixes the pace.
export function planStart(pts, plan) {
  if (!pts.length) return null;
  const n = plan.startDay ? dayNum(plan.startDay) : pts[0].n;
  const p = pts.filter((q) => q.n <= n).at(-1) ?? pts[0];
  return { n: Math.max(n, p.n), lb: p.trend };
}

export const targetOn = (n, start, plan) => Math.max(plan.goal, start.lb - (plan.weekly / 7) * Math.max(0, n - start.n));
export function finishNum(start, plan) {
  return plan.goal == null || start.lb <= plan.goal ? null : start.n + Math.ceil(((start.lb - plan.goal) / plan.weekly) * 7);
}

// kind: noplan | nodata (nothing in the last 7 days) | reached | on | over | well
export function paceOn(entries, plan, n) {
  if (plan.goal == null) return { kind: "noplan" };
  const pts = series(entries), last = pts.at(-1);
  if (!last || n - last.n > 6) return { kind: "nodata" };
  const target = targetOn(n, planStart(pts, plan), plan);
  const diff = round1(round1(last.trend) - round1(target));
  const kind = round1(last.trend) <= plan.goal ? "reached" : diff <= 0 ? "on" : diff > plan.over ? "well" : "over";
  return { kind, target, diff };
}

const fasts = (k) => k === "over" || k === "well";

// Tonight's fasting goal. It locks at the earlier start time, so an evening weigh-in
// can't hand you a fast that should already have begun.
export function fastGoal(entries, plan, now = new Date()) {
  const today = dayNum(localDay(now)), hour = now.getHours() + now.getMinutes() / 60;
  const locked = (n) => {
    const day = numDay(n), cut = `${two(plan.strict)}:00`;
    return paceOn(entries.filter((e) => e.day < day || (e.day === day && e.time < cut)), plan, n);
  };
  const result = (s) => ({ ...s, start: s.kind === "well" ? plan.strict : plan.mild, end: plan.end });

  if (hour < plan.end) {
    const last = locked(today - 1);
    if (fasts(last.kind)) return { ...result(last), active: true, left: plan.end - hour };
  }
  let s = hour >= plan.strict ? locked(today) : paceOn(entries, plan, today);
  if (s.kind === "nodata") s = paceOn(entries, plan, today);
  if (!fasts(s.kind)) return { ...s, active: false };
  const r = result(s);
  return { ...r, active: hour >= r.start, left: 24 - hour + plan.end };
}

// Keeps the fasting hours workable after `changed` was edited: that choice is kept and the others
// move to fit. The stricter fast starts no later than the other, and none runs over FAST_MAX.
export function tidyPlan(plan, changed) {
  let { mild, strict, end } = plan;
  if (changed === "mild") strict = Math.min(strict, mild);
  else mild = Math.max(mild, strict);
  if (changed === "mild" || changed === "strict") end = Math.min(end, strict + FAST_MAX - 24);
  else {
    strict = Math.max(strict, 24 + end - FAST_MAX);
    mild = Math.max(mild, strict);
  }
  return { ...plan, mild, strict, end, weekly: Math.min(WEEKLY_MAX, Math.max(0.25, plan.weekly)) };
}

// Pounds per week from a straight-line fit over the last 28 days. null until there is enough to mean something.
export function weeklyRate(pts) {
  if (!pts.length) return null;
  const last = pts.at(-1).n, w = pts.filter((p) => p.n > last - 28);
  if (w.length < 5 || last - w[0].n < 10) return null;
  const mx = w.reduce((s, p) => s + p.n, 0) / w.length, my = w.reduce((s, p) => s + p.lb, 0) / w.length;
  return (w.reduce((s, p) => s + (p.n - mx) * (p.lb - my), 0) / w.reduce((s, p) => s + (p.n - mx) ** 2, 0)) * 7;
}
