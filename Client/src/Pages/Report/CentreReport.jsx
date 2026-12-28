import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileBarChart2, Loader2, X } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MainLayout } from "../../Components/MainLayout";
import { fetchAllStudents } from "../../services/students";
import { isActiveStudent } from "../../utils/studentStatus";
import { fetchHolidays } from "../../services/holidays";
import { classDays, daysSinceJoined, holidaySetFor } from "../../utils/workingDays";
import { fetchMitraAttendanceRange } from "../../services/mitraAttendance";
import { fetchVishistAttendanceRange } from "../../services/vishistAttendance";
import { fetchLeaveRequests } from "../../services/leaveRequests";
import { fetchSupportQueries } from "../../services/supportQueries";
import { fetchAnnouncements } from "../../services/announcements";
import { fetchUsers } from "../../services/users";
import { fetchAttendanceDetail } from "../../services/dailySubjectAttendance";
import { fetchCourseTestMarks } from "../../services/testMarks";
import { getCentreValueFromPortal, isVishistUser, matchesPortalCentre } from "../../utils/portalMapping";
import {
  getCentreAddress,
  getCentreId,
  getCentrePlace,
} from "../../utils/centreDirectory";
import {
  normalizeCourseCode,
  getCourseSubjectConfig,
  resolveEnrolledSubjects,
} from "../../utils/courseSubjects";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { buildCentreReportPdf } from "../../utils/centreReportPdf";
import {
  PERIOD_TYPES,
  academicLabel,
  buildActivity,
  buildMonthlyTrend,
  buildOverview,
  buildPeriod,
  currentAcademicStart,
  currentMonthValue,
  recentYears,
} from "../../utils/kendraReport";
import {
  ActivitySection,
  EngagementSection,
  SectionTitle,
  SummarySection,
  YearOverviewSection,
} from "../../Components/Report/ReportSections";

const COURSES = ["JEE", "NEET", "SSC", "CLAT", "IBPS", "RRB", "ICAR", "CUET"];


const toDateOnly = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const isSatheeMitraRoleUser = (user) =>
  String(user?.role || "").trim().toUpperCase() === "SATHEE MITRA";

/** Average % across every mark recorded for a test — null when nothing was entered. */
const averageTestPercentage = (test) => {
  if (!test.marks.length) return null;
  const percentages = test.marks.map((mark) => {
    if (mark.subjectPercentage != null) return Number(mark.subjectPercentage) || 0;
    const total = Number(mark.totalMarks) || 0;
    return total > 0 ? (Number(mark.marksObtained) / total) * 100 : 0;
  });
  return Math.round((percentages.reduce((sum, p) => sum + p, 0) / percentages.length) * 10) / 10;
};

/**
 * Build one student x subject marks table for a single test. The column list
 * is the union of subjects marked for anyone in this test (e.g. across a CUET
 * class where students picked different domain subjects) — but a cell only
 * shows a mark for a subject the student actually opted into. A subject
 * they're not enrolled in shows "Not Opted"; one they are enrolled in but
 * has no mark entered shows "—" (not "0/0", which read as a zero score).
 * Only students with marks in the test are listed; `marked` / `total` count them.
 */
/** "2026-12-14T05:30:00Z" -> "2026-12-14" in the viewer's time zone. */
const localDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const buildMarksTable = (course, test, students, studentsById = new Map()) => {
  let subjects = [...new Set(test.marks.map((m) => m.subject))].sort();
  if (!subjects.length) {
    const config = getCourseSubjectConfig(course);
    subjects = config?.compulsory || [];
  }

  const marksByStudent = new Map();
  for (const mark of test.marks) {
    const key = String(mark.studentId);
    if (!marksByStudent.has(key)) marksByStudent.set(key, {});
    marksByStudent.get(key)[mark.subject] = mark;
  }

  // Everyone with a mark in this test is listed: the course's students first,
  // then anyone else the marks were entered for (a combined-batch student of
  // another course, or one whose centre/course is written differently).
  const listed = [...students];
  const listedIds = new Set(students.map((s) => String(s.id)));
  for (const id of marksByStudent.keys()) {
    if (listedIds.has(id)) continue;
    const student = studentsById.get(id);
    if (!student) continue; // student record deleted
    listed.push(student);
    listedIds.add(id);
  }

  const rows = listed.map((student) => {
    const enrolledSubjects = new Set(resolveEnrolledSubjects(course, student.subjects));
    const studentMarks = marksByStudent.get(String(student.id)) || {};
    return {
      student,
      cells: subjects.map((subject) => {
        const mark = studentMarks[subject];
        // A mark that was entered is always shown.
        if (mark) return `${mark.marksObtained}/${mark.totalMarks}`;
        return enrolledSubjects.has(subject) ? "—" : "Not Opted";
      }),
    };
  });
  // Only students who have marks in this test are listed; the heading still
  // says how many of the course's students that is.
  const markedRows = rows.filter((row) => marksByStudent.has(String(row.student.id)));
  const total = new Set([...students.map((s) => String(s.id)), ...markedRows.map((r) => String(r.student.id))]).size;

  return { test, subjects, rows: markedRows, marked: markedRows.length, total };
};

const buildPerformanceForCourse = ({ course, students, tests, marks, studentsById }) => {
  const marksByTestId = new Map();
  for (const mark of marks) {
    const key = String(mark.testId);
    if (!marksByTestId.has(key)) marksByTestId.set(key, []);
    marksByTestId.get(key).push(mark);
  }

  const testsWithType = tests.map((test) => {
    const testMarks = marksByTestId.get(String(test.id)) || [];
    return { ...test, testType: testMarks[0]?.testType || "performance", marks: testMarks };
  });
  // A test nobody has entered marks in (e.g. created by "+ Add" and never
  // used) isn't a test with zero scores: list it by name, don't chart it.
  const byDate = (a, b) => String(a.testDate).localeCompare(String(b.testDate)) || Number(a.id) - Number(b.id);
  const withMarks = testsWithType.filter((t) => t.marks.length);
  const emptyTests = testsWithType.filter((t) => !t.marks.length).sort(byDate).map((t) => t.name || "Unnamed test");

  // Every test with marks in the period is shown, so no entered marks are
  // hidden. Tests of an unknown type are treated as performance tests.
  const typeOf = (t) => (["pre-mid", "mid"].includes(t.testType) ? t.testType : "performance");
  const performanceTests = withMarks.filter((t) => typeOf(t) === "performance").sort(byDate);
  const preMidTests = withMarks.filter((t) => typeOf(t) === "pre-mid").sort(byDate);
  const midTests = withMarks.filter((t) => typeOf(t) === "mid").sort(byDate);

  const point = (fallback) => (test, index) => ({
    label: test.name || fallback(index),
    percentage: averageTestPercentage(test) ?? 0,
  });
  const trend = [
    ...performanceTests.map(point((i) => `Week ${i + 1}`)),
    ...preMidTests.map(point(() => "Pre-Mid")),
    ...midTests.map(point(() => "Mid")),
  ];

  const table = (test) => buildMarksTable(course, test, students, studentsById);
  return {
    performance: performanceTests.map(table),
    preMid: preMidTests.map(table),
    mid: midTests.map(table),
    trend,
    emptyTests,
  };
};

/**
 * Per-course attendance %, denominator = days that course actually took
 * attendance in the range. Also returns a day-by-day trend (whole course,
 * present-count / course size) across every day in the report's range —
 * a day with zero records is 0%, never skipped, matching the rest of the app.
 */
const buildAttendanceForCourse = (records, students, range, holidays = new Set()) => {
  const studentIds = new Set(students.map((s) => String(s.id)));
  const recordsByStudent = new Map();
  const presentIdsByDate = new Map();
  for (const record of records) {
    const key = String(record.studentId);
    if (!studentIds.has(key)) continue;
    if (!recordsByStudent.has(key)) recordsByStudent.set(key, []);
    recordsByStudent.get(key).push(record);

    if (record.status === "present") {
      if (!presentIdsByDate.has(record.date)) presentIdsByDate.set(record.date, new Set());
      presentIdsByDate.get(record.date).add(key);
    }
  }

  // Class days: every working day (not Sunday / holiday) plus any day
  // attendance was taken, so a working day with no attendance counts too.
  const takenDates = new Set();
  for (const student of students) {
    for (const record of recordsByStudent.get(String(student.id)) || []) {
      takenDates.add(record.date);
    }
  }
  const courseDays = classDays({ ...range, holidays, takenDates });

  const rows = students.map((student) => {
    const studentRecords = recordsByStudent.get(String(student.id)) || [];
    const totalDays = daysSinceJoined(courseDays, student).length;
    const studentDays = new Set(daysSinceJoined(courseDays, student));
    const presentDays = new Set(
      studentRecords.filter((r) => r.status === "present" && studentDays.has(r.date)).map((r) => r.date)
    ).size;
    const percentage = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 0;
    return { student, presentDays, totalDays, percentage };
  });

  const totalStudents = students.length;
  // Days after today have no attendance yet, so the trend stops at today.
  const today = toDateOnly(new Date());
  const trend = courseDays.filter((date) => date <= today).map((date) => ({
    label: date,
    percentage:
      totalStudents > 0
        ? Math.round(((presentIdsByDate.get(date)?.size || 0) / totalStudents) * 100)
        : 0,
  }));

  return { rows, trend };
};

function CourseMultiSelect({ selected, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const allChecked = selected.length === COURSES.length;

  const toggleAll = () => onChange(allChecked ? [] : [...COURSES]);
  const toggleCourse = (course) =>
    onChange(
      selected.includes(course)
        ? selected.filter((c) => c !== course)
        : [...selected, course]
    );

  const summary = allChecked
    ? "All Courses"
    : selected.length === 0
      ? "Select courses"
      : selected.length <= 2
        ? selected.join(", ")
        : `${selected.length} courses selected`;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3 text-left text-sm text-slate-700"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className={selected.length ? "text-slate-900" : "text-slate-400"}>{summary}</span>
        <ChevronDown
          size={16}
          className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-full z-20 mt-1.5 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
        >
          <label className="flex cursor-pointer items-center gap-2.5 border-b border-slate-100 px-3.5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={toggleAll}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            All
          </label>
          <div className="max-h-56 overflow-y-auto">
            {COURSES.map((course) => (
              <label
                key={course}
                className="flex cursor-pointer items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(course)}
                  onChange={() => toggleCourse(course)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                {course}
              </label>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MarksTable({ title, table }) {
  const colCount = table.subjects.length + 1;
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[480px] border-collapse text-sm">
        <thead>
          <tr className="bg-slate-50">
            <th
              colSpan={colCount}
              className="border-b border-slate-200 px-3 py-2 text-left font-semibold text-slate-700"
            >
              {title}
              {table.test.testDate ? ` — ${table.test.testDate}` : ""}
              <span className={`ml-2 font-normal ${table.marked < table.total ? "text-amber-700" : "text-slate-500"}`}>
                · {table.marked} of {table.total} students have marks
              </span>
            </th>
          </tr>
          <tr className="bg-slate-100">
            <th className="border-b border-slate-200 px-3 py-2 text-left font-semibold text-slate-600">
              Student
            </th>
            {table.subjects.map((subject) => (
              <th
                key={subject}
                className="border-b border-slate-200 px-3 py-2 text-left font-semibold text-slate-600"
              >
                {subject}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.length === 0 ? (
            <tr>
              <td colSpan={colCount} className="px-3 py-4 text-center text-slate-400">
                No students in this course.
              </td>
            </tr>
          ) : (
            table.rows.map((row) => (
              <tr key={row.student.id} className="odd:bg-white even:bg-slate-50">
                <td className="border-b border-slate-100 px-3 py-2 text-slate-800">
                  {row.student.name}
                </td>
                {row.cells.map((cell, i) => (
                  <td key={i} className="border-b border-slate-100 px-3 py-2 text-slate-700">
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function AttendanceTable({ rows }) {
  if (!rows.length) {
    return <p className="mt-1 text-sm text-slate-400">No students in this course.</p>;
  }
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[420px] border-collapse text-sm">
        <thead>
          <tr className="bg-slate-100">
            <th className="border-b border-slate-200 px-3 py-2 text-left font-semibold text-slate-600">
              Student
            </th>
            <th className="border-b border-slate-200 px-3 py-2 text-left font-semibold text-slate-600">
              Student ID
            </th>
            <th className="border-b border-slate-200 px-3 py-2 text-right font-semibold text-slate-600">
              Attendance %
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ student, percentage }) => (
            <tr key={student.id} className="odd:bg-white even:bg-slate-50">
              <td className="border-b border-slate-100 px-3 py-2 text-slate-800">{student.name}</td>
              <td className="border-b border-slate-100 px-3 py-2 font-mono text-slate-600">
                {student.studentId || student.enrollmentNo || student.id}
              </td>
              <td className="border-b border-slate-100 px-3 py-2 text-right font-semibold text-slate-800">
                {percentage}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Shared line-graph for both Performance (per test) and Attendance (per day) trends. */
function TrendChart({ title, data, xLabel }) {
  if (!data.length) return null;

  // Thin out x-axis labels once there are many points (e.g. a monthly attendance trend).
  const tickInterval = data.length > 10 ? Math.ceil(data.length / 10) - 1 : 0;

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <div className="mt-2 h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 5, right: 16, left: -16, bottom: xLabel ? 20 : 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: "#64748b" }}
              interval={tickInterval}
              angle={data.length > 6 ? -35 : 0}
              textAnchor={data.length > 6 ? "end" : "middle"}
              height={xLabel ? 40 : 24}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickFormatter={(v) => `${v}%`}
              width={36}
            />
            <Tooltip formatter={(value) => [`${value}%`, "Score"]} />
            <Line
              type="monotone"
              dataKey="percentage"
              stroke="#2563eb"
              strokeWidth={2}
              dot={{ r: 3, fill: "#2563eb" }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ExportReportModal({
  open,
  onClose,
  includeMitra,
  onToggleMitra,
  includeVishist,
  onToggleVishist,
  onDownload,
  exporting,
  error,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !exporting) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, exporting, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-bold text-slate-900">Download the report?</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Optionally include these sections, then export as PDF.
        </p>

        <div className="mt-4 space-y-2.5">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-700 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={includeMitra}
              onChange={(e) => onToggleMitra(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            Include SATHEE MITRA?
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-700 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={includeVishist}
              onChange={(e) => onToggleVishist(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            Include SATHEE VISHIST?
          </label>
        </div>

        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={exporting}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exporting ? (
              <>
                <Loader2 size={15} className="animate-spin" /> Preparing…
              </>
            ) : (
              "Download"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * "Kendra Report" (Admin only). Pick a period + courses, press Go — generates
 * a Performance section (weekly/pre-mid test marks, course-wise) and an
 * Attendance section (course-wise, attendance % for the same window), scoped
 * to only the selected courses. Missing data always shows as 0 / 0%, never
 * blank, per spec.
 */
export default function CentreReport({
  portalName,
  navItems,
  activeNav,
  onNavChange,
  onLogout,
  roleLabel,
}) {
  // Month by default: on a Monday "this week" has nothing in it yet.
  const [periodType, setPeriodType] = useState("monthly");
  const [month, setMonth] = useState(() => currentMonthValue());
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [academicStart, setAcademicStart] = useState(() => currentAcademicStart());
  const [selectedCourses, setSelectedCourses] = useState([...COURSES]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);

  const [downloadOpen, setDownloadOpen] = useState(false);
  const [includeMitra, setIncludeMitra] = useState(false);
  const [includeVishist, setIncludeVishist] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const centreValue = getCentreValueFromPortal(portalName) || portalName || "—";

  const openDownloadModal = () => {
    setIncludeMitra(false);
    setIncludeVishist(false);
    setExportError("");
    setDownloadOpen(true);
  };

  const handleGo = async () => {
    if (!selectedCourses.length) return;
    setLoading(true);
    setError("");
    try {
      const period = buildPeriod({ type: periodType, month, year, academicStart });
      // "Last week" is laid out like a week report.
      const reportPeriod = periodType === "lastweek" ? "weekly" : periodType;
      const range = { from: period.from, to: period.to };
      const isYear = period.groupBy === "month";

      // Attendance for this period and the previous one (for comparison);
      // course marks come for all dates and are split by period below.
      const [allStudents, attendanceRecords, prevAttendanceRecords, holidayList, ...courseTestData] = await Promise.all([
        fetchAllStudents(),
        fetchAttendanceDetail({ from: range.from, to: range.to, centre: portalName }),
        fetchAttendanceDetail({ from: period.prev.from, to: period.prev.to, centre: portalName }),
        // Holidays for both periods (attendance % counts every other working day).
        fetchHolidays({ from: period.prev.from < range.from ? period.prev.from : range.from, to: range.to }).catch(() => []),
        ...selectedCourses.map((course) => fetchCourseTestMarks({ course, centre: portalName })),
      ]);

      // Mentor and centre activity: a failure here should not stop the report.
      const activityLabels = ["mentor accounts", "Sathee Mitra attendance", "Vishist sessions", "leave requests", "queries", "announcements"];
      const activityResults = await Promise.allSettled([
        fetchUsers(),
        fetchMitraAttendanceRange(range.from, range.to),
        fetchVishistAttendanceRange(range.from, range.to, portalName),
        fetchLeaveRequests(),
        fetchSupportQueries(getCentreValueFromPortal(portalName)),
        fetchAnnouncements(),
      ]);
      const [users, mitraRecords, vishistRecords, leaves, queries, announcements] = activityResults.map((r) =>
        r.status === "fulfilled" ? r.value : []
      );
      const unavailable = activityLabels.filter((_, idx) => activityResults[idx].status === "rejected");

      const centreStudents = allStudents
        .filter((s) => matchesPortalCentre(s.centre, portalName) && isActiveStudent(s))
        .map((s) => ({ ...s, courseCode: normalizeCourseCode(s.course) }))
        .filter((s) => selectedCourses.includes(s.courseCode));

      const studentsById = new Map(allStudents.map((s) => [String(s.id), s]));
      const holidays = holidaySetFor(portalName, holidayList);
      const inPeriod = (date) => Boolean(date) && date >= range.from && date <= range.to;
      const performanceByCourse = {};
      const attendanceByCourse = {};
      selectedCourses.forEach((course, index) => {
        const courseStudents = centreStudents.filter((s) => s.courseCode === course);
        // A test counts in the period if it was held then, or if marks were
        // entered in it then (a test created earlier and filled in later).
        const enteredInPeriod = new Set(
          courseTestData[index].marks
            .filter((m) => [m.created_at, m.updated_at].some((d) => inPeriod(localDate(d))))
            .map((m) => String(m.testId))
        );
        const periodTests = courseTestData[index].tests.filter(
          (t) => inPeriod(t.testDate) || enteredInPeriod.has(String(t.id))
        );
        const periodTestIds = new Set(periodTests.map((t) => String(t.id)));
        performanceByCourse[course] = buildPerformanceForCourse({
          course,
          students: courseStudents,
          tests: periodTests,
          marks: courseTestData[index].marks.filter((m) => periodTestIds.has(String(m.testId))),
          studentsById,
        });
        attendanceByCourse[course] = isYear
          ? { rows: [], trend: [] }
          : buildAttendanceForCourse(attendanceRecords, courseStudents, range, holidays);
      });

      const allRecords = [...attendanceRecords, ...prevAttendanceRecords];
      const overview = buildOverview({ students: centreStudents, records: allRecords, courseTests: courseTestData, period, holidays });
      const monthlyTrend = isYear
        ? buildMonthlyTrend({ students: centreStudents, records: attendanceRecords, courseTests: courseTestData, period, holidays })
        : [];
      const centreUsers = users.filter((u) => matchesPortalCentre(u.centre, portalName));
      const activity = buildActivity({
        users: centreUsers,
        mitraRecords,
        vishistRecords,
        leaves,
        queries,
        announcements,
        period,
        matchesCentre: (centre) => matchesPortalCentre(centre, portalName),
      });

      // Render order is always canonical (JEE..CUET), never the order courses
      // happened to be checked/unchecked in the multi-select.
      const orderedCourses = [...selectedCourses].sort(
        (a, b) => COURSES.indexOf(a) - COURSES.indexOf(b)
      );
      // Courses without students get one line instead of empty charts/tables.
      const studentCourses = new Set(centreStudents.map((s) => s.courseCode));
      const activeCourses = orderedCourses.filter((course) => studentCourses.has(course));
      const emptyCourses = orderedCourses.filter((course) => !studentCourses.has(course));

      setReport({
        period: reportPeriod,
        periodInfo: period,
        isYear,
        courses: activeCourses,
        emptyCourses,
        range,
        generatedAt: new Date(),
        performanceByCourse,
        attendanceByCourse,
        overview,
        monthlyTrend,
        activity,
        unavailable,
      });
    } catch (err) {
      console.error("Centre report error:", err);
      setError(getApiErrorMessage(err, "Unable to generate the report. Please try again."));
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  // Build the report as soon as the page opens (this month, all courses), so
  // it never looks empty; the filters and Go change it afterwards.
  const autoBuilt = useRef(false);
  useEffect(() => {
    if (autoBuilt.current) return;
    autoBuilt.current = true;
    Promise.resolve().then(handleGo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDownloadPdf = async () => {
    if (!report) return;
    setExporting(true);
    setExportError("");
    try {
      let mitraRows = [];
      let vishistRows = [];

      if (includeMitra || includeVishist) {
        const allUsers = await fetchUsers();
        const centreUsers = allUsers.filter((u) => matchesPortalCentre(u.centre, portalName));

        if (includeMitra) {
          mitraRows = centreUsers
            .filter((u) => isSatheeMitraRoleUser(u) && !isVishistUser(u))
            .map((user) => ({ name: user.name, email: user.email, phone: user.phone }));
        }

        if (includeVishist) {
          vishistRows = centreUsers
            .filter((u) => isVishistUser(u))
            .map((user) => ({ name: user.name, email: user.email }));
        }
      }

      const doc = buildCentreReportPdf({
        centreValue,
        centreId: getCentreId(portalName),
        place: getCentrePlace(portalName),
        address: getCentreAddress(portalName),
        dateLabel: report.generatedAt.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
        periodLabel: report.period === "weekly" ? "Weekly" : "Monthly",
        periodTitle: report.periodInfo.label,
        rangeLabel: `${report.range.from} to ${report.range.to}`,
        isYear: report.isYear,
        summary: report.overview.summary,
        overview: report.overview,
        monthlyTrend: report.monthlyTrend,
        activity: report.activity,
        courses: report.courses,
        performanceByCourse: report.performanceByCourse,
        attendanceByCourse: report.attendanceByCourse,
        includeMitra,
        mitraRows,
        includeVishist,
        vishistRows,
      });

      const slug = String(centreValue).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const periodSlug = report.periodInfo.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      doc.save(`hcl-sathee-${slug || "centre"}-${periodSlug || report.period}-report-${toDateOnly(new Date())}.pdf`);
      setDownloadOpen(false);
    } catch (err) {
      console.error("Export report PDF error:", err);
      setExportError(getApiErrorMessage(err, "Unable to export the report. Please try again."));
    } finally {
      setExporting(false);
    }
  };

  return (
    <MainLayout
      portalName={portalName}
      navItems={navItems}
      activeNav={activeNav}
      onNavChange={onNavChange}
      onLogout={onLogout}
      roleLabel={roleLabel}
    >
      <div className="mx-auto max-w-5xl text-slate-900">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600">
            <FileBarChart2 size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Kendra Report</h1>
            <p className="mt-0.5 text-sm text-slate-500">{centreValue}</p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[180px]">
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Period
              </label>
              <select
                value={periodType}
                onChange={(e) => setPeriodType(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none"
              >
                {PERIOD_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {periodType === "monthly" ? (
              <div className="min-w-[170px]">
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Month
                </label>
                <input
                  type="month"
                  value={month}
                  max={currentMonthValue()}
                  onChange={(e) => e.target.value && setMonth(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none"
                />
              </div>
            ) : null}

            {periodType === "yearly" ? (
              <div className="min-w-[120px]">
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Year
                </label>
                <select
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none"
                >
                  {recentYears().map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            ) : null}

            {periodType === "academic" ? (
              <div className="min-w-[140px]">
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Academic year
                </label>
                <select
                  value={academicStart}
                  onChange={(e) => setAcademicStart(Number(e.target.value))}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none"
                >
                  {recentYears(5, new Date(currentAcademicStart(), 6, 1)).map((y) => (
                    <option key={y} value={y}>{academicLabel(y)}</option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="min-w-[220px]">
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Courses
              </label>
              <CourseMultiSelect selected={selectedCourses} onChange={setSelectedCourses} />
            </div>

            <button
              type="button"
              onClick={handleGo}
              disabled={selectedCourses.length === 0 || loading}
              className="h-11 rounded-xl bg-sky-600 px-6 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 size={15} className="animate-spin" />
                  {periodType === "yearly" || periodType === "academic" ? "Generating (year reports take a little longer)…" : "Generating…"}
                </span>
              ) : (
                "Go"
              )}
            </button>
          </div>

          {selectedCourses.length === 0 ? (
            <p className="mt-3 text-sm text-red-600">Select at least one course.</p>
          ) : null}
        </div>

        {error ? (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {!report && !loading && !error ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm text-slate-500">
              Choose a period and the courses to include, then press Go.
            </p>
          </div>
        ) : null}

        {report ? (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={openDownloadModal}
                className="mb-2 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Download size={15} /> Export Report
              </button>
            </div>

            <h2 className="text-center text-xl font-bold uppercase tracking-wide text-slate-900">
              {report.periodInfo.label} Report — {centreValue}
            </h2>
            <p className="mt-1 text-center text-sm text-slate-500">
              {report.range.from} to {report.range.to}
            </p>

            <div className="mt-6 flex flex-wrap items-start justify-between gap-6 border-b border-slate-200 pb-6">
              <div className="space-y-1 text-sm">
                <p>
                  <span className="font-semibold text-slate-700">Centre:</span> {centreValue}
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Kendra ID:</span>{" "}
                  {getCentreId(portalName) ?? "—"}
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Place:</span>{" "}
                  {getCentrePlace(portalName) ?? "—"}
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Address:</span>{" "}
                  {getCentreAddress(portalName) ?? "—"}
                </p>
              </div>
              <p className="text-sm font-medium text-slate-500">
                {report.generatedAt.toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </p>
            </div>

            <SummarySection summary={report.overview.summary} number={1} />

            {report.isYear ? (
              <YearOverviewSection
                number={2}
                trend={report.monthlyTrend}
                perStudent={report.overview.perStudent}
                courses={report.courses}
              />
            ) : (
            <>
            <section className="mt-10">
              <SectionTitle number={2}>Performance</SectionTitle>
              {report.emptyCourses.length ? (
                <p className="mt-3 text-sm text-slate-500">
                  No students enrolled in: {report.emptyCourses.join(", ")}.
                </p>
              ) : null}
              {report.courses.map((course) => (
                <div key={course} className="mt-6">
                  <h4 className="text-base font-semibold text-blue-700">{course}</h4>

                  <TrendChart title="Average Score Trend" data={report.performanceByCourse[course].trend} />
                  {report.performanceByCourse[course].emptyTests?.length ? (
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
                      No marks entered yet in: {report.performanceByCourse[course].emptyTests.join(", ")}.
                    </p>
                  ) : null}

                  <p className="mt-3 text-sm font-semibold text-slate-600">Performance Test</p>
                  {report.performanceByCourse[course].performance.length === 0 ? (
                    <p className="mt-1 text-sm text-slate-400">
                      No performance tests recorded for this period.
                    </p>
                  ) : (
                    report.performanceByCourse[course].performance.map((table, index) => (
                      <MarksTable key={table.test.id} title={table.test.name || `Week ${index + 1}`} table={table} />
                    ))
                  )}

                  {report.period === "monthly" || report.performanceByCourse[course].preMid.length ? (
                    <>
                      <p className="mt-5 text-sm font-semibold text-slate-600">Pre-Mid Test</p>
                      {report.performanceByCourse[course].preMid.length === 0 ? (
                        <p className="mt-1 text-sm text-slate-400">
                          No pre-mid test recorded for this period.
                        </p>
                      ) : (
                        report.performanceByCourse[course].preMid.map((table) => (
                          <MarksTable key={table.test.id} title={table.test.name || "Pre-Mid Test"} table={table} />
                        ))
                      )}
                    </>
                  ) : null}

                  {report.performanceByCourse[course].mid?.length ? (
                    <>
                      <p className="mt-5 text-sm font-semibold text-slate-600">Mid Test</p>
                      {report.performanceByCourse[course].mid.map((table) => (
                        <MarksTable key={table.test.id} title={table.test.name || "Mid Test"} table={table} />
                      ))}
                    </>
                  ) : null}
                </div>
              ))}
            </section>

            <section className="mt-10">
              <SectionTitle number={3}>Attendance</SectionTitle>
              {report.emptyCourses.length ? (
                <p className="mt-3 text-sm text-slate-500">
                  No students enrolled in: {report.emptyCourses.join(", ")}.
                </p>
              ) : null}
              {report.courses.map((course) => (
                <div key={course} className="mt-6">
                  <h4 className="text-base font-semibold text-blue-700">{course}</h4>
                  <TrendChart
                    title="Daily Attendance Trend"
                    data={report.attendanceByCourse[course].trend}
                    xLabel
                  />
                  <AttendanceTable rows={report.attendanceByCourse[course].rows} />
                </div>
              ))}
            </section>
            </>
            )}

            <EngagementSection overview={report.overview} number={report.isYear ? 3 : 4} />
            <ActivitySection activity={report.activity} unavailable={report.unavailable} number={report.isYear ? 4 : 5} />
          </div>
        ) : null}
      </div>

      <ExportReportModal
        open={downloadOpen}
        onClose={() => (exporting ? null : setDownloadOpen(false))}
        includeMitra={includeMitra}
        onToggleMitra={setIncludeMitra}
        includeVishist={includeVishist}
        onToggleVishist={setIncludeVishist}
        onDownload={handleDownloadPdf}
        exporting={exporting}
        error={exportError}
      />
    </MainLayout>
  );
}
