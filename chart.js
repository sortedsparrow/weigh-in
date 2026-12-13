import { dayNum, numDay, targetAverage, finishNum } from "./stats.js";
import { fmtDay } from "./format.js";

const NS = "http://www.w3.org/2000/svg";
function el(tag, attrs, parent, text) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text != null) n.textContent = text;
  parent?.append(n);
  return n;
}
function step(span, want) {
  const raw = span / want, mag = 10 ** Math.floor(Math.log10(raw));
  return Math.max(1, [1, 2, 5, 10].find((m) => m * mag >= raw) * mag);
}

// "12/1", or "12/1/26" when the chart covers more than a year.
const shortDate = (n, year) => { const [y, m, d] = numDay(n).split("-").map(Number); return `${m}/${d}${year ? `/${y % 100}` : ""}`; };

// Labels along the bottom: [[day, text], ...]. Longer charts label the 1st of every month, as 12/1,
// Dec or D, whichever fits. Charts under two months get evenly spaced days.
function dateTicks(x0, x1, width) {
  const span = x1 - x0;
  if (span < 60) {
    const gap = Math.ceil((42 * span) / width), out = [];
    for (let n = x1; n >= x0; n -= gap) out.unshift([n, shortDate(n)]); // counted back from the last day
    return out;
  }
  const month = (28 * width) / span; // px for the shortest month
  // Past about two years even single letters collide, so label fewer months, then only years.
  const every = month >= 10 ? 1 : [3, 6, 12, 24, 60].find((m) => m * month >= 30) ?? 120;
  const text = (n) => {
    if (every >= 12) return numDay(n).slice(0, 4);
    const name = fmtDay(numDay(n), { month: "short" });
    return every > 1 ? name : month >= 32 ? shortDate(n) : month >= 24 ? name : name[0];
  };
  const out = [], [y, m] = numDay(x0).split("-").map(Number);
  for (let i = m - 1; ; i++) {
    const n = Date.UTC(y, i, 1) / 86400000;
    if (n > x1) return out;
    if (n >= x0 && (y * 12 + i) % every === 0) out.push([n, text(n)]);
  }
}

// Dots are each day's average, the solid line is the 7-day average, the dashed line is the target pace.
// pace: { start, plan } or null.
export function drawChart(box, all, { days, goal, now, pace, height = 244 }) {
  box.replaceChildren();
  const from = days ? dayNum(now) - days + 1 : -Infinity;
  const pts = all.filter((p) => p.n >= from);
  if (!pts.length) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = all.length ? "No weigh-ins in this period. Try a longer one." : "Your chart starts with your first weigh-in.";
    box.append(p);
    return;
  }
  const W = box.clientWidth, H = height, L = 34, R = 12, T = 12;
  let lo = Math.min(...pts.map((p) => Math.min(p.lb, p.trend))), hi = Math.max(...pts.map((p) => Math.max(p.lb, p.trend)));
  const last = pts.at(-1);
  // The All view runs on to the goal date, so the whole plan is in sight.
  const finish = !days && pace ? finishNum(pace.start, pace.plan) : null;
  const x1 = Math.max(dayNum(now), last.n, finish ?? 0);
  const x0 = Math.min(pts[0].n, x1 - 6);
  const pacePts = [];
  if (pace) {
    all.forEach((p, i) => { if (p.n >= Math.max(x0, pace.start.n)) pacePts.push([p.n, targetAverage(all, i, pace.start, pace.plan)]); });
    if (finish > last.n) pacePts.push([finish, pace.plan.goal]);
    for (const [, v] of pacePts) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  }
  // Show the goal line only once it is close enough not to flatten the data.
  const near = Math.max(hi - lo, 6);
  const showGoal = goal != null && (finish || (goal >= lo - near && goal <= hi + near));
  if (showGoal) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  if (hi - lo < 4) { const m = (hi + lo) / 2; lo = m - 2; hi = m + 2; }
  const s = step(hi - lo, 5);
  lo = Math.floor((lo - s * 0.1) / s) * s; hi = Math.ceil((hi + s * 0.1) / s) * s;

  // Longer charts add a second line with the exact first and last dates.
  const long = x1 - x0 >= 60, B = long ? 42 : 26;
  const X = (n) => L + ((n - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);

  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": `Weight from ${fmtDay(pts[0].day)} to ${fmtDay(pts.at(-1).day)}. 7-day average went from ${pts[0].trend.toFixed(1)} to ${pts.at(-1).trend.toFixed(1)} pounds.` }, box);
  for (let v = lo; v <= hi + 1e-6; v += s) {
    el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: "grid" }, svg);
    el("text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end", class: "tick" }, svg, Math.round(v));
  }
  const ticks = dateTicks(x0, x1, W - L - R);
  ticks.forEach(([n, text]) => {
    el("line", { x1: X(n), x2: X(n), y1: H - B, y2: H - B + 4, class: "grid" }, svg);
    el("text", { x: X(n), y: H - B + 18, class: "tick", "text-anchor": "middle" }, svg, text);
  });
  if (long) {
    const year = x1 - x0 > 366;
    el("text", { x: L, y: H - 5, class: "tick ends-date" }, svg, `${finish ? "Start " : ""}${shortDate(x0, year)}`);
    el("text", { x: W - R, y: H - 5, class: "tick ends-date", "text-anchor": "end" }, svg, `${finish && finish === x1 ? "Goal " : ""}${shortDate(x1, year)}`);
  }
  if (showGoal) {
    el("line", { x1: L, x2: W - R, y1: Y(goal), y2: Y(goal), class: "goal" }, svg);
    el("text", { x: L + 4, y: Y(goal) - 6, class: "goal-label" }, svg, `Goal ${goal}`);
  }
  const r = Math.max(1.75, Math.min(4, X(x0 + 1) - X(x0)));
  for (const p of pts) el("circle", { cx: X(p.n), cy: Y(p.lb), r, class: "dot" }, svg);
  const path = (ps) => ps.map(([n, v], i) => `${i ? "L" : "M"}${X(n).toFixed(1)} ${Y(v).toFixed(1)}`).join("");
  if (pacePts.length) el("path", { d: path(pacePts), class: "pace" }, svg);
  el("path", { d: path(pts.map((p) => [p.n, p.trend])), class: "trend" }, svg);
  const end = last;
  el("circle", { cx: X(end.n), cy: Y(end.trend), r: 5, class: "end" }, svg);

  // Touch or hover anywhere to read the nearest weigh-in.
  const hover = el("g", { visibility: "hidden" }, svg);
  const rule = el("line", { y1: T, y2: H - B, class: "rule" }, hover);
  const mark = el("circle", { r: 5, class: "end" }, hover);
  const tip = document.createElement("div");
  tip.className = "tip"; tip.hidden = true;
  const tv = document.createElement("strong"), ta = document.createElement("span"), td = document.createElement("span");
  tip.append(tv, ta, td); box.append(tip);
  const hide = () => { tip.hidden = true; hover.setAttribute("visibility", "hidden"); };
  const place = (n, v) => {
    rule.setAttribute("x1", X(n)); rule.setAttribute("x2", X(n));
    mark.setAttribute("cx", X(n)); mark.setAttribute("cy", Y(v));
    hover.setAttribute("visibility", "visible");
  };
  const settle = (n) => {
    tip.hidden = false;
    const w = tip.offsetWidth, left = X(n) > W / 2 ? X(n) - w - 10 : X(n) + 10;
    tip.style.left = `${Math.max(0, Math.min(W - w, left))}px`;
  };
  const move = (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    if (finish > last.n && px > X(last.n) + 12) {
      // Past today there are no weigh-ins, so read the target for that day.
      const [[an, av], [bn, bv]] = pacePts.slice(-2);
      const n = Math.min(bn, Math.round(x0 + ((px - L) / (W - L - R)) * (x1 - x0)));
      place(n, av + ((n - an) / (bn - an)) * (bv - av));
      tv.textContent = `Target ${(av + ((n - an) / (bn - an)) * (bv - av)).toFixed(1)}`;
      ta.textContent = "";
      td.textContent = fmtDay(numDay(n), { month: "short", day: "numeric", year: "numeric" });
      settle(n);
      return;
    }
    const p = pts.reduce((a, b) => (Math.abs(X(b.n) - px) < Math.abs(X(a.n) - px) ? b : a));
    place(p.n, p.trend);
    tv.textContent = `${p.lb.toFixed(1)} lb${p.count > 1 ? ` from ${p.count}` : ""}`;
    ta.textContent = `7-day average ${p.trend.toFixed(1)}`;
    td.textContent = fmtDay(p.day, { weekday: "short", month: "short", day: "numeric" });
    settle(p.n);
  };
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("pointercancel", hide);
}
