// The rules: averages, target pace and fasting goals. No storage or screen code here.
// Days are "YYYY-MM-DD" and times "HH:MM", both as read on the phone's clock.
const DAY = 86400000;
const two = (n) => String(n).padStart(2, "0");
export const dayNum = (d) => Math.round(Date.parse(d + "T00:00:00Z") / DAY);
export const numDay = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const localDay = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const localTime = (d = new Date()) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const round1 = (v) => Math.round(v * 10) / 10;

export const FAST_HOURS = [8, 24]; // shortest and longest fast you can choose on the Plan screen
const PICK_AHEAD = 6; // hours; how far ahead a fast can always start, even past midnight
const MEAL_GAP = 4; // hours of normal eating between one fast and the next
export const WEEKLY_MAX = 2; // lb
export const SNACKS = ["a boiled egg", "a few slices of turkey", "a cheese stick", "a small handful of nuts"];
export const newPlan = () => ({ goal: null, weekly: 1, startDay: null, short: 14, long: 16, over: 2, snacks: SNACKS });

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

// Lowest and highest single weigh-ins in the 30 days ending on day n. null if there are none.
export function range30(entries, n) {
  const lbs = entries.filter((e) => dayNum(e.day) > n - 30 && dayNum(e.day) <= n).map((e) => e.lb);
  return lbs.length ? { low: Math.min(...lbs), high: Math.max(...lbs) } : null;
}

// Where the pace line begins. Read from the weigh-ins each time, so fixing a typo fixes the pace.
export function planStart(pts, plan) {
  if (!pts.length) return null;
  const n = plan.startDay ? dayNum(plan.startDay) : pts[0].n;
  const p = pts.filter((q) => q.n <= n).at(-1) ?? pts[0];
  return { n: Math.max(n, p.n), lb: p.trend };
}

// The weight that is exactly on schedule for a day.
export const scheduledOn = (n, start, plan) => Math.max(plan.goal, start.lb - (plan.weekly / 7) * Math.max(0, n - start.n));
export function finishNum(start, plan) {
  return plan.goal == null || start.lb <= plan.goal ? null : start.n + Math.ceil(((start.lb - plan.goal) / plan.weekly) * 7);
}

// What the 7-day average would read on pts[i] if every weigh-in so far had been exactly on schedule.
// It averages the schedule over the days really weighed, so it trails the schedule just as your own
// average does: in the first week, every day, or with days missed.
export function targetAverage(pts, i, start, plan) {
  const days = pts.slice(0, i + 1).filter((p) => p.n > pts[i].n - 7);
  return days.reduce((s, p) => s + scheduledOn(p.n, start, plan), 0) / days.length;
}

// kind: noplan | nodata (nothing in the last 7 days) | reached | on | over | well
export function paceOn(entries, plan, n) {
  if (plan.goal == null) return { kind: "noplan" };
  const pts = series(entries), last = pts.at(-1);
  if (!last || n - last.n > 6) return { kind: "nodata" };
  const diff = round1(last.trend - targetAverage(pts, pts.length - 1, planStart(pts, plan), plan));
  const target = round1(round1(last.trend) - diff); // so the numbers on screen always add up
  const kind = round1(last.trend) <= plan.goal ? "reached" : diff <= 0 ? "on" : diff > plan.over ? "well" : "over";
  return { kind, target, diff };
}

const HOUR = 3600000;
// A fast belongs to the evening it was chosen for, so the day turns over at 4 AM, not midnight.
export const fastDay = (now = new Date()) => localDay(new Date(now - 4 * HOUR));

// Start times on offer: now, then each half hour until midnight, or for the next 6 hours if that is later.
export function startOptions(fasts, now = new Date()) {
  const ended = Object.values(fasts).filter((f) => !f.skipped).map((f) => Date.parse(f.end));
  const first = Math.max(Math.floor(now / 60000) * 60000, ...ended.map((e) => e + MEAL_GAP * HOUR));
  const out = [new Date(first)], slot = new Date(first);
  slot.setMinutes(slot.getMinutes() < 30 ? 30 : 60, 0, 0);
  const midnight = new Date(`${fastDay(now)}T24:00:00`), until = Math.max(midnight, +now + PICK_AHEAD * HOUR);
  for (; slot <= until; slot.setMinutes(slot.getMinutes() + 30)) if (slot - first >= 10 * 60000) out.push(new Date(slot));
  return out;
}
export const makeFast = (start, hours) => ({ start: start.toISOString(), end: new Date(+start + hours * HOUR).toISOString(), skipped: false, log: [] });

// What the Today screen should show about fasting. fasts: { day: {start, end, skipped, log} }.
// state: active | scheduled | finished (just completed, not yet seen) | done | skipped | offer, or the pace kind when no fast is needed.
export function fastState(entries, plan, fasts, now = new Date()) {
  const current = Object.entries(fasts).find(([, f]) => !f.skipped && Date.parse(f.end) > now);
  if (current) {
    const [day, f] = current, start = new Date(f.start);
    return { state: start > now ? "scheduled" : "active", day, start, end: new Date(f.end), log: f.log ?? [] };
  }
  const recent = Object.entries(fasts).find(([, f]) => !f.skipped && f.log && now - Date.parse(f.end) < 12 * HOUR && !f.log.some((e) => e.type === "stopped" || e.type === "seen"));
  if (recent) {
    const [day, f] = recent;
    return { state: "finished", day, start: new Date(f.start), end: new Date(f.end), log: f.log };
  }
  const day = fastDay(now), mine = fasts[day];
  if (mine && !mine.skipped) return { state: "done", day, early: Boolean(mine.log?.some((e) => e.type === "stopped")) };
  const { kind } = paceOn(entries, plan, dayNum(localDay(now)));
  if (kind !== "over" && kind !== "well") return { state: kind, day };
  if (mine) return { state: "skipped", day };
  return { state: "offer", day, well: kind === "well", hours: kind === "well" ? plan.long : plan.short };
}

// Stops along a fast: after 1 hour, 2 hours, 4 hours, then every 3 hours. Nights are one long stretch
// to 7 AM. Most stops earn water; the first, the morning one and every fourth also earn a light bite.
// The end of the fast is not a stop: it has its own screen.
const BED = 23, WAKE = 7;
export function fastStops(start, end) {
  const stops = [];
  for (let t = new Date(start), i = 0; ; i++) {
    t = new Date(+t + [1, 1, 2][i] * HOUR || +t + 3 * HOUR);
    const asleep = t.getHours() < WAKE || (t.getHours() >= BED && (t.getHours() > BED || t.getMinutes() > 0));
    if (asleep) {
      if (t.getHours() >= BED) t.setDate(t.getDate() + 1);
      t.setHours(WAKE, 0, 0, 0);
    }
    if (end - t < HOUR / 2) return stops;
    stops.push({ at: t, asleep, bite: asleep || i % 4 === 0 });
  }
}

// What to show during a fast. log: [{ type, at }], oldest first:
//   made (reached a stop) | hungry | passed | snack (offered a light bite) | light (ate one)
//   meal (a real meal; from = when that try began) | stopped | seen
// step: wait (drink, then see) | still (ask again) | snack | reached (a stop to tap off) | next
export const HUNGER_WAIT = 15 * 60000;
const UNANSWERED = 2 * HOUR; // after this, an unanswered hunger question is dropped
export function fastStep({ start, end, log }, now = new Date()) {
  const stops = fastStops(start, end), last = log.at(-1), age = last ? now - Date.parse(last.at) : 0;
  if (last?.type === "hungry" && age < UNANSWERED) return age < HUNGER_WAIT ? { step: "wait", until: new Date(Date.parse(last.at) + HUNGER_WAIT) } : { step: "still" };
  if (last?.type === "snack" && age < UNANSWERED) return { step: "snack" };
  const made = Math.max(0, ...log.filter((e) => e.type === "made").map((e) => Date.parse(e.at)));
  const past = stops.filter((s) => s.at <= now).at(-1);
  if (past && past.at > made) return { step: "reached", stop: past, hours: Math.round((past.at - start) / HOUR) };
  return { step: "next", stop: stops.find((s) => s.at > now) ?? null };
}

// Hungry moments that did not end in a real meal.
export const hungerWins = (log) => log.filter((e, i) => e.type === "hungry"
  && log.slice(i + 1).find((x) => x.type === "hungry" || x.type === "passed" || x.type === "light" || x.type === "meal")?.type !== "meal").length;

// Keeps the lengths in range and the longer fast at least as long as the shorter one.
// `changed` is the setting just edited; it is kept and the other moves.
export function tidyPlan(plan, changed) {
  const fit = (h) => Math.min(FAST_HOURS[1], Math.max(FAST_HOURS[0], h));
  let short = fit(plan.short), long = fit(plan.long);
  if (changed === "long") short = Math.min(short, long); else long = Math.max(long, short);
  const snacks = (plan.snacks ?? []).map((s) => s.trim()).filter(Boolean);
  return { ...plan, short, long, snacks: snacks.length ? snacks : SNACKS, weekly: Math.min(WEEKLY_MAX, Math.max(0.25, plan.weekly)) };
}

// Earlier versions saved clock times (stop eating, eat again). Turn those into lengths.
export function upgradePlan({ mild, strict, end, ...plan }) {
  return mild == null ? plan : tidyPlan({ ...plan, short: 24 - mild + end, long: 24 - strict + end });
}

// Pounds per week from a straight-line fit over the last 28 days. null until there is enough to mean something.
export function weeklyRate(pts) {
  if (!pts.length) return null;
  const last = pts.at(-1).n, w = pts.filter((p) => p.n > last - 28);
  if (w.length < 5 || last - w[0].n < 10) return null;
  const mx = w.reduce((s, p) => s + p.n, 0) / w.length, my = w.reduce((s, p) => s + p.lb, 0) / w.length;
  return (w.reduce((s, p) => s + (p.n - mx) * (p.lb - my), 0) / w.reduce((s, p) => s + (p.n - mx) ** 2, 0)) * 7;
}
