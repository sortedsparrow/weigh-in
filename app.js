import * as data from "./data.js";
import { series, highest, planStart, finishNum, paceOn, fastGoal, weeklyRate, localDay, localTime, dayNum, numDay, FAST_MAX, STOP_HOURS, EAT_HOURS, WEEKLY_MAX } from "./stats.js";
import { fmtDay, fmtTime, fmtHour, fmtLeft } from "./format.js";
import { drawChart } from "./chart.js";

const $ = (id) => document.getElementById(id);
function make(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }
const one = (v) => v.toFixed(1);
const withYear = (d) => fmtDay(d, { month: "short", day: "numeric", ...(d.slice(0, 4) !== localDay().slice(0, 4) && { year: "numeric" }) });
const newestFirst = (a, b) => (a.day + a.time < b.day + b.time ? 1 : -1);
const logs = () => data.entries().sort(newestFirst);

function parseLb(text) {
  const v = Math.round(Number(text.trim().replace(",", ".")) * 10) / 10;
  return text.trim() && v >= 50 && v <= 1000 ? v : null;
}
const BAD_LB = "Enter a weight between 50 and 1000 lb.";

/* ---- Weight field with minus and plus; hold a button to move faster ---- */
function stepper(box, describedBy) {
  const input = make("input", { inputMode: "decimal", autocomplete: "off", placeholder: "Tap to type", ariaLabel: "Weight in pounds" });
  input.setAttribute("aria-describedby", describedBy);
  const button = (text, label, by) => {
    const b = make("button", { type: "button", textContent: text, ariaLabel: label });
    const nudge = (step = by) => {
      const v = parseLb(input.value);
      // Nothing entered yet: start from the last weight, or the target, so there is a number to adjust.
      input.value = one(v == null ? logs()[0]?.lb ?? data.state.plan.goal ?? 200 : Math.min(1000, Math.max(50, v + step)));
      $(describedBy).textContent = "";
    };
    let wait;
    const stop = () => clearTimeout(wait);
    // Held down: tenths at first, then whole pounds.
    const hold = (ms, ticks = 0) => { wait = setTimeout(() => { nudge(ticks < 12 ? by : by * 10); hold(ticks < 12 ? 70 : 110, ticks + 1); }, ms); };
    b.addEventListener("pointerdown", (e) => { if (e.button) return; stop(); nudge(); hold(450); });
    for (const t of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(t, stop);
    b.addEventListener("contextmenu", (e) => e.preventDefault());
    b.addEventListener("click", (e) => { if (e.detail === 0) nudge(); }); // keyboard and VoiceOver
    return b;
  };
  input.addEventListener("focus", () => input.select());
  input.addEventListener("input", () => { $(describedBy).textContent = ""; });
  box.append(button("−", "Down 0.1 pounds", -0.1), input, button("+", "Up 0.1 pounds", 0.1));
  return input;
}
const logLb = stepper($("log-step"), "log-error"), editLb = stepper($("edit-step"), "edit-error");

/* ---- Moving between screens ---- */
let view = "today", tab = "today", editing = null;
function show(next) {
  view = next;
  if (next !== "edit") tab = next;
  for (const v of ["today", "progress", "plan", "edit"]) $(`view-${v}`).hidden = v !== next;
  for (const b of $("tabs").children) { if (b.dataset.view === next) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
  render();
  scrollTo(0, 0);
}
$("tabs").onclick = (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.view); };

/* ---- Today ---- */
$("log").onsubmit = (e) => {
  e.preventDefault();
  const lb = parseLb(logLb.value);
  $("log-error").textContent = lb != null ? "" : logLb.value.trim() ? BAD_LB : "Type your weight first.";
  if (lb == null) { logLb.focus(); return; }
  logLb.blur();
  logLb.value = one(lb);
  data.saveLog({ day: localDay(), time: localTime(), lb });
  $("save").textContent = "Saved";
  setTimeout(() => { $("save").textContent = "Save now"; }, 1500);
};
$("other-time").onclick = () => openEdit(null);

const logRow = (e) => make("li", {}, make("button", { onclick: () => openEdit(e), ariaLabel: `Edit ${one(e.lb)} pounds at ${fmtTime(e.time)}` }, make("span", { textContent: fmtTime(e.time) }), make("strong", { textContent: one(e.lb) })));

function renderToday(all, pts) {
  const plan = data.state.plan, today = localDay(), pace = paceOn(all, plan, dayNum(today)), last = pts.at(-1);
  $("hero").textContent = last ? one(last.trend) : "--";
  const t = pace.target != null && one(pace.target);
  $("hero-sub").textContent = !last ? "Log your first weight below."
    : pace.kind === "noplan" ? `Highest average ${one(highest(pts).trend)}`
    : pace.kind === "nodata" ? `Last weigh-in was ${withYear(last.day)}`
    : pace.kind === "reached" ? `You’re at your target of ${plan.goal}`
    : pace.diff > 0 ? `${one(pace.diff)} above today’s target of ${t}`
    : pace.diff < 0 ? `${one(-pace.diff)} under today’s target of ${t}` : `Right on today’s target of ${t}`;
  renderFast(all, plan);
  const mine = all.filter((e) => e.day === today);
  $("today-card").hidden = !mine.length;
  if (mine.length) $("day-average").textContent = mine.length > 1 ? `Average ${one(last.day === today ? last.lb : pts.find((p) => p.day === today).lb)}` : "";
  $("today-list").replaceChildren(...mine.map(logRow));
  if (!logLb.value && document.activeElement !== logLb && all[0]) logLb.value = one(all[0].lb);
}

let fastText = "";
function renderFast(all, plan) {
  const now = new Date(), f = fastGoal(all, plan, now), box = $("fast");
  const card = (title, text, action) => ({ cls: "card", key: title + text, kids: () => [make("h2", { className: "big", textContent: title }), make("p", { className: "muted", textContent: text }), ...(action ? [action()] : [])] });
  let c;
  if (f.kind === "noplan") c = card("Set your plan", "Choose a target weight and weekly goal to get your pace and fasting goals.", () => make("button", { className: "primary", textContent: "Set my plan", onclick: () => show("plan") }));
  else if (f.kind === "nodata") c = card("No fasting goal yet", "Log a weight to see how you’re doing against your pace.");
  else if (f.kind === "reached") c = card("No fast tonight", "You’ve reached your target weight.");
  else if (f.kind === "on") c = card("No fast tonight", "You’re on pace. Keep doing what you’re doing.");
  else {
    const hours = 24 - f.start + f.end, range = `${fmtHour(f.start)} to ${fmtHour(f.end)}`;
    const head = f.active ? `Fasting now, ${fmtLeft(f.left)} left` : `${f.start < 17 ? "Today" : "Tonight"}’s fast, ${hours} hours`;
    c = { cls: `fast${f.kind === "well" ? " well" : ""}`, key: head + range, kids: () => {
      const from = plan.strict - 2, span = 24 + f.end + 2 - from, bar = make("div", { className: "bar" }, make("i")), ends = make("div", { className: "ends", ariaHidden: "true" }, make("span", { textContent: "Stop eating" }), make("span", { textContent: "Eat again" }));
      for (const n of [bar, ends]) { n.style.paddingLeft = `${((f.start - from) / span) * 100}%`; n.style.paddingRight = `${(2 / span) * 100}%`; }
      return [make("h2", { textContent: head }), make("p", { className: "big", textContent: range }), bar, ends];
    } };
  }
  if (fastText === c.cls + c.key) return; // unchanged: don't make VoiceOver read it again
  fastText = c.cls + c.key;
  box.className = c.cls;
  box.replaceChildren(...c.kids());
}

/* ---- Progress ---- */
let range = Number(localStorage.getItem("weigh-in-range") ?? 90), showAll = false;
function renderProgress(all, pts) {
  const plan = data.state.plan, start = planStart(pts, plan), on = plan.goal != null && start && start.lb > plan.goal;
  drawChart($("chart"), pts, { days: range, goal: plan.goal, now: localDay(), pace: on ? { start, plan } : null });
  $("legend").hidden = !pts.length;
  $("k-pace").hidden = !on;
  for (const b of $("ranges").children) b.setAttribute("aria-pressed", Number(b.dataset.days) === range);

  $("stats").hidden = $("history-card").hidden = !pts.length;
  if (!pts.length) return;
  const top = highest(pts), rate = weeklyRate(pts);
  const items = [
    ["Highest average", `${one(top.trend)} lb`],
    ["Down from highest", `${one(top.trend - pts.at(-1).trend)} lb`],
    [rate > 0.049 ? "Gaining per week" : "Losing per week", rate == null ? "Needs 2 weeks" : `${one(Math.abs(rate))} lb`, rate == null],
    ["Weekly goal", plan.goal == null ? "Not set" : `${weeklyText(plan.weekly)} lb`, plan.goal == null],
  ];
  $("stats").replaceChildren(...items.map(([k, v, soft]) => make("div", {}, make("dt", { textContent: k }), make("dd", { textContent: v, className: soft ? "soft" : "" }))));

  const open = new Set([...$("history").querySelectorAll("details[open]")].map((d) => d.dataset.day));
  const days = [...pts].reverse();
  $("more").hidden = showAll || days.length <= 14;
  $("more").textContent = `Show all ${days.length} days`;
  const byDay = Map.groupBy ? Map.groupBy(all, (e) => e.day) : all.reduce((m, e) => m.set(e.day, [...(m.get(e.day) ?? []), e]), new Map());
  $("history").replaceChildren(...(showAll ? days : days.slice(0, 14)).map((p) => {
    const d = make("details", { open: open.has(p.day) },
      make("summary", {}, make("span", { textContent: `${fmtDay(p.day, { weekday: "short" })}, ${withYear(p.day)}` }), make("span", { className: "muted", textContent: `${p.count} weigh-in${p.count > 1 ? "s" : ""}` }), make("strong", { textContent: one(p.lb) })),
      make("ul", {}, ...byDay.get(p.day).map(logRow)));
    d.dataset.day = p.day;
    return d;
  }));
}
$("more").onclick = () => { showAll = true; render(); };
$("ranges").onclick = (e) => {
  if (!e.target.dataset.days) return;
  range = Number(e.target.dataset.days);
  localStorage.setItem("weigh-in-range", range);
  render();
};

/* ---- Plan ---- */
const weeklyText = (v) => v.toFixed(2).replace(/0$/, "");
function options(select, values, text, value) {
  select.replaceChildren(...values.map((v) => make("option", { value: v, textContent: text(v) })));
  select.value = value;
}
const span = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

function renderPlan(pts) {
  const plan = data.state.plan, start = planStart(pts, plan), top = highest(pts);
  if (document.activeElement !== $("goal")) $("goal").value = plan.goal ?? "";
  $("weekly").textContent = weeklyText(plan.weekly);
  $("weekly-down").disabled = plan.weekly <= 0.25;
  $("weekly-up").disabled = plan.weekly >= WEEKLY_MAX;
  const end = start && finishNum(start, plan);
  $("plan-finish").textContent = plan.goal == null ? "Set a target weight to start your plan."
    : end ? `You’d reach ${plan.goal} lb around ${fmtDay(numDay(end), { month: "long", day: "numeric", year: "numeric" })}.` : start ? "" : "Your pace starts with your first weigh-in.";
  const fromTop = start && top && start.n === top.n;
  $("plan-start").textContent = plan.goal == null || !start ? "" : `Counted from ${fromTop ? "your highest average, " : ""}${one(start.lb)} lb on ${withYear(numDay(start.n))}.`;
  $("restart").hidden = plan.goal == null || !start || start.n === pts.at(-1).n || pts.at(-1).trend <= plan.goal;

  options($("strict"), span(...STOP_HOURS), fmtHour, plan.strict);
  options($("mild"), span(...STOP_HOURS), fmtHour, plan.mild);
  options($("end"), span(...EAT_HOURS), fmtHour, plan.end);
  options($("over"), [1, 2, 3, 4, 5], (v) => `${v} lb`, plan.over);

  const { session } = data.state;
  $("no-db").hidden = data.configured;
  $("signin").hidden = !data.configured || Boolean(session);
  $("account").hidden = !session;
  if (session) {
    const n = data.unsynced();
    $("account-text").textContent = `Signed in as ${session.email}. ${data.status === "syncing" ? "Syncing…" : n ? `${n} change${n > 1 ? "s" : ""} waiting to sync.` : "Everything is backed up."}`;
  }
}
function setGoal(v) {
  const top = highest(series(data.entries()));
  const bad = v != null && top && v >= top.trend;
  $("goal-error").textContent = bad ? `Choose a target below your highest average, ${one(top.trend)} lb.` : "";
  if (bad) return;
  const fresh = data.state.plan.goal == null || v == null;
  data.setPlan({ goal: v, ...(fresh && { startDay: v == null ? null : top?.day ?? null }) });
}
$("goal").onchange = () => {
  const text = $("goal").value, v = parseLb(text);
  if (text.trim() && v == null) { $("goal-error").textContent = BAD_LB; return; }
  setGoal(v);
};
$("goal").onkeydown = (e) => { if (e.key === "Enter") $("goal").blur(); };
const bumpGoal = (by) => () => {
  const cur = data.state.plan.goal, last = series(data.entries()).at(-1);
  if (cur == null && !last) { $("goal").focus(); return; }
  setGoal(Math.min(1000, Math.max(50, cur == null ? Math.round(last.trend) - 10 : cur + by)));
};
$("goal-down").onclick = bumpGoal(-1);
$("goal-up").onclick = bumpGoal(1);
$("weekly-down").onclick = () => data.setPlan({ weekly: data.state.plan.weekly - 0.25 });
$("weekly-up").onclick = () => data.setPlan({ weekly: data.state.plan.weekly + 0.25 });
for (const k of ["mild", "strict", "end", "over"]) $(k).onchange = () => {
  const before = data.state.plan;
  data.setPlan({ [k]: Number($(k).value) });
  const after = data.state.plan, names = { mild: "Above pace", strict: "Well above", end: "Eat again" };
  // Say so when a choice moved one of the other times.
  const moved = Object.keys(names).filter((n) => n !== k && after[n] !== before[n]).map((n) => `${names[n]} moved to ${fmtHour(after[n])}`);
  $("fast-note").textContent = moved.length ? `${moved.join(" and ")} to fit. Fasts can be up to ${FAST_MAX} hours.` : "";
};
$("restart").onclick = () => {
  const last = series(data.entries()).at(-1);
  if (confirm(`Start your pace again from ${one(last.trend)} lb? Your weigh-ins and highest average stay the same.`)) data.setPlan({ startDay: last.day });
};

/* ---- Add or edit one weigh-in ---- */
function openEdit(e) {
  editing = e;
  $("edit-title").textContent = e ? "Edit weigh-in" : "Add weigh-in";
  $("edit-save").textContent = e ? "Save changes" : "Save weight";
  $("edit-delete").hidden = !e;
  $("edit-error").textContent = "";
  editLb.value = e ? one(e.lb) : logLb.value;
  $("edit-day").value = e?.day ?? localDay();
  $("edit-day").max = localDay();
  $("edit-time").value = e?.time ?? localTime();
  show("edit");
}
$("edit-cancel").onclick = () => show(tab);
$("view-edit").onsubmit = (ev) => {
  ev.preventDefault();
  const lb = parseLb(editLb.value), day = $("edit-day").value, time = $("edit-time").value.slice(0, 5);
  const error = lb == null ? BAD_LB : !day || !time ? "Choose a day and time." : day + time > localDay() + localTime() ? "That time hasn’t happened yet." : "";
  $("edit-error").textContent = error;
  if (error) return;
  data.saveLog({ ...(editing && { id: editing.id }), day, time, lb });
  show(tab);
};
$("edit-delete").onclick = () => {
  if (!confirm(`Delete ${one(editing.lb)} lb from ${withYear(editing.day)} at ${fmtTime(editing.time)}?`)) return;
  data.removeLog(editing.id);
  show(tab);
};

/* ---- Backup ---- */
$("signin").onsubmit = async (e) => {
  e.preventDefault();
  const btn = $("signin").querySelector("button");
  btn.disabled = true; btn.textContent = "Signing in…"; $("signin-error").textContent = "";
  try {
    await data.signIn($("email").value.trim(), $("password").value);
    $("password").value = "";
  } catch (err) {
    $("signin-error").textContent = err instanceof TypeError ? "No connection. Try again when you’re online." : err.message;
  } finally { btn.disabled = false; btn.textContent = "Sign in"; }
};
$("signout").onclick = () => {
  const n = data.unsynced();
  if (!confirm(n ? `${n} change${n > 1 ? "s have" : " has"} not synced and will be lost. Sign out anyway?` : "Sign out? Your history stays in the database.")) return;
  data.signOut();
  logLb.value = "";
  show("today");
};
$("export").onclick = async () => {
  const csv = "date,time,weight_lb\n" + logs().reverse().map((e) => `${e.day},${e.time},${e.lb}`).join("\n") + "\n";
  const file = new File([csv], `weigh-ins-${localDay()}.csv`, { type: "text/csv" });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return; }
  const a = make("a", { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
function renderNotice() {
  const text = !data.configured ? "Saved on this device only. No database connected yet."
    : !data.state.session ? "Not backed up. Sign in to sync."
    : data.status === "offline" && data.unsynced() ? "Offline. Changes will sync when you reconnect."
    : data.status === "error" ? "Couldn’t reach the database. Tap to try again." : "";
  $("notice").textContent = text;
  $("notice").hidden = !text || view === "edit" || view === "plan";
}
$("notice").onclick = () => {
  if (data.state.session) { data.sync(); return; }
  show("plan");
  $("backup").scrollIntoView();
};

/* ---- Keeping the screen current ---- */
function render() {
  const all = logs(), pts = series(all);
  renderNotice();
  if (view === "today") renderToday(all, pts);
  if (view === "progress") renderProgress(all, pts);
  if (view === "plan") renderPlan(pts);
}
data.onChange(render);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { render(); data.sync(); } });
addEventListener("online", () => data.sync());
setInterval(() => { if (!document.hidden && view === "today") render(); }, 30000);
let width = innerWidth;
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; render(); } });

show("today");
data.sync();
navigator.serviceWorker?.register("sw.js").catch(() => {});
navigator.storage?.persist?.();
