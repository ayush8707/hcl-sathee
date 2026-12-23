// Is a course's weekly performance test being taken? (Dashboard card.)

export const TEST_EVERY_DAYS = 7;
// "Done" needs marks for at least this share of the course's students.
export const FULL_CLASS_SHARE = 0.75;

const pad = (n) => String(n).padStart(2, "0");
const localIso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const daysBetween = (fromIso, toIso) =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000);

/**
 * From a course's { tests, marks } (GET /api/test-marks/course-marks):
 *  state "done"    - a performance test in the last 7 days, most students marked;
 *        "partial" - a recent test, but too few students have marks;
 *        "overdue" - no performance test with marks in the last 7 days.
 * A test counts on its test date, or the day its marks were entered if later.
 */
export const weeklyTestStatus = (courseData, courseSize, now = new Date()) => {
  const today = localIso(now);
  const tests = courseData?.tests || [];
  const marks = courseData?.marks || [];

  const byTest = new Map();
  for (const mark of marks) {
    if ((mark.testType || "performance") !== "performance") continue;
    const key = String(mark.testId);
    if (!byTest.has(key)) byTest.set(key, { students: new Set(), lastEntered: "" });
    const entry = byTest.get(key);
    entry.students.add(String(mark.studentId));
    const entered = mark.created_at ? localIso(new Date(mark.created_at)) : "";
    if (entered > entry.lastEntered) entry.lastEntered = entered;
  }

  const performance = tests
    .filter((t) => byTest.has(String(t.id)))
    .map((t) => {
      const entry = byTest.get(String(t.id));
      const date = [t.testDate || "", entry.lastEntered].sort().pop();
      return { name: t.name, date, marked: entry.students.size };
    })
    .filter((t) => t.date && t.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));

  const lastTest = performance[performance.length - 1] || null;
  if (!lastTest) return { state: "overdue", lastTest: null, daysSince: null, share: 0 };

  const daysSince = daysBetween(lastTest.date, today);
  // The best-covered test in the window decides "done".
  const recent = performance.filter((t) => daysBetween(t.date, today) < TEST_EVERY_DAYS);
  const best = recent.reduce((max, t) => Math.max(max, t.marked), 0);
  const share = courseSize ? Math.min(1, best / courseSize) : 0;

  if (!recent.length) return { state: "overdue", lastTest, daysSince, share: 0 };
  return { state: share >= FULL_CLASS_SHARE ? "done" : "partial", lastTest, daysSince, share };
};
