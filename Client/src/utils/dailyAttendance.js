// Helpers for Progress and Analytics -> Daily Attendance.

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const shortDate = (date) => {
  const [, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
};
export const longDate = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${MONTHS[m - 1]} ${y}`;
};
export const pct = (present, marked) => (marked ? Math.round((present / marked) * 1000) / 10 : 0);

export const PERIODS = [
  { key: "thisMonth", label: "This month" },
  { key: "lastMonth", label: "Last month" },
  { key: "last7", label: "Last 7 days" },
  { key: "last30", label: "Last 30 days" },
];

export const periodRange = (key, today = new Date()) => {
  const y = today.getFullYear();
  const m = today.getMonth();
  if (key === "lastMonth") return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) };
  if (key === "last7") return { from: ymd(new Date(y, m, today.getDate() - 6)), to: ymd(today) };
  if (key === "last30") return { from: ymd(new Date(y, m, today.getDate() - 29)), to: ymd(today) };
  return { from: ymd(new Date(y, m, 1)), to: ymd(today) };
};

/** Days -> one row per centre with totals, best and lowest day. */
export const summariseCentres = (days) => {
  const byCentre = new Map();
  for (const day of days) {
    if (!byCentre.has(day.centreKey)) byCentre.set(day.centreKey, { centreKey: day.centreKey, centre: day.centre, days: [] });
    byCentre.get(day.centreKey).days.push(day);
  }
  return [...byCentre.values()]
    .map((c) => {
      const present = c.days.reduce((s, d) => s + d.present, 0);
      const marked = c.days.reduce((s, d) => s + d.marked, 0);
      const withPct = c.days.map((d) => ({ ...d, percentage: pct(d.present, d.marked) }));
      const sorted = [...withPct].sort((a, b) => a.percentage - b.percentage);
      return {
        ...c,
        days: withPct,
        dayCount: c.days.length,
        avgPresent: Math.round(present / c.days.length),
        avgAbsent: Math.round((marked - present) / c.days.length),
        percentage: pct(present, marked),
        lowest: sorted[0],
        best: sorted[sorted.length - 1],
      };
    })
    .sort((a, b) => b.percentage - a.percentage);
};
