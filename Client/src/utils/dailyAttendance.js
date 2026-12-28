// Helpers for Progress and Analytics -> Daily Attendance.
import { getCanonicalCentreKey } from "./portalMapping";
import { classDays, holidaySetFor } from "./workingDays";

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

/** On `date`, was this student enrolled (joined, and not yet left)? */
const enrolledOn = (student, date) => {
  const joined = student.created_at ? ymd(new Date(student.created_at)) : "";
  if (joined && date < joined) return false;
  if (student.status === "left") return Boolean(student.leftOn) && date < student.leftOn;
  return true;
};

/**
 * One row per centre: every class day (working days, see utils/workingDays)
 * with enrolled / present / absent / not marked, and totals.
 *  days      [{ date, centreKey, centre, present, absent, marked }] from the server
 *  students  every student (their centre, joined date, left status)
 *  holidays  [{ centreKey, date }]
 * Attendance % = students present ÷ students enrolled, so students the
 * SATHEE MITRA never marks, and days no attendance was taken, count as not
 * present.
 */
export const summariseCentres = ({ days, students = [], holidays = [], range, today }) => {
  const centres = new Map();
  const centreFor = (key, name) => {
    if (!centres.has(key)) centres.set(key, { centreKey: key, centre: name, students: [], byDate: new Map() });
    return centres.get(key);
  };
  for (const s of students) {
    const key = getCanonicalCentreKey(s.centre);
    if (key) centreFor(key, s.centre).students.push(s);
  }
  for (const d of days) centreFor(d.centreKey, d.centre).byDate.set(d.date, d);

  return [...centres.values()]
    .map((c) => {
      const dates = classDays({
        ...range,
        ...(today ? { today } : {}),
        holidays: holidaySetFor(c.centre, holidays),
        takenDates: new Set(c.byDate.keys()),
      });
      const list = dates.map((date) => {
        const d = c.byDate.get(date) || { present: 0, absent: 0, marked: 0 };
        const enrolled = Math.max(c.students.filter((s) => enrolledOn(s, date)).length, d.marked);
        const notMarked = Math.max(0, enrolled - d.marked);
        return {
          date,
          centre: c.centre,
          present: d.present,
          absent: d.absent,
          marked: d.marked,
          notMarked,
          enrolled,
          noAttendance: d.marked === 0,
          percentage: pct(d.present, enrolled),
        };
      });
      const sum = (k) => list.reduce((n, d) => n + d[k], 0);
      const n = list.length || 1;
      const sorted = [...list].sort((a, b) => a.percentage - b.percentage);
      return {
        centreKey: c.centreKey,
        centre: c.centre,
        days: list,
        dayCount: list.length,
        noAttendanceDays: list.filter((d) => d.noAttendance).length,
        avgPresent: Math.round(sum("present") / n),
        avgAbsent: Math.round(sum("absent") / n),
        avgNotMarked: Math.round(sum("notMarked") / n),
        avgEnrolled: Math.round(sum("enrolled") / n),
        percentage: pct(sum("present"), sum("enrolled")),
        lowest: sorted[0],
        best: sorted[sorted.length - 1],
      };
    })
    .filter((c) => c.days.length)
    .sort((a, b) => b.percentage - a.percentage);
};
