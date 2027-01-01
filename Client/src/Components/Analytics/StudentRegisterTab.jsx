import { useEffect, useMemo, useState } from "react";
import { Download, MessageCircle, Phone, PhoneCall, Search, UserX } from "lucide-react";
import { fetchAllStudents } from "../../services/students";
import { fetchStudentDays } from "../../services/studentPerformance";
import { getSession } from "../../utils/authSession";
import { getCanonicalCentreKey, getCentreValueFromPortal, isAdminRole, isSatheeMitraRole, matchesPortalCentre } from "../../utils/portalMapping";
import { GROUPS, absentOn, buildRegister, isoOf, monthRange } from "../../utils/studentRegister";
import { downloadTableXlsx } from "../../utils/exportTable";
import { fetchFollowUps, setStudentStatus } from "../../services/followUps";
import FollowUpForm from "./FollowUpForm";
import { OUTCOME_LABELS } from "../../utils/followUpOutcomes";
import { absenceMessage, whatsappLink } from "../../utils/whatsapp";
import { isActiveStudent } from "../../utils/studentStatus";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { fetchHolidays } from "../../services/holidays";
import { holidaySetFor } from "../../utils/workingDays";
import HolidaysPanel from "./HolidaysPanel";
import LeaveForm from "./LeaveForm";
import LeavesPanel from "./LeavesPanel";
import { fetchStudentLeaves } from "../../services/studentLeaves";
import { LEAVE_REASONS, approvedLeaveOn, leaveStatus } from "../../utils/studentLeaves";

const TONES = {
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  orange: "border-orange-200 bg-orange-50 text-orange-800",
  red: "border-red-200 bg-red-50 text-red-800",
  slate: "border-slate-200 bg-slate-50 text-slate-700",
};
const groupMeta = Object.fromEntries(GROUPS.map((g) => [g.key, g]));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso) => (iso ? `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : "—");
const weekday = (iso) => ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][new Date(`${iso}T00:00:00`).getDay()];

function Cell({ value }) {
  if (value === "P") return <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-emerald-100 text-xs font-bold text-emerald-700" title="Present">✓</span>;
  if (value === "A") return <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-red-100 text-xs font-bold text-red-700" title="Absent">✗</span>;
  if (value === "-") return <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-slate-100 text-xs text-slate-500" title="Class held, not marked">–</span>;
  if (value === "H") return <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-violet-100 text-xs font-bold text-violet-700" title="Gone to hometown (approved leave; counts as absent)">H</span>;
  return <span className="inline-block h-6 w-6" title="No class for this course" />;
}

function GroupBadge({ group }) {
  const g = groupMeta[group];
  return <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONES[g.tone]}`}>{g.label}</span>;
}

/** "Called 23 Dec: Will come back (27 Dec) · by Asha" */
const followUpText = (f) =>
  f
    ? `${short(f.date)}: ${OUTCOME_LABELS[f.outcome] || f.outcome}${f.returnDate ? ` (on ${short(f.returnDate)})` : ""}${f.note ? ` – “${f.note}”` : ""}${f.createdByName ? ` · by ${f.createdByName}` : ""}`
    : "";

function WhatsAppLinks({ student, missed, centre }) {
  const message = absenceMessage({ name: student.name, missed, centre });
  const links = [
    ["Student", whatsappLink(student.phone, message)],
    ["Father", whatsappLink(student.parents?.fatherPhone, message)],
  ].filter(([, href]) => href);
  if (!links.length) return null;
  return links.map(([who, href]) => (
    <a
      key={who}
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
    >
      <MessageCircle size={12} /> WhatsApp {who.toLowerCase()}
    </a>
  ));
}

export default function StudentRegisterTab({ portalName }) {
  const role = getSession()?.role;
  const isAdmin = isAdminRole(role);
  // The admin and SATHEE MITRA log calls; partners only read.
  const canLog = isAdmin || isSatheeMitraRole(role);
  const [formFor, setFormFor] = useState(null); // student whose call is being logged
  const [showLeft, setShowLeft] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [month, setMonth] = useState(() => isoOf(new Date()).slice(0, 7));
  const [scope, setScope] = useState("centre");
  const [group, setGroup] = useState("");
  const [course, setCourse] = useState("");
  const [search, setSearch] = useState("");
  const [allCalls, setAllCalls] = useState(false);
  const [selected, setSelected] = useState(() => new Set()); // student ids ticked for "gone home"
  const [leaveFor, setLeaveFor] = useState(null); // students in the "gone home" form

  const range = useMemo(() => monthRange(month), [month]);
  const showAll = isAdmin && scope === "all";
  const centreParam = showAll ? "all" : getCentreValueFromPortal(portalName) || portalName;
  const requestKey = `${range.from}|${range.to}|${centreParam}`;

  const [students, setStudents] = useState(null);
  const [result, setResult] = useState({ key: "", days: [], error: "" });
  useEffect(() => {
    let live = true;
    fetchAllStudents()
      .then((rows) => live && setStudents(rows))
      .catch(() => live && setStudents([]));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    fetchStudentDays({ ...range, centre: centreParam })
      .then((days) => live && setResult({ key: requestKey, days, error: "" }))
      .catch((e) => live && setResult({ key: requestKey, days: [], error: e.response?.data?.message || "Could not load attendance" }));
    return () => {
      live = false;
    };
  }, [range, centreParam, requestKey]);

  // Holidays: not counted, like Sundays (every other working day is).
  const [holidayList, setHolidayList] = useState([]);
  useEffect(() => {
    let live = true;
    fetchHolidays(range)
      .then((rows) => live && setHolidayList(rows))
      .catch(() => live && setHolidayList([]));
    return () => {
      live = false;
    };
  }, [range]);

  // Students gone to their hometown (approved ones show as "H"; still absent).
  const todayIso = isoOf(new Date());
  const leaveRange = useMemo(() => ({ from: range.from, to: range.to > todayIso ? range.to : todayIso }), [range, todayIso]);
  const [leaves, setLeaves] = useState([]);
  const [leavesTick, setLeavesTick] = useState(0);
  useEffect(() => {
    let live = true;
    fetchStudentLeaves({ ...leaveRange, centre: centreParam })
      .then((rows) => live && setLeaves(rows))
      .catch(() => live && setLeaves([]));
    return () => {
      live = false;
    };
  }, [leaveRange, centreParam, leavesTick]);
  const reloadLeaves = () => setLeavesTick((n) => n + 1);

  const [followUps, setFollowUps] = useState({ key: "", list: [] });
  useEffect(() => {
    let live = true;
    fetchFollowUps({ ...range, centre: centreParam })
      .then(({ followUps: list }) => live && setFollowUps({ key: requestKey, list }))
      .catch(() => live && setFollowUps({ key: requestKey, list: [] }));
    return () => {
      live = false;
    };
  }, [range, centreParam, requestKey]);
  // Each student's latest call this month.
  const lastCall = useMemo(() => {
    const map = new Map();
    for (const f of followUps.list) {
      const prev = map.get(f.studentId);
      if (!prev || String(f.createdAt) > String(prev.createdAt)) map.set(f.studentId, f);
    }
    return map;
  }, [followUps.list]);

  const loading = students === null || result.key !== requestKey;

  const allCentreStudents = useMemo(
    () => (students || []).filter((s) => matchesPortalCentre(s.centre, portalName)),
    [students, portalName]
  );
  // Students marked "Left" are listed separately, not counted.
  const centreStudents = useMemo(() => allCentreStudents.filter(isActiveStudent), [allCentreStudents]);
  const leftStudents = useMemo(() => allCentreStudents.filter((s) => !isActiveStudent(s)), [allCentreStudents]);
  const register = useMemo(
    () =>
      loading || showAll
        ? null
        : buildRegister({ students: centreStudents, days: result.days, ...range, holidays: holidaySetFor(portalName, holidayList) }),
    [loading, showAll, centreStudents, result.days, range, portalName, holidayList]
  );

  // A day they were away on approved leave shows "H" (still absent).
  const cellOf = (r, d) => {
    const v = r.cells[d];
    return (v === "A" || v === "-") && approvedLeaveOn(leaves, r.student.id, d) ? "H" : v;
  };
  const rowById = useMemo(() => new Map((register?.rows || []).map((r) => [String(r.student.id), r])), [register]);
  const statusOf = (id) => {
    const r = rowById.get(String(id));
    const presentDates = r ? Object.keys(r.cells).filter((d) => r.cells[d] === "P") : [];
    return leaveStatus(leaves, id, todayIso, presentDates);
  };
  const studentsById = useMemo(() => new Map(centreStudents.map((st) => [String(st.id), st])), [centreStudents]);
  const toggleSelected = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Admin: every centre side by side.
  const comparison = useMemo(() => {
    if (loading || !showAll) return [];
    const byCentre = new Map();
    for (const s of students) {
      const key = getCanonicalCentreKey(s.centre);
      if (!key) continue;
      if (!byCentre.has(key)) byCentre.set(key, { name: s.centre, students: [], left: 0, key });
      if (isActiveStudent(s)) byCentre.get(key).students.push(s);
      else byCentre.get(key).left += 1;
    }
    return [...byCentre.values()]
      .map(({ name, students: list, left, key }) => {
        const r = buildRegister({ students: list, days: result.days, ...range, holidays: holidaySetFor(name, holidayList) });
        const withPct = r.rows.filter((row) => row.pct != null);
        const avg = withPct.length ? Math.round(withPct.reduce((sum, row) => sum + row.pct, 0) / withPct.length) : null;
        const calls = followUps.list.filter((f) => getCanonicalCentreKey(f.centre) === key).length;
        return { name, total: list.length, counts: r.counts, avg, left, calls };
      })
      .sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
  }, [loading, showAll, students, result.days, range, followUps.list, holidayList]);

  const courses = useMemo(() => [...new Set((register?.rows || []).map((r) => r.course))].sort(), [register]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (register?.rows || []).filter(
      (r) =>
        (!group || r.group === group) &&
        (!course || r.course === course) &&
        (!q || `${r.student.name} ${r.student.studentId || ""}`.toLowerCase().includes(q))
    );
  }, [register, group, course, search]);

  // The latest class day in the month: who wasn't there.
  const lastDay = register?.dates[register.dates.length - 1] || "";
  const notPresent = useMemo(
    () => (register && lastDay ? absentOn(register, lastDay).filter((r) => !course || r.course === course) : []),
    [register, lastDay, course]
  );

  const downloadRegister = () =>
    downloadTableXlsx({
      filename: `student-register-${month}`,
      sheetName: "Register",
      headers: ["Student ID", "Name", "Course", "Group", "Attendance %", "Days present", "Class days", "Last came", "Missed in a row", "Last call", "Phone", "Father's phone", ...register.dates.map(short)],
      rows: visible.map((r) => [
        r.student.studentId || "",
        r.student.name || "",
        r.course,
        groupMeta[r.group].label,
        r.pct ?? "",
        r.present,
        r.classDays,
        r.lastPresent,
        r.missedInARow,
        followUpText(lastCall.get(String(r.student.id))),
        r.student.phone || "",
        r.student.parents?.fatherPhone || "",
        ...register.dates.map((d) => ({ P: "P", A: "A", "-": "not marked", H: "gone home" })[cellOf(r, d)] || ""),
      ]),
    });

  const downloadCallList = () =>
    downloadTableXlsx({
      filename: `not-present-${lastDay}`,
      sheetName: "Call list",
      headers: ["Student ID", "Name", "Course", "Status", "Missed in a row", "Last came", "Last call", "Phone", "Father's phone"],
      rows: notPresent.map((r) => [
        r.student.studentId || "",
        r.student.name || "",
        r.course,
        r.notMarked ? "Not marked" : "Absent",
        r.missedInARow,
        r.lastPresent,
        followUpText(lastCall.get(String(r.student.id))),
        r.student.phone || "",
        r.student.parents?.fatherPhone || "",
      ]),
    });

  const onCallSaved = ({ followUp, student }) => {
    setFollowUps((prev) => ({ ...prev, list: [...prev.list, followUp] }));
    if (student) setStudents((prev) => (prev || []).map((s) => (String(s.id) === String(student.id) ? { ...s, ...student } : s)));
    setFormFor(null);
  };

  const makeActive = async (student) => {
    setStatusError("");
    try {
      const updated = await setStudentStatus(student.id, "active");
      setStudents((prev) => (prev || []).map((s) => (String(s.id) === String(updated.id) ? { ...s, ...updated } : s)));
    } catch (err) {
      setStatusError(getApiErrorMessage(err, "Could not change the student."));
    }
  };

  const btn = (active) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition ${active ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`;

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Month
          <input
            type="month"
            value={month}
            max={isoOf(new Date()).slice(0, 7)}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900"
          />
        </label>
        {isAdmin ? (
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
            <button type="button" className={btn(scope === "centre")} onClick={() => setScope("centre")}>This centre</button>
            <button type="button" className={btn(scope === "all")} onClick={() => setScope("all")}>Compare all centres</button>
          </div>
        ) : null}
      </div>
      <p className="text-xs text-slate-500">
        % = days present ÷ working days since the student joined. Every day except Sundays and holidays counts; a day
        their class was held but they were not marked, or no attendance was taken at all, counts as not present (“–”).
      </p>
      <HolidaysPanel
        holidays={holidayList}
        centre={showAll ? "" : getCentreValueFromPortal(portalName) || portalName}
        {...range}
        canEdit={isAdmin}
        onChange={setHolidayList}
      />

      {loading ? <p className="text-sm text-slate-500">Loading register…</p> : null}
      {!loading && result.error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{result.error}</p> : null}

      {!loading && !result.error && showAll ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[720px] text-sm text-slate-800">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-3 py-2 font-semibold">Centre</th>
                <th className="px-3 py-2 font-semibold">Students</th>
                {GROUPS.map((g) => <th key={g.key} className="px-3 py-2 font-semibold">{g.label}</th>)}
                <th className="px-3 py-2 font-semibold">Average %</th>
                <th className="px-3 py-2 font-semibold">Left</th>
                <th className="px-3 py-2 font-semibold">Calls logged</th>
              </tr>
            </thead>
            <tbody>
              {comparison.map((c) => (
                <tr key={c.name} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-medium text-slate-800">{c.name}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{c.total}</td>
                  {GROUPS.map((g) => (
                    <td key={g.key} className={`px-3 py-2 ${c.counts[g.key] && g.key !== "regular" ? "font-semibold text-red-700" : "text-slate-700"}`}>
                      {c.counts[g.key]}
                    </td>
                  ))}
                  <td className="px-3 py-2 font-semibold text-slate-900">{c.avg == null ? "—" : `${c.avg}%`}</td>
                  <td className="px-3 py-2 text-slate-700">{c.left}</td>
                  <td className="px-3 py-2 text-slate-700">{c.calls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {!loading && !result.error && register ? (
        <>
          {register.noAttendanceDays.length ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
              <b>No attendance was taken on {register.noAttendanceDays.length} working day{register.noAttendanceDays.length === 1 ? "" : "s"}:</b>{" "}
              {register.noAttendanceDays.map(short).join(", ")}. These count as not present for every student. If the Kendra
              was closed, the admin can add the day as a holiday.
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {GROUPS.map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => setGroup(group === g.key ? "" : g.key)}
                className={`rounded-xl border px-4 py-3 text-left transition ${TONES[g.tone]} ${group === g.key ? "ring-2 ring-blue-500" : ""}`}
              >
                <p className="text-xs font-semibold uppercase tracking-wide">{g.label}</p>
                <p className="mt-1 text-2xl font-bold">{register.counts[g.key]}</p>
                <p className="text-[11px] opacity-80">{g.hint}</p>
              </button>
            ))}
          </div>

          {lastDay && notPresent.length ? (
            <div className="rounded-2xl border border-red-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Not present on {weekday(lastDay)}, {short(lastDay)} ({notPresent.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    The last day class attendance was taken this month. Call or WhatsApp these families, then log what they
                    said. Called this month: <b className="text-slate-800">{notPresent.filter((r) => lastCall.has(String(r.student.id))).length} of {notPresent.length}</b>
                  </p>
                </div>
                <button type="button" onClick={downloadCallList} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <Download size={15} /> Call list
                </button>
              </div>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {notPresent.slice(0, allCalls ? notPresent.length : 9).map((r) => (
                  <li key={r.student.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm">
                    <p className="font-medium text-slate-800">
                      {r.student.name} <span className="text-xs text-slate-500">· {r.course}</span>
                    </p>
                    <p className="text-xs text-slate-600">
                      {statusOf(r.student.id)?.kind === "away" ? (
                        <b className="text-violet-700">Gone home, back {short(statusOf(r.student.id).leave.to)} · </b>
                      ) : null}
                      {r.notMarked ? "Not marked" : "Absent"}
                      {r.missedInARow > 1 ? ` · missed ${r.missedInARow} class days in a row` : ""}
                    </p>
                    {r.student.phone || r.student.parents?.fatherPhone ? (
                      <p className="mt-0.5 flex flex-wrap gap-3 text-xs">
                        {r.student.phone ? <a className="inline-flex items-center gap-1 text-blue-700" href={`tel:${r.student.phone}`}><Phone size={12} />{r.student.phone}</a> : null}
                        {r.student.parents?.fatherPhone ? <a className="inline-flex items-center gap-1 text-blue-700" href={`tel:${r.student.parents.fatherPhone}`}><Phone size={12} />Father {r.student.parents.fatherPhone}</a> : null}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-xs text-slate-500">No phone number saved</p>
                    )}
                    {lastCall.has(String(r.student.id)) ? (
                      <p className="mt-1 rounded bg-blue-50 px-2 py-1 text-[11px] text-blue-900">📞 {followUpText(lastCall.get(String(r.student.id)))}</p>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <WhatsAppLinks student={r.student} missed={r.missedInARow} centre={r.student.centre || ""} />
                      {canLog ? (
                        <button
                          type="button"
                          onClick={() => setFormFor(r.student)}
                          className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          <PhoneCall size={12} /> Log call
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
              {notPresent.length > 9 ? (
                <button type="button" onClick={() => setAllCalls((v) => !v)} className="mt-2 text-sm font-semibold text-blue-700">
                  {allCalls ? "Show fewer" : `Show all ${notPresent.length}`}
                </button>
              ) : null}
            </div>
          ) : null}

          <LeavesPanel
            leaves={leaves.filter((l) => studentsById.has(l.studentId))}
            studentsById={studentsById}
            statusOf={statusOf}
            isAdmin={isAdmin}
            canLog={canLog}
            onChanged={reloadLeaves}
          />

          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
              <label className="relative">
                <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student" className="w-44 rounded-lg border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-sm text-slate-900 placeholder:text-slate-400" />
              </label>
              <select value={course} onChange={(e) => setCourse(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900">
                <option value="">All courses</option>
                {courses.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {group ? (
                <button type="button" onClick={() => setGroup("")} className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                  {groupMeta[group].label} ✕
                </button>
              ) : null}
              <span className="text-xs text-slate-500">{visible.length} students · lowest attendance first</span>
              {canLog && selected.size ? (
                <>
                  <button
                    type="button"
                    onClick={() => setLeaveFor(centreStudents.filter((st) => selected.has(String(st.id))))}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white"
                  >
                    Mark gone to hometown ({selected.size})
                  </button>
                  <button type="button" onClick={() => setSelected(new Set())} className="text-xs font-semibold text-slate-600 hover:underline">
                    Clear
                  </button>
                </>
              ) : canLog ? (
                <span className="text-xs text-slate-500">Tick students to mark them gone to hometown.</span>
              ) : null}
              <button type="button" onClick={downloadRegister} disabled={!visible.length} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                <Download size={15} /> Download register
              </button>
            </div>
            {!register.dates.length ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500">No class attendance was taken this month.</p>
            ) : (
              <div className="max-h-[70vh] overflow-auto">
                <table className="border-separate border-spacing-0 text-sm text-slate-800">
                  <thead>
                    <tr className="text-left text-xs text-slate-600">
                      <th className="sticky left-0 top-0 z-20 min-w-[11rem] border-b border-slate-200 bg-slate-50 px-3 py-2 font-semibold">Student</th>
                      <th className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 px-2 py-2 font-semibold">%</th>
                      <th className="sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-2 py-2 font-semibold">Last came</th>
                      <th className="sticky top-0 z-10 min-w-[10rem] border-b border-slate-200 bg-slate-50 px-2 py-2 font-semibold">Last call</th>
                      {register.dates.map((d) => (
                        <th
                          key={d}
                          title={register.noAttendanceDays.includes(d) ? "No attendance taken this day" : undefined}
                          className={`sticky top-0 z-10 border-b border-slate-200 px-0.5 py-1 text-center font-medium ${register.noAttendanceDays.includes(d) ? "bg-red-100 text-red-800" : "bg-slate-50"}`}
                        >
                          <div className="text-[10px] text-slate-400">{weekday(d)}</div>
                          <div>{Number(d.slice(8))}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => (
                      <tr key={r.student.id} className="hover:bg-blue-50/40">
                        <td className="sticky left-0 z-10 border-b border-slate-100 bg-white px-3 py-1.5">
                          <p className="flex items-center gap-1.5 font-medium text-slate-800">
                            {canLog ? (
                              <input
                                type="checkbox"
                                aria-label={`Select ${r.student.name}`}
                                checked={selected.has(String(r.student.id))}
                                onChange={() => toggleSelected(String(r.student.id))}
                              />
                            ) : null}
                            {r.student.name}
                          </p>
                          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                            {r.course} <GroupBadge group={r.group} />
                          </p>
                          {(() => {
                            const st = statusOf(r.student.id);
                            if (!st) return null;
                            const l = st.leave;
                            const text =
                              st.kind === "away"
                                ? `Gone home · back ${short(l.to)}`
                                : st.kind === "waiting"
                                  ? `Gone home ${short(l.from)}–${short(l.to)} · waiting for approval`
                                  : `Not back · was due ${short(l.to)}`;
                            const tone = st.kind === "overdue" ? "bg-red-100 text-red-800" : st.kind === "waiting" ? "bg-amber-100 text-amber-900" : "bg-violet-100 text-violet-800";
                            return (
                              <p title={`${LEAVE_REASONS[l.reason] || l.reason}${l.note ? `: ${l.note}` : ""}`} className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${tone}`}>
                                {text}
                              </p>
                            );
                          })()}
                        </td>
                        <td className="border-b border-slate-100 px-2 py-1.5 text-center">
                          <p className="font-semibold text-slate-900">{r.pct == null ? "—" : `${r.pct}%`}</p>
                          <p className="text-[10px] text-slate-500">{r.present}/{r.classDays}</p>
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-2 py-1.5 text-xs text-slate-600">{r.lastPresent ? short(r.lastPresent) : "Not this month"}</td>
                        <td className="max-w-[14rem] border-b border-slate-100 px-2 py-1.5 text-[11px] text-slate-600">
                          {lastCall.has(String(r.student.id)) ? <span className="line-clamp-2">{followUpText(lastCall.get(String(r.student.id)))}</span> : null}
                          {canLog && r.group !== "regular" ? (
                            <button type="button" onClick={() => setFormFor(r.student)} className="font-semibold text-blue-700 hover:underline">
                              Log call
                            </button>
                          ) : null}
                        </td>
                        {register.dates.map((d) => (
                          <td key={d} className="border-b border-slate-100 px-0.5 py-1.5 text-center"><Cell value={cellOf(r, d)} /></td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p className="flex flex-wrap gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1"><Cell value="P" /> Present</span>
            <span className="flex items-center gap-1"><Cell value="A" /> Absent</span>
            <span className="flex items-center gap-1"><Cell value="-" /> Class held, not marked</span>
            <span className="flex items-center gap-1"><Cell value="H" /> Gone to hometown (approved; counts as absent)</span>
            <span>Blank: no class for that course</span>
          </p>

          {leftStudents.length ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <button type="button" onClick={() => setShowLeft((v) => !v)} className="flex w-full items-center justify-between gap-2 text-left">
                <span className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <UserX size={18} className="text-slate-500" /> Left the Kendra ({leftStudents.length})
                </span>
                <span className="text-sm font-semibold text-blue-700">{showLeft ? "Hide" : "Show"}</span>
              </button>
              <p className="text-xs text-slate-500">Not counted in the centre&apos;s strength or attendance %, and not on the class attendance sheet.</p>
              {statusError ? <p className="mt-2 text-sm text-red-700">{statusError}</p> : null}
              {showLeft ? (
                <ul className="mt-3 divide-y divide-slate-100">
                  {leftStudents.map((st) => (
                    <li key={st.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <div>
                        <p className="font-medium text-slate-800">{st.name} <span className="text-xs text-slate-500">· {st.course}</span></p>
                        <p className="text-xs text-slate-600">
                          {st.leftOn ? `Left on ${short(st.leftOn)}` : "Left"}
                          {st.leftReason ? `: “${st.leftReason}”` : ""}
                        </p>
                      </div>
                      {canLog ? (
                        <button type="button" onClick={() => makeActive(st)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                          Came back: make active
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      {formFor ? <FollowUpForm student={formFor} onClose={() => setFormFor(null)} onSaved={onCallSaved} /> : null}
      {leaveFor ? (
        <LeaveForm
          students={leaveFor}
          isAdmin={isAdmin}
          onClose={() => setLeaveFor(null)}
          onSaved={() => {
            setLeaveFor(null);
            setSelected(new Set());
            reloadLeaves();
          }}
        />
      ) : null}
    </section>
  );
}
