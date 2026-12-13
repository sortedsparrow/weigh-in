// Turning numbers and dates into words.
export const fmtDay = (d, opts = { month: "short", day: "numeric" }) =>
  new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
export const fmtTime = (t) => { const [h, m] = t.split(":"); return `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`; };
export const fmtClock = (d) => d.toLocaleTimeString("en-US", { hour: "numeric", ...(d.getMinutes() && { minute: "2-digit" }) });
export function fmtLeft(hours) {
  const m = Math.max(1, Math.round(hours * 60)), h = Math.floor(m / 60);
  return [h && `${h} hr`, m % 60 && `${m % 60} min`].filter(Boolean).join(" ");
}
