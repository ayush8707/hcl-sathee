/**
 * Reads a month timetable laid out as several weekly blocks, each with its
 * own dates (like the Ghatshila "December Month Schedule"):
 *
 *   1st Week Timetable …
 *   Time Slot | Monday | Tuesday | … | Saturday
 *             | 01 Dec | 02 Dec  | … | 05 Dec          <- dates
 *   MORNING SHIFT …                                    <- section title, skipped
 *   10:00 – 11:00AM | Quant/Maths / (SSC+RRB) ONLINE | …
 *   …
 *   2nd Week Timetable …
 *
 * Returns { days, weeks: [{ label, dates, slots: [{ time, cells }] }] } where
 * `dates[i]` ("YYYY-MM-DD") is the date of `days[i]` that week, or null when
 * the sheet has no dated weeks (then the plain weekly reader is used).
 */
const DAY_NAMES = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const text = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const dayOf = (v) => {
  const t = text(v).toLowerCase();
  const i = DAY_NAMES.findIndex((d) => t === d || t === d.slice(0, 3));
  return i;
};
const isTimeHeader = (v) => /^(time|time ?slot|timing|period|slot)s?$/i.test(text(v));
const isHeaderRow = (row) => row.some(isTimeHeader) && row.filter((c) => dayOf(c) >= 0).length >= 3;

/** A time range like "10:00 – 11:00AM" or "3:00 –4:00 PM (1HR)", tidied; else "". */
export const tidyTimeRange = (v) => {
  const t = text(v).replace(/\(.*?\)/g, "").trim();
  // Must start with the time ("Window: 10:30 AM – 5:45 PM" notes don't count).
  if (!/^\d{1,2}(:\d{2})?\s*(am|pm)?\s*[–—-]\s*\d{1,2}(:\d{2})?\s*(am|pm)?$/i.test(t)) return "";
  return t
    .replace(/\s*[–—-]\s*/g, " – ")
    .replace(/(\d)\s*(am|pm)\b/gi, (_, d, ap) => `${d} ${ap.toUpperCase()}`)
    .trim();
};

const UTC_DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** A date cell -> UTC midnight ms, or null. Accepts Date, Excel serial, "2026-12-01", "01 Dec 2026". */
const dateMs = (v) => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return Date.UTC(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === "number" && v > 30000 && v < 80000) return Date.UTC(1899, 11, 30) + Math.round(v) * UTC_DAY;
  const t = text(v);
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = t.match(/^(\d{1,2})[\s/-]+([A-Za-z]{3,9})[\s/-]+(\d{4})$/);
  if (m && MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) >= 0) {
    return Date.UTC(+m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), +m[1]);
  }
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // 01/12/2026 (day first, Indian style)
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
  return null;
};

/** The week's Monday, agreed by most date cells (so one typo doesn't move the week). */
const weekStart = (row, dayCols) => {
  const votes = new Map();
  for (const { col, day } of dayCols) {
    const ms = dateMs(row[col]);
    if (ms == null) continue;
    const monday = ms - day * UTC_DAY;
    votes.set(monday, (votes.get(monday) || 0) + 1);
  }
  let best = null;
  for (const [monday, n] of votes) if (!best || n > best.n) best = { monday, n };
  return best ? best.monday : null;
};

const weekLabel = (matrix, headerIndex, n) => {
  for (let i = headerIndex - 1; i >= Math.max(0, headerIndex - 4); i -= 1) {
    const hit = (matrix[i] || []).map(text).find((c) => /\bweek\b/i.test(c));
    if (hit) {
      const m = hit.match(/(\d+(st|nd|rd|th)?\s+week)/i);
      return m ? m[1].replace(/^\w/, (c) => c.toUpperCase()) : `Week ${n}`;
    }
  }
  return `Week ${n}`;
};

export const parseDatedWeeks = (matrix = []) => {
  const headers = matrix.map((row, i) => (isHeaderRow(row || []) ? i : -1)).filter((i) => i >= 0);
  if (!headers.length) return null;

  const weeks = [];
  let days = null;
  headers.forEach((h, n) => {
    const header = matrix[h];
    const timeCol = header.findIndex(isTimeHeader);
    const dayCols = header.map((c, col) => ({ col, day: dayOf(c) })).filter((d) => d.day >= 0);
    // The dates are on the next row(s) before the first class row.
    let r = h + 1;
    let monday = null;
    while (r < matrix.length && r <= h + 2 && monday == null) {
      monday = weekStart(matrix[r] || [], dayCols);
      if (monday == null) r += 1;
    }
    if (monday == null) return;

    const end = headers[n + 1] ?? matrix.length;
    const slots = [];
    for (let i = r + 1; i < end; i += 1) {
      const row = matrix[i] || [];
      const time = tidyTimeRange(row[timeCol]);
      if (!time) continue; // section titles, notes, blank rows
      slots.push({ time, cells: dayCols.map(({ col }) => text(row[col])) });
    }
    if (!slots.length) return;
    days = days || dayCols.map(({ day }) => DAY_LABELS[day]);
    weeks.push({
      label: weekLabel(matrix, h, weeks.length + 1),
      dates: dayCols.map(({ day }) => iso(monday + day * UTC_DAY)),
      slots,
    });
  });

  return weeks.length ? { days, weeks } : null;
};

/** The week of a dated timetable that contains `date` ("YYYY-MM-DD"), and the day's column. */
export const findWeek = (timetable, date) => {
  for (const week of timetable?.weeks || []) {
    const index = (week.dates || []).indexOf(date);
    if (index >= 0) return { week, index };
  }
  return null;
};
