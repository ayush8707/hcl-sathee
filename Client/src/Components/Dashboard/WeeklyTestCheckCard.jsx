import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck } from "lucide-react";
import { fetchCourseTestMarks } from "../../services/testMarks";
import { normalizeCourseCode } from "../../utils/courseSubjects";
import { weeklyTestStatus, TEST_EVERY_DAYS, FULL_CLASS_SHARE } from "../../utils/weeklyTests";

const niceDate = (iso) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";

/**
 * Has each course had a performance test in the last 7 days, and did most of
 * the class take it? Shown on every dashboard: a reminder for the SATHEE
 * MITRA, a check for the admin.
 */
export function WeeklyTestCheckCard({ students = [], portalName, loadingStudents = false }) {
  const courses = useMemo(() => {
    const counts = new Map();
    for (const s of students) {
      const code = normalizeCourseCode(s.course);
      if (code) counts.set(code, (counts.get(code) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [students]);
  const courseKey = courses.map(([c]) => c).join(",");

  const [result, setResult] = useState({ key: "", data: {}, error: "" });
  useEffect(() => {
    if (!courseKey) return undefined;
    let active = true;
    const list = courseKey.split(",");
    Promise.all(list.map((course) => fetchCourseTestMarks({ course, centre: portalName }).catch(() => null)))
      .then((rows) => {
        if (!active) return;
        const data = Object.fromEntries(list.map((course, i) => [course, rows[i]]));
        const failed = rows.every((r) => r === null);
        setResult({ key: `${portalName}|${courseKey}`, data, error: failed ? "Test marks could not be loaded right now." : "" });
      });
    return () => {
      active = false;
    };
  }, [courseKey, portalName]);

  const loading = loadingStudents || (courseKey && result.key !== `${portalName}|${courseKey}`);
  const statuses = useMemo(
    () =>
      courses.map(([course, size]) => ({
        course,
        size,
        ...weeklyTestStatus(result.data[course], size, new Date()),
      })),
    [courses, result.data]
  );
  const behind = statuses.filter((s) => s.state !== "done");

  if (!loadingStudents && !courses.length) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ClipboardCheck size={18} className="text-blue-600" /> Performance tests this week
          </h3>
          <p className="text-xs text-slate-500">
            Every course should have a performance test with marks at least once every {TEST_EVERY_DAYS} days, taken by
            most of the class.
          </p>
        </div>
        {!loading && !result.error ? (
          behind.length ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200">
              <AlertTriangle size={13} /> {behind.length} of {statuses.length} course{statuses.length === 1 ? "" : "s"} need attention
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 size={13} /> All courses tested
            </span>
          )
        ) : null}
      </div>

      {loading ? <p className="mt-4 text-sm text-slate-400">Checking test marks…</p> : null}
      {!loading && result.error ? <p className="mt-4 text-sm text-red-700">{result.error}</p> : null}

      {!loading && !result.error ? (
        <ul className="mt-4 divide-y divide-slate-100">
          {statuses.map((s) => (
            <li key={s.course} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">{s.course}</p>
                <p className="text-xs text-slate-500">
                  {s.lastTest
                    ? `Last: ${s.lastTest.name || "Test"} on ${niceDate(s.lastTest.date)} · ${s.lastTest.marked} of ${s.size} students have marks`
                    : `No performance test marks yet · ${s.size} students`}
                </p>
              </div>
              {s.state === "done" ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  ✓ Done
                </span>
              ) : s.state === "partial" ? (
                <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                  ⚠ Only {Math.round(s.share * 100)}% of students tested
                </span>
              ) : (
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200">
                  ✕ {s.daysSince == null ? "Never tested" : `No test for ${s.daysSince} days`}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {!loading && !result.error && behind.length ? (
        <p className="mt-3 text-xs text-slate-500">
          “Done” needs a test in the last {TEST_EVERY_DAYS} days with marks for at least {Math.round(FULL_CLASS_SHARE * 100)}% of the
          course&apos;s students.
        </p>
      ) : null}
    </section>
  );
}
