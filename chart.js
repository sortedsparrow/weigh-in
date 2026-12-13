import { dayNum, numDay, targetOn, finishNum } from "./stats.js";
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

// Dots are each day's average, the solid line is the 7-day average, the dashed line is the target pace.
// pace: { start, plan } or null.
export function drawChart(box, all, { days, goal, now, pace }) {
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
  const W = box.clientWidth, H = 230, L = 34, R = 10, T = 12, B = 26;
  let lo = Math.min(...pts.map((p) => Math.min(p.lb, p.trend))), hi = Math.max(...pts.map((p) => Math.max(p.lb, p.trend)));
  const x1 = Math.max(dayNum(now), pts.at(-1).n);
  const x0 = Math.min(pts[0].n, x1 - 6);
  const pacePts = [];
  if (pace) {
    const at = (n) => [n, targetOn(n, pace.start, pace.plan)], end = finishNum(pace.start, pace.plan);
    const a = Math.max(x0, pace.start.n);
    if (a < x1) pacePts.push(at(a), ...(end > a && end < x1 ? [at(end)] : []), at(x1));
    for (const [, v] of pacePts) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  }
  // Show the goal line only once it is close enough not to flatten the data.
  const near = Math.max(hi - lo, 6);
  const showGoal = goal != null && goal >= lo - near && goal <= hi + near;
  if (showGoal) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  if (hi - lo < 4) { const m = (hi + lo) / 2; lo = m - 2; hi = m + 2; }
  const s = step(hi - lo, 4);
  lo = Math.floor((lo - s * 0.1) / s) * s; hi = Math.ceil((hi + s * 0.1) / s) * s;

  const X = (n) => L + ((n - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);

  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": `Weight from ${fmtDay(pts[0].day)} to ${fmtDay(pts.at(-1).day)}. 7-day average went from ${pts[0].trend.toFixed(1)} to ${pts.at(-1).trend.toFixed(1)} pounds.` }, box);
  for (let v = lo; v <= hi + 1e-6; v += s) {
    el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: "grid" }, svg);
    el("text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end", class: "tick" }, svg, Math.round(v));
  }
  const ticks = W > 480 ? 5 : 3, span = x1 - x0;
  for (let i = 0; i < ticks; i++) {
    const n = Math.round(x0 + (span * i) / (ticks - 1));
    const opts = span > 330 ? { month: "short", year: "numeric" } : undefined;
    el("text", { x: X(n), y: H - 6, class: "tick", "text-anchor": i === 0 ? "start" : i === ticks - 1 ? "end" : "middle" }, svg, fmtDay(numDay(n), opts));
  }
  if (showGoal) {
    el("line", { x1: L, x2: W - R, y1: Y(goal), y2: Y(goal), class: "goal" }, svg);
    el("text", { x: L + 4, y: Y(goal) - 6, class: "goal-label" }, svg, `Goal ${goal}`);
  }
  const r = pts.length > 120 ? 1.75 : pts.length > 45 ? 2.5 : 4;
  for (const p of pts) el("circle", { cx: X(p.n), cy: Y(p.lb), r, class: "dot" }, svg);
  const path = (ps) => ps.map(([n, v], i) => `${i ? "L" : "M"}${X(n).toFixed(1)} ${Y(v).toFixed(1)}`).join("");
  if (pacePts.length) el("path", { d: path(pacePts), class: "pace" }, svg);
  el("path", { d: path(pts.map((p) => [p.n, p.trend])), class: "trend" }, svg);
  const end = pts.at(-1);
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
  const move = (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    const p = pts.reduce((a, b) => (Math.abs(X(b.n) - px) < Math.abs(X(a.n) - px) ? b : a));
    rule.setAttribute("x1", X(p.n)); rule.setAttribute("x2", X(p.n));
    mark.setAttribute("cx", X(p.n)); mark.setAttribute("cy", Y(p.trend));
    hover.setAttribute("visibility", "visible");
    tv.textContent = `${p.lb.toFixed(1)} lb${p.count > 1 ? ` from ${p.count}` : ""}`;
    ta.textContent = `7-day average ${p.trend.toFixed(1)}`;
    td.textContent = fmtDay(p.day, { weekday: "short", month: "short", day: "numeric" });
    tip.hidden = false;
    const w = tip.offsetWidth, left = X(p.n) > W / 2 ? X(p.n) - w - 10 : X(p.n) + 10;
    tip.style.left = `${Math.max(0, Math.min(W - w, left))}px`;
  };
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("pointercancel", hide);
}
