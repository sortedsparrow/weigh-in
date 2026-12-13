// Saves on the phone first, then syncs with Supabase when there is a connection.
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import { newPlan, tidyPlan } from "./stats.js";

const KEY = "weigh-in-v2";
const URL_ = SUPABASE_URL.replace(/\/+$/, "");
export const configured = Boolean(URL_ && SUPABASE_KEY);

// logs: { id: {day, time, lb} }. pending: { id: the same, or null when deleted }, waiting to sync.
const blank = () => ({ logs: {}, plan: newPlan(), pending: {}, planPending: false, session: null, userId: null });
export let state = blank();
try { state = { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* start fresh */ }

export let status = "idle"; // idle | syncing | offline | error
let listener = () => {};
export const onChange = (fn) => { listener = fn; };
function commit() { localStorage.setItem(KEY, JSON.stringify(state)); listener(); }
function setStatus(s) { status = s; listener(); }

let timer;
const syncSoon = () => { clearTimeout(timer); timer = setTimeout(sync, 400); };
export const entries = () => Object.entries(state.logs).map(([id, e]) => ({ id, ...e }));
export function saveLog({ id = crypto.randomUUID(), day, time, lb }) {
  state.logs[id] = state.pending[id] = { day, time, lb };
  commit(); syncSoon();
}
export function removeLog(id) { delete state.logs[id]; state.pending[id] = null; commit(); syncSoon(); }
export function setPlan(change) { state.plan = tidyPlan({ ...state.plan, ...change }, Object.keys(change)[0]); state.planPending = true; commit(); syncSoon(); }
export const unsynced = () => Object.keys(state.pending).length + (state.planPending ? 1 : 0);

class AuthError extends Error {}

async function auth(grant, body) {
  const res = await fetch(`${URL_}/auth/v1/token?grant_type=${grant}`, {
    method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = j.msg || j.error_description || j.message || `Sign-in failed (${res.status})`;
    throw res.status >= 400 && res.status < 500 && res.status !== 429 ? new AuthError(msg) : new Error(msg);
  }
  state.session = { token: j.access_token, refresh: j.refresh_token, expires: Date.now() + j.expires_in * 1000, email: j.user.email };
  return j.user.id;
}

export async function signIn(email, password) {
  const id = await auth("password", { email, password });
  // A different person signed in on this device: never mix the two histories.
  if (state.userId && state.userId !== id) state = { ...blank(), session: state.session };
  state.userId = id;
  commit();
  await sync();
}

export function signOut() {
  const token = state.session?.token;
  if (token) fetch(`${URL_}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` } }).catch(() => {});
  state = blank();
  commit();
}

const renew = async () => { await auth("refresh_token", { refresh_token: state.session.refresh }); commit(); };

async function rest(path, opts = {}, retried = false) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    ...opts,
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${state.session.token}`, "Content-Type": "application/json", ...opts.headers },
  });
  if (res.status === 401) {
    if (retried) throw new AuthError("Session expired");
    await renew();
    return rest(path, opts, true);
  }
  if (!res.ok) throw new Error(`Database error ${res.status}`);
  return opts.method ? null : res.json();
}
const upsert = (path, body) => rest(path, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(body) });

const planRow = (p) => ({ goal_lb: p.goal, weekly_lb: p.weekly, start_day: p.startDay, fast_mild: p.mild, fast_strict: p.strict, fast_end: p.end, over_lb: p.over });
const rowPlan = (r) => ({ goal: r.goal_lb == null ? null : Number(r.goal_lb), weekly: Number(r.weekly_lb), startDay: r.start_day, mild: r.fast_mild, strict: r.fast_strict, end: r.fast_end, over: Number(r.over_lb) });

let running = false, again = false;
export async function sync() {
  if (!configured || !state.session) return;
  if (running) { again = true; return; }
  running = true;
  setStatus("syncing");
  const owner = state; // replaced on sign-out; stop if that happens midway
  try {
    if (state.session.expires < Date.now() + 60000) await renew();

    const sent = { ...state.pending };
    const updated_at = new Date().toISOString();
    const puts = Object.entries(sent).filter(([, e]) => e).map(([id, e]) => ({ id, day: e.day, at: e.time, lb: e.lb, updated_at }));
    const dels = Object.keys(sent).filter((id) => !sent[id]);
    if (puts.length) await upsert("weight_logs?on_conflict=user_id,id", puts);
    for (const id of dels) await rest(`weight_logs?id=eq.${id}`, { method: "DELETE" });
    const plan = state.plan;
    if (state.planPending) await upsert("weight_plan?on_conflict=user_id", { ...planRow(plan), updated_at });
    if (state !== owner) return;
    for (const id in sent) if (state.pending[id] === sent[id]) delete state.pending[id];
    if (state.plan === plan) state.planPending = false;
    commit();

    const rows = [];
    for (let off = 0; ; off += 1000) {
      const page = await rest(`weight_logs?select=id,day,at,lb&order=day,at,id&limit=1000&offset=${off}`);
      rows.push(...page);
      if (page.length < 1000) break;
    }
    const [row] = await rest("weight_plan?select=*");
    if (state !== owner) return;
    const logs = Object.fromEntries(rows.map((r) => [r.id, { day: r.day, time: r.at.slice(0, 5), lb: Number(r.lb) }]));
    for (const [id, e] of Object.entries(state.pending)) { if (e) logs[id] = e; else delete logs[id]; }
    state.logs = logs;
    if (!state.planPending && row) state.plan = rowPlan(row);
    status = "idle";
    commit();
  } catch (e) {
    if (state !== owner) return;
    if (e instanceof AuthError) { state.session = null; status = "idle"; commit(); }
    else setStatus(e instanceof TypeError ? "offline" : "error");
  } finally {
    running = false;
    if (again) { again = false; sync(); }
  }
}
