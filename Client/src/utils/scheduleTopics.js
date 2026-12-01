/**
 * The topic planned in the monthly teaching schedule for a class, so the
 * SATHEE MITRA doesn't type it every time. Schedule rows look like
 * { subject, month: "September 2026", topic, start: "01 Sep", end: "05 Sep",
 *   status: "Pending" | "In Progress" | "Completed" }.
 */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const norm = (value = "") => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");

const yearOf = (month = "") => Number(String(month).match(/\d{4}/)?.[0]) || null;
const monthIndexOf = (text = "") => MONTHS.indexOf(String(text).trim().slice(0, 3).toLowerCase());

/** "01 Sep" / "1 September 2026" / a Date -> "YYYY-MM-DD", using the row's year. */
const toIso = (value, fallbackYear) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }
  const m = String(value ?? "").trim().match(/^(\d{1,2})\s+([A-Za-z]{3,9})(?:\s+(\d{4}))?$/);
  if (!m) return null;
  const month = monthIndexOf(m[2]);
  const year = Number(m[3]) || fallbackYear;
  if (month < 0 || !year) return null;
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
};

/** "YYYY-MM-DD" -> "September 2026"-style key for comparing with row.month. */
const monthKey = (iso) => {
  const [y, m] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};
const rowMonthKey = (month = "") => {
  const i = monthIndexOf(month);
  const y = yearOf(month);
  return i >= 0 && y ? `${MONTHS[i]} ${y}` : null;
};

/**
 * Best guess for what is taught in `subject` on `date` ("YYYY-MM-DD"):
 *  1. a row whose start-end dates include the date (not yet completed first);
 *  2. otherwise that month's first topic not yet completed, by start date.
 * Returns the topic text, or "" when the schedule has nothing for it.
 */
export const suggestTopic = (rows = [], subject = "", date = "") => {
  if (!date || !subject) return "";
  const forSubject = rows
    .filter((row) => norm(row.subject) === norm(subject) && String(row.topic || "").trim())
    .map((row) => {
      const year = yearOf(row.month);
      return { ...row, from: toIso(row.start, year), to: toIso(row.end, year) || toIso(row.start, year) };
    });
  if (!forSubject.length) return "";

  const notDone = (row) => norm(row.status) !== "completed";
  const byStart = (a, b) => String(a.from || "9999").localeCompare(String(b.from || "9999"));

  const today = forSubject.filter((row) => row.from && row.to && row.from <= date && date <= row.to);
  if (today.length) return (today.filter(notDone).sort(byStart)[0] || today.sort(byStart)[0]).topic.trim();

  const thisMonth = forSubject.filter((row) => rowMonthKey(row.month) === monthKey(date) && notDone(row)).sort(byStart);
  const upcoming = thisMonth.find((row) => !row.from || row.from >= date) || thisMonth[0];
  return upcoming ? upcoming.topic.trim() : "";
};
