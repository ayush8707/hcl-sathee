// Student Register (Progress and Analytics): who comes, who doesn't.
import { normalizeCourseCode } from "./courseSubjects";

export const GROUPS = [
  { key: "regular", label: "Regular", hint: "75% or more", tone: "emerald" },
  { key: "irregular", label: "Irregular", hint: "40–75%", tone: "amber" },
  { key: "rarely", label: "Rarely comes", hint: "below 40%", tone: "orange" },
  { key: "never", label: "Never came", hint: "marked absent every day", tone: "red" },
  { key: "unmarked", label: "Not marked", hint: "no attendance taken for them", tone: "slate" },
];

const pad = (n) => String(n).padStart(2, "0");
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "2026-12" -> { from: "2026-12-01", to: last day, or today if this month }. */
export const monthRange = (month, today = new Date()) => {
  const [y, m] = month.split("-").map(Number);
  const last = isoOf(new Date(y, m, 0));
  const todayIso = isoOf(today);
  return { from: `${month}-01`, to: last < todayIso ? last : todayIso };
};

const groupOf = ({ marked, present, pct }) => {
  if (!marked) return "unmarked";
  if (!present) return "never";
  if (pct >= 75) return "regular";
  if (pct >= 40) return "irregular";
  return "rarely";
};

/**
 * students: the centre's students. days: [{ studentId, date, present }].
 * A course's "class days" are the days attendance was taken for any of its
 * students. A student's % = days present ÷ class days of their course since
 * they joined, so a day nobody marked them counts as not present (it shows
 * as "–", not hidden).
 */
export const buildRegister = ({ students, days, from, to }) => {
  const byStudent = new Map();
  for (const d of days) {
    if (d.date < from || d.date > to) continue;
    const key = String(d.studentId);
    if (!byStudent.has(key)) byStudent.set(key, new Map());
    byStudent.get(key).set(d.date, d.present);
  }

  const withCourse = students.map((s) => ({ student: s, course: normalizeCourseCode(s.course) || "Other" }));
  const classDays = new Map(); // course -> Set(date)
  for (const { student, course } of withCourse) {
    const mine = byStudent.get(String(student.id));
    if (!mine) continue;
    if (!classDays.has(course)) classDays.set(course, new Set());
    for (const date of mine.keys()) classDays.get(course).add(date);
  }

  const allDates = [...new Set([...classDays.values()].flatMap((s) => [...s]))].sort();

  const rows = withCourse.map(({ student, course }) => {
    const mine = byStudent.get(String(student.id)) || new Map();
    const joined = student.created_at ? isoOf(new Date(student.created_at)) : "";
    const courseDays = [...(classDays.get(course) || [])].filter((d) => !joined || d >= joined).sort();
    const present = courseDays.filter((d) => mine.get(d) === true).length;
    const marked = mine.size;
    const pct = courseDays.length ? Math.round((present / courseDays.length) * 100) : null;
    // Last day they came, and days in a row not present up to the last class day.
    const lastPresent = [...courseDays].reverse().find((d) => mine.get(d) === true) || "";
    let missedInARow = 0;
    for (let i = courseDays.length - 1; i >= 0 && mine.get(courseDays[i]) !== true; i -= 1) missedInARow += 1;
    const cells = Object.fromEntries(
      allDates.map((d) => [d, !courseDays.includes(d) ? "" : mine.has(d) ? (mine.get(d) ? "P" : "A") : "-"])
    );
    return {
      student,
      course,
      present,
      classDays: courseDays.length,
      marked,
      pct,
      lastPresent,
      missedInARow,
      cells,
      group: groupOf({ marked, present, pct: pct ?? 0 }),
    };
  });

  rows.sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1) || b.missedInARow - a.missedInARow || String(a.student.name).localeCompare(String(b.student.name)));
  const counts = Object.fromEntries(GROUPS.map((g) => [g.key, rows.filter((r) => r.group === g.key).length]));
  return { rows, dates: allDates, counts };
};

/** Students of courses that had class `date` who were not present: marked absent, or not marked. */
export const absentOn = (register, date) =>
  register.rows
    .filter((r) => r.cells[date] === "A" || r.cells[date] === "-")
    .map((r) => ({ ...r, notMarked: r.cells[date] === "-" }));
