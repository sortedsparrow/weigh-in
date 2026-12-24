import * as data from "./data.js";
import { series, highest, range30, planStart, finishNum, paceOn, fastState, fastStep, hungerWins, startOptions, makeFast, weeklyRate, localDay, localTime, dayNum, numDay, FAST_HOURS, WEEKLY_MAX } from "./stats.js";
import { fmtDay, fmtTime, fmtClock, fmtLeft } from "./format.js";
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

/* ---- New 30-day low ---- */
// Every new weigh-in is saved through here. Edits are not: fixing a typo is not a new low.
function addLog(entry) {
  const n = dayNum(localDay()), before = range30(data.entries(), n);
  data.saveLog(entry);
  if (before && entry.lb < before.low && dayNum(entry.day) > n - 30) celebrate(entry.lb, before.low);
}
function celebrate(lb, old) {
  $("party-lb").textContent = one(lb);
  $("party-text").textContent = `Your lowest weight in the last 30 days, ${one(old - lb)} lb under your previous low of ${one(old)}.`;
  burst($("confetti"), 60);
  $("party").showModal();
}
function burst(box, count) {
  box.replaceChildren(...Array.from({ length: count }, () => {
    const bit = make("i"), r = Math.random;
    bit.style.left = `${r() * 100}%`;
    bit.style.animationDelay = `${r() * 1.2}s`;
    bit.style.animationDuration = `${2.2 + r() * 1.8}s`;
    return bit;
  }));
}
$("party-close").onclick = () => $("party").close();

/* ---- Today ---- */
$("log").onsubmit = (e) => {
  e.preventDefault();
  const lb = parseLb(logLb.value);
  $("log-error").textContent = lb != null ? "" : logLb.value.trim() ? BAD_LB : "Type your weight first.";
  if (lb == null) { logLb.focus(); return; }
  logLb.blur();
  logLb.value = one(lb);
  addLog({ day: localDay(), time: localTime(), lb });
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
    : pace.diff > 0 ? `${one(pace.diff)} above your target average of ${t}`
    : pace.diff < 0 ? `${one(-pace.diff)} under your target average of ${t}` : `Right on your target average of ${t}`;
  const month = range30(all, dayNum(today));
  $("hero-range").hidden = !month;
  if (month) $("hero-range").textContent = `Last 30 days: ${one(month.low)} - ${one(month.high)}`;
  renderFast(all, plan);
  const mine = all.filter((e) => e.day === today);
  $("today-card").hidden = !mine.length;
  if (mine.length) $("day-average").textContent = mine.length > 1 ? `Average ${one(last.day === today ? last.lb : pts.find((p) => p.day === today).lb)}` : "";
  $("today-list").replaceChildren(...mine.map(logRow));
  if (!logLb.value && document.activeElement !== logLb && all[0]) logLb.value = one(all[0].lb);
}

const LIGHT = "Very light eating: healthy protein and fat only.";
let asking = false; // "What did you eat?" is open
let fastKey = "", tick = () => {}; // tick refreshes the card's times without rebuilding it
function renderFast(all, plan) {
  const now = new Date(), f = fastState(all, plan, data.state.fasts, now);
  if (f.state !== "active") asking = false;
  const s = f.state === "active" && fastStep(f, now), last = f.log?.at(-1);
  const key = [asking, s && s.step, s?.stop && +s.stop.at, f.log?.length, last && now - Date.parse(last.at) < 120000, f.early, plan.snacks.join(), f.state, f.day, f.hours, f.well, f.start && +f.start, f.end && +f.end].join();
  if (key !== fastKey) {
    fastKey = key;
    tick = () => {};
    const box = $("fast"), build = fastCards[f.state];
    box.className = "card";
    box.replaceChildren(...build(f, box, now));
  }
  tick(now);
}
const note = (title, text, ...more) => [make("h2", { className: "big", textContent: title }), make("p", { className: "muted", textContent: text }), ...more];
const button = (textContent, className, onclick) => make("button", { type: "button", textContent, className, onclick });
let pick = {}; // { day, start }: the start time last chosen, so the slider reopens there. No start means the earliest one.
const fastCards = {
  noplan: () => note("Set your plan", "Choose a target weight and weekly goal to get your pace and fasting goals.", button("Set my plan", "primary", () => show("plan"))),
  nodata: () => note("No fasting goal yet", "Log a weight to see how you\u2019re doing against your pace."),
  reached: () => note("No fast needed", "You\u2019ve reached your target weight."),
  on: () => note("No fast needed", "You\u2019re on pace. Keep it up!"),
  done: (f) => note(f.early ? "Fast ended early" : "Fast finished", "You\u2019re set until tomorrow."),
  skipped: (f) => note("Fast skipped", "You\u2019ll get a fresh start tomorrow.", button("Choose a time instead", "quiet flush", () => data.setFast(f.day, null))),

  offer(f, box) {
    box.className = `fast${f.well ? " well" : ""}`;
    const range = make("p", { className: "big" }), first = make("span"), last = make("span");
    const slider = make("input", { type: "range", min: 0, step: 1, value: 0, ariaLabel: "Start time" });
    const go = button("", "primary", () => data.setFast(f.day, makeFast(picked(), f.hours)));
    let times = [];
    if (pick.day !== f.day) pick = { day: f.day };
    const picked = () => times[slider.value];
    const paint = () => {
      const s = picked(), words = `${fmtClock(s)} to ${fmtClock(new Date(+s + f.hours * 3600000))}`;
      range.textContent = words;
      slider.setAttribute("aria-valuetext", words);
      go.textContent = s - Date.now() < 60000 ? "Start now" : `Start at ${fmtClock(s)}`;
    };
    slider.oninput = () => { pick.start = Number(slider.value) ? +picked() : null; paint(); };
    tick = (now) => {
      times = startOptions(data.state.fasts, now);
      slider.max = times.length - 1;
      slider.value = pick.start ? Math.max(0, times.findIndex((t) => +t >= pick.start)) : 0;
      first.textContent = times[0] - now < 60000 ? "Now" : fmtClock(times[0]);
      last.textContent = fmtClock(times.at(-1));
      paint();
    };
    return [make("h2", { textContent: `${f.hours}-hour fast. When do you want to start?` }), range, slider, make("div", { className: "ends", ariaHidden: "true" }, first, last),
      make("p", { className: "light", textContent: LIGHT }), make("div", { className: "actions" }, go, button("Skip today", "ghost", () => data.setFast(f.day, { skipped: true })))];
  },
  scheduled(f, box) {
    box.className = "fast";
    const head = make("h2");
    tick = (now) => { head.textContent = `Your fast starts in ${fmtLeft((f.start - now) / 3600000)}`; };
    return [head, make("p", { className: "big", textContent: `${fmtClock(f.start)} to ${fmtClock(f.end)}` }), make("p", { className: "light", textContent: LIGHT }),
      make("div", { className: "actions" }, button("Change or skip", "ghost", () => { pick = { day: f.day, start: +f.start }; data.setFast(f.day, null); }))];
  },
  active(f, box, now) {
    box.className = "fast";
    const s = fastStep(f, now), act = (type, change, extra) => () => data.logFast(f.day, type, change, extra);
    const h2 = (textContent) => make("h2", { textContent }), say = (textContent) => make("p", { className: "big say", textContent }), light = (textContent) => make("p", { className: "light", textContent });
    const actions = (...b) => make("div", { className: "actions" }, ...b);
    const ate = () => button("I ate something", "plain", () => { asking = true; render(); });
    const bite = data.state.plan.snacks[f.log.length % data.state.plan.snacks.length];
    const reward = (stop) => (stop.bite ? `a glass of water and ${data.state.plan.snacks[stop.at.getHours() % data.state.plan.snacks.length]}` : "a glass of water");

    if (asking) {
      const again = new Date(Date.now() + (f.end - f.start)), was = { from: f.start.toISOString() };
      const close = (fn) => () => { asking = false; fn(); };
      return [h2("What did you eat?"), say("One slip doesn\u2019t undo your day."),
        actions(button("Something light, keep going", "primary", close(act("light")))),
        light(`If it was a real meal, start over and finish ${fmtDay(localDay(again), { weekday: "long" })} at ${fmtClock(again)}, or stop here.`),
        actions(button("Start over", "ghost", close(() => act("meal", { start: new Date().toISOString(), end: again.toISOString() }, was)())),
          button("Stop here", "ghost", close(() => { data.logFast(f.day, "meal", {}, was); data.logFast(f.day, "stopped", { end: new Date().toISOString() }); }))),
        button("Never mind", "plain", close(render))];
    }
    if (s.step === "wait") {
      const left = say(""), hour = now.getHours(), late = hour >= 15 || hour < 4;
      tick = (t) => { left.textContent = `Check back in ${fmtLeft((s.until - t) / 3600000)}`; };
      return [h2(`Drink a big glass of water${late ? " or herbal tea" : ", tea or black coffee"}.`), left,
        light("Hunger often fades if you give it a few minutes. If you feel dizzy or shaky, eat and end your fast."),
        actions(button("It passed", "primary", act("passed")), button("I need a bite", "ghost", act("snack"))), ate()];
    }
    if (s.step === "still") return [h2("You waited it out."), say("Still hungry?"),
      actions(button("No, it passed", "primary", act("passed")), button("Yes, still hungry", "ghost", act("snack"))), ate()];
    if (s.step === "snack") return [h2("That\u2019s OK. Have a light bite:"), say(bite[0].toUpperCase() + bite.slice(1)), light("Eat it slowly. Your fast keeps going."),
      actions(button("Had it", "primary", act("light")), button("Don\u2019t need it", "ghost", act("passed")))];
    if (s.step === "reached") return [h2(s.stop.asleep ? "Good morning! You made it through the night." : "You made it!"), say(`${s.hours} hour${s.hours > 1 ? "s" : ""} in`),
      light(`Your reward: ${reward(s.stop)}.`),
      actions(button("Celebrate", "primary", () => { burst($("burst"), 40); data.logFast(f.day, "made"); }), button("I\u2019m hungry", "ghost", act("hungry"))), ate()];

    const last = f.log.at(-1), cheer = last && now - Date.parse(last.at) < 120000 && CHEERS[last.type];
    const head = h2(""), fill = make("i"), left = make("span"), next = s.stop?.at ?? f.end;
    tick = (t) => {
      head.textContent = `${s.stop ? s.stop.asleep ? "Next stop, after a night\u2019s sleep" : "Next stop" : "Last stretch"}: ${fmtLeft((next - t) / 3600000)}`;
      fill.style.width = `${((t - f.start) / (f.end - f.start)) * 100}%`;
      left.textContent = `${fmtLeft((f.end - t) / 3600000)} left`;
    };
    return [...(cheer ? [make("p", { className: "cheer", textContent: cheer })] : []), head, make("p", { className: "big", textContent: `Make it to ${fmtClock(next)}` }),
      light(s.stop ? `Then celebrate with ${reward(s.stop)}.` : "Then your fast is done."),
      make("div", { className: "bar" }, fill), make("div", { className: "ends" }, make("span", { textContent: `Fast ends ${fmtClock(f.end)}` }), left),
      actions(button("I\u2019m hungry", "primary", act("hungry")), button("I ate something", "ghost", () => { asking = true; render(); })),
      button("End early", "plain", () => { if (confirm("End this fast now?")) data.logFast(f.day, "stopped", { end: new Date().toISOString() }); })];
  },
  finished(f, box) {
    box.className = "fast";
    const h = Math.round((f.end - f.start) / 3600000), wins = hungerWins(f.log);
    return [make("h2", { textContent: "You finished your fast!" }), make("p", { className: "big", textContent: `${h} hours done` }),
      make("p", { className: "light", textContent: wins ? `You got through ${wins} hungry moment${wins > 1 ? "s" : ""}. Enjoy your next meal.` : "Enjoy your next meal." }),
      make("div", { className: "actions" }, button("Celebrate", "primary", () => { burst($("burst"), 60); data.logFast(f.day, "seen"); }))];
  },
};
const CHEERS = { made: "Nice work. On to the next one.", passed: "You got through it. Nice work.", light: "Still going. A light bite is fine.", meal: "Fresh start. You\u2019ve got this." };

/* ---- Progress ---- */
let range = Number(localStorage.getItem("weigh-in-range") ?? 90), showAll = false;
function drawWeight(box, pts, height) {
  const plan = data.state.plan, start = planStart(pts, plan), on = Boolean(plan.goal != null && start && start.lb > plan.goal);
  drawChart(box, pts, { days: range, goal: plan.goal, now: localDay(), pace: on ? { start, plan } : null, height });
  return on;
}
function renderProgress(all, pts) {
  const plan = data.state.plan, on = drawWeight($("chart"), pts);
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

  for (const k of ["short", "long"]) options($(k), span(...FAST_HOURS), (v) => `${v} hours`, plan[k]);
  options($("over"), [1, 2, 3, 4, 5], (v) => `${v} lb`, plan.over);

  if (document.activeElement !== $("snacks")) $("snacks").value = plan.snacks.join("\n");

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
for (const k of ["short", "long", "over"]) $(k).onchange = () => data.setPlan({ [k]: Number($(k).value) });
$("snacks").onchange = () => data.setPlan({ snacks: $("snacks").value.split("\n") });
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
  if (editing) data.saveLog({ id: editing.id, day, time, lb });
  else addLog({ day, time, lb });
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
  const text = !data.configured ? ""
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
const sideways = matchMedia("(orientation: landscape) and (max-height: 500px)");
function render() {
  const all = logs(), pts = series(all), wide = sideways.matches;
  // Phone on its side: only the chart, filling the screen. The screen underneath keeps its place.
  $("wide").hidden = !wide;
  document.body.classList.toggle("sideways", wide);
  if (wide) { drawWeight($("wide-chart"), pts, $("wide-chart").clientHeight); return; }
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
addEventListener("resize", () => { if (innerWidth !== width || sideways.matches) { width = innerWidth; render(); } });
sideways.addEventListener("change", render);

show("today");
data.sync();
navigator.serviceWorker?.register("sw.js").catch(() => {});
navigator.storage?.persist?.();
