import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, CheckCheck, Download, Lock, Pencil, Search, Undo2 } from "lucide-react";
import { approveVishistAttendance, fetchVishistRegister, sendBackVishistSession, updateVishistDiary } from "../../services/vishistAttendance";
import { getSession } from "../../utils/authSession";
import { getCanonicalCentreKey, getCentreValueFromPortal, isAdminRole, isSatheeMitraRole } from "../../utils/portalMapping";
import { buildVishistRegister, diaryEntries, isoOf } from "../../utils/vishistRegister";
import { monthRange } from "../../utils/studentRegister";
import { downloadTableXlsx } from "../../utils/exportTable";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { RATING_LABELS, diaryReady } from "../../utils/vishistDiary";
import DiaryFields from "../Attendance/DiaryFields";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso) => (iso ? `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : "—");
const weekday = (iso) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${iso}T00:00:00`).getDay()];
const cap = (s) => String(s || "").replace(/^\w/, (c) => c.toUpperCase());

function Cell({ value }) {
  if (value === "came") return <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-emerald-100 text-xs font-bold text-emerald-700" title="Came · approved by admin">✓</span>;
  if (value === "pending") return <span className="inline-flex h-6 w-6 items-center justify-center rounded border-2 border-dashed border-emerald-400 bg-white text-xs font-bold text-emerald-700" title="Came · waiting for admin approval">✓</span>;
  if (value === "absent") return <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-red-100 text-xs font-bold text-red-700" title="Didn't come">✗</span>;
  if (value === "missing") return <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-amber-100 text-xs font-bold text-amber-800" title="Visit day, not recorded">!</span>;
  return <span className="inline-block h-6 w-6" title="Not a visit day" />;
}

function Tile({ label, value, sub, tone }) {
  const tones = {
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
    red: "border-red-200 bg-red-50 text-red-800",
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    slate: "border-slate-200 bg-white text-slate-800",
  };
  return (
    <div className={`rounded-xl border px-4 py-3 ${tones[tone]}`}>
      <p className="text-xs font-semibold uppercase tracking-wide">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {sub ? <p className="text-[11px] opacity-80">{sub}</p> : null}
    </div>
  );
}

/** "4/5 · Mostly understood" pill, coloured by how well it went. */
function RatingPill({ rating }) {
  if (!rating) return null;
  const tone = rating <= 2 ? "bg-red-50 text-red-800 ring-red-200" : rating === 3 ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-emerald-50 text-emerald-800 ring-emerald-200";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${tone}`} title="Did the students understand?">
      {"★".repeat(rating)}
      <span className="opacity-40">{"★".repeat(5 - rating)}</span> {rating}/5 · {RATING_LABELS[rating]}
    </span>
  );
}

const ratingText = (avg) => (avg == null ? "—" : `${avg}/5`);

/** Where a session that took place stands: "approved" | "sentBack" | "waiting". */
const reviewState = (e) => (e.status === "approved" ? "approved" : e.reviewNote ? "sentBack" : "waiting");
const REVIEW_FILTERS = [
  { key: "", label: "All" },
  { key: "waiting", label: "Waiting for approval" },
  { key: "sentBack", label: "Sent back" },
  { key: "approved", label: "Approved" },
];

/** One diary row: what was taught, editable by the admin / SATHEE MITRA. */
function DiaryEntry({ entry, canEdit, isAdmin, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState({ topicTaught: "", chapter: "", homework: "", rating: null, feedback: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const startEdit = () => {
    setValue({
      topicTaught: entry.topicTaught || "",
      chapter: entry.chapter || "",
      homework: entry.homework || "",
      rating: entry.rating || null,
      feedback: entry.feedback || "",
    });
    setError("");
    setEditing(true);
  };
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      onSaved(await updateVishistDiary(entry.id, value));
      setEditing(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save."));
    } finally {
      setSaving(false);
    }
  };
  const noTopic = !String(entry.topicTaught || "").trim();
  const state = reviewState(entry);
  // Approved sessions are locked for the SATHEE MITRA; the admin can still correct them.
  const mayEdit = canEdit && (isAdmin || state !== "approved");
  const [sendingBack, setSendingBack] = useState(false);
  const [note, setNote] = useState("");
  const approve = async () => {
    setSaving(true);
    setError("");
    try {
      onSaved(await approveVishistAttendance(entry.id));
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not approve."));
    } finally {
      setSaving(false);
    }
  };
  const sendBack = async (text = note) => {
    setSaving(true);
    setError("");
    try {
      onSaved(await sendBackVishistSession(entry.id, text));
      setSendingBack(false);
      setNote("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not send it back."));
    } finally {
      setSaving(false);
    }
  };
  return (
    <li className={`rounded-xl border bg-white p-4 shadow-sm ${state === "sentBack" ? "border-red-300" : noTopic ? "border-amber-300" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">
            {weekday(entry.date)}, {short(entry.date)}
            {entry.timeSlot ? ` · ${entry.timeSlot}` : ""} · {entry.subject || "Subject not set"}
          </p>
          <p className="text-sm font-semibold text-slate-900">{entry.teacherName || entry.vishistName}</p>
        </div>
        <div className="flex items-center gap-2">
          {entry.studentsPresent != null ? (
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">{entry.studentsPresent} students</span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600" title="No class attendance found for this subject that day">Class attendance not taken</span>
          )}
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              state === "approved" ? "bg-emerald-50 text-emerald-700" : state === "sentBack" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
            }`}
          >
            {state === "approved" ? "Approved" : state === "sentBack" ? "Sent back" : "Waiting for admin"}
          </span>
        </div>
      </div>

      {state === "sentBack" ? (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          <b>Admin asked to correct:</b> {entry.reviewNote}
          {!isAdmin ? <span className="block text-xs">Edit the session below; it then goes back to the admin.</span> : null}
        </p>
      ) : null}
      {editing ? (
        <div className="mt-3 space-y-2">
          <DiaryFields value={value} onChange={setValue} autoFocus subject={entry.subject || ""} />
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={saving || !diaryReady(value, entry.subject || "")} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 text-sm text-slate-800">
          {noTopic ? (
            <p className="font-semibold text-amber-800">
              {isAdmin
                ? state === "sentBack"
                  ? "Topic not written yet · waiting for the SATHEE MITRA to write it"
                  : "Topic not written by the SATHEE MITRA"
                : "Topic not written"}
            </p>
          ) : (
            <p>
              <BookOpen size={14} className="mr-1 inline text-slate-500" />
              {entry.chapter ? <span className="font-semibold">{entry.chapter}: </span> : null}
              {entry.topicTaught}
            </p>
          )}
          {entry.homework ? <p className="mt-0.5 text-xs text-slate-600">Homework / test: {entry.homework}</p> : null}
          {entry.rating || entry.feedback ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <RatingPill rating={entry.rating} />
              {entry.feedback ? <span className="text-xs italic text-slate-600">“{entry.feedback}”</span> : null}
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-400">No feedback given</p>
          )}
          {entry.repeatOf ? (
            <p className="mt-1 inline-block rounded bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-800">
              Same topic as on {short(entry.repeatOf)}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            {entry.photoUrl ? (
              <a href={entry.photoUrl} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 hover:underline">
                View photo
              </a>
            ) : null}
            {entry.markedByName ? <span className="text-slate-500">Recorded by {entry.markedByName}</span> : null}
            {mayEdit && isAdmin ? (
              // The SATHEE MITRA writes the diary; the admin only corrects it, rarely.
              <button type="button" onClick={startEdit} className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-700 hover:underline" title="Correct this session yourself">
                <Pencil size={11} /> Edit
              </button>
            ) : mayEdit ? (
              <button
                type="button"
                onClick={startEdit}
                className={`inline-flex items-center gap-1 font-semibold ${noTopic || state === "sentBack" ? "rounded-lg bg-amber-500 px-2.5 py-1 text-white" : "text-blue-700 hover:underline"}`}
              >
                <Pencil size={12} /> {noTopic ? "Add what was taught" : state === "sentBack" ? "Correct it" : "Edit"}
              </button>
            ) : canEdit && state === "approved" ? (
              <span className="inline-flex items-center gap-1 text-slate-500"><Lock size={12} /> Approved, locked</span>
            ) : null}
          </div>
          {isAdmin && state !== "approved" ? (
            sendingBack ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value.slice(0, 300))}
                  autoFocus
                  placeholder="What should be corrected? e.g. write the chapter"
                  className="min-w-[14rem] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400"
                />
                <button type="button" onClick={() => sendBack()} disabled={saving || note.trim().length < 3} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                  Send back
                </button>
                <button type="button" onClick={() => setSendingBack(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700">
                  Cancel
                </button>
              </div>
            ) : noTopic ? (
              state === "waiting" ? (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => sendBack("Please write what was taught in this session (topic, and chapter if possible).")}
                    disabled={saving}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    <Undo2 size={14} /> Send back to SATHEE MITRA to write the topic
                  </button>
                </div>
              ) : null
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={approve}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <Check size={14} /> Approve
                </button>
                <button type="button" onClick={() => setSendingBack(true)} className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50">
                  <Undo2 size={14} /> Send back
                </button>
              </div>
            )
          ) : null}
          {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
        </div>
      )}
    </li>
  );
}

export default function VishistRegisterTab({ portalName }) {
  const role = getSession()?.role;
  const isAdmin = isAdminRole(role);
  const canEdit = isAdmin || isSatheeMitraRole(role);
  const [month, setMonth] = useState(() => isoOf(new Date()).slice(0, 7));
  const [scope, setScope] = useState("centre");
  const [view, setView] = useState("register");
  const [teacher, setTeacher] = useState("");
  const [subject, setSubject] = useState("");
  const [search, setSearch] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [reviewFilter, setReviewFilter] = useState("");
  const [bulk, setBulk] = useState({ busy: false, message: "" });

  const range = useMemo(() => monthRange(month), [month]);
  const showAll = isAdmin && scope === "all";
  const centreParam = showAll ? "all" : getCentreValueFromPortal(portalName) || portalName;
  const requestKey = `${range.from}|${range.to}|${centreParam}`;
  const [result, setResult] = useState({ key: "", vishists: [], sessions: [], error: "" });
  useEffect(() => {
    let live = true;
    fetchVishistRegister({ ...range, centre: centreParam })
      .then((data) => live && setResult({ key: requestKey, ...data, error: "" }))
      .catch((e) => live && setResult({ key: requestKey, vishists: [], sessions: [], error: e.response?.data?.message || "Could not load the register" }));
    return () => {
      live = false;
    };
  }, [range, centreParam, requestKey]);
  const loading = result.key !== requestKey;
  const today = isoOf(new Date());

  const register = useMemo(
    () => (loading || showAll ? null : buildVishistRegister({ vishists: result.vishists, sessions: result.sessions, ...range, today })),
    [loading, showAll, result, range, today]
  );

  const comparison = useMemo(() => {
    if (loading || !showAll) return [];
    const byCentre = new Map();
    const add = (centre) => {
      const key = getCanonicalCentreKey(centre) || "UNKNOWN";
      if (!byCentre.has(key)) byCentre.set(key, { name: centre || "Unknown", vishists: [], sessions: [] });
      return byCentre.get(key);
    };
    result.vishists.forEach((v) => add(v.centre).vishists.push(v));
    result.sessions.forEach((s) => add(s.centre).sessions.push(s));
    return [...byCentre.values()]
      .map((c) => ({ name: c.name, teachers: c.vishists.length, ...buildVishistRegister({ ...c, ...range, today }).totals }))
      .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  }, [loading, showAll, result, range, today]);

  const entries = useMemo(() => (loading || showAll ? [] : diaryEntries(result.sessions)), [loading, showAll, result.sessions]);
  const teachers = useMemo(() => [...new Set(entries.map((e) => e.teacherName || e.vishistName))].sort(), [entries]);
  const subjects = useMemo(() => [...new Set(entries.map((e) => e.subject).filter(Boolean))].sort(), [entries]);
  const visibleEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter(
      (e) =>
        (!teacher || (e.teacherName || e.vishistName) === teacher) &&
        (!subject || e.subject === subject) &&
        (!lowOnly || (Number(e.rating) >= 1 && Number(e.rating) <= 2)) &&
        (!reviewFilter || reviewState(e) === reviewFilter) &&
        (!q || `${e.topicTaught || ""} ${e.chapter || ""} ${e.homework || ""}`.toLowerCase().includes(q))
    );
  }, [entries, teacher, subject, search, lowOnly, reviewFilter]);
  const reviewCounts = useMemo(() => {
    const counts = { waiting: 0, sentBack: 0, approved: 0 };
    entries.forEach((e) => (counts[reviewState(e)] += 1));
    return counts;
  }, [entries]);
  // Ready to approve in one go: waiting, with what was taught written.
  const readyToApprove = useMemo(
    () => visibleEntries.filter((e) => reviewState(e) === "waiting" && String(e.topicTaught || "").trim()),
    [visibleEntries]
  );
  const approveAll = async () => {
    setBulk({ busy: true, message: "" });
    let done = 0;
    for (const e of readyToApprove) {
      try {
        replaceSession(await approveVishistAttendance(e.id));
        done += 1;
      } catch {
        // left as waiting; shown with its own Approve button
      }
    }
    setBulk({ busy: false, message: `Approved ${done} of ${readyToApprove.length} sessions.` });
  };

  const replaceSession = (updated) =>
    setResult((prev) => ({ ...prev, sessions: prev.sessions.map((s) => (s.id === updated.id ? { ...s, ...updated, studentsPresent: s.studentsPresent } : s)) }));

  const downloadRegister = () =>
    downloadTableXlsx({
      filename: `vishist-register-${month}`,
      sheetName: "Register",
      headers: ["Teacher", "Subject", "Visit days", "Attendance %", "Visit days due", "Came", "Didn't come", "Not recorded", "Sessions", "Topics missing", "Understood (avg of 5)", "Low ratings", ...register.dates.map(short)],
      rows: register.rows.map((r) => [
        r.name,
        r.subject || "",
        r.visitDays.map(cap).join(", "),
        r.pct ?? "",
        r.due,
        r.cameDays,
        r.absentDays,
        r.missingDays,
        r.sessions,
        r.topicsMissing,
        r.avgRating ?? "",
        r.lowRatings,
        ...register.dates.map((d) => ({ came: "Came (approved)", pending: "Came (waiting)", absent: "Didn't come", missing: "Not recorded" })[r.cells[d]] || ""),
      ]),
    });
  const downloadDiary = () =>
    downloadTableXlsx({
      filename: `teaching-diary-${month}`,
      sheetName: "Diary",
      headers: ["Date", "Time", "Teacher", "Subject", "Chapter", "Topic taught", "Homework / test", "Students present", "Understood (1-5)", "Feedback", "Same topic as", "Status", "Recorded by"],
      rows: visibleEntries.map((e) => [
        e.date,
        e.timeSlot || "",
        e.teacherName || e.vishistName || "",
        e.subject || "",
        e.chapter || "",
        e.topicTaught || "",
        e.homework || "",
        e.studentsPresent ?? "",
        e.rating ? `${e.rating} – ${RATING_LABELS[e.rating]}` : "",
        e.feedback || "",
        e.repeatOf || "",
        { approved: "Approved", sentBack: `Sent back: ${e.reviewNote}`, waiting: "Waiting for admin" }[reviewState(e)],
        e.markedByName || "",
      ]),
    });

  const btn = (active) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition ${active ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`;

  return (
    <section className="space-y-5 text-slate-800">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Month
          <input
            type="month"
            value={month}
            max={today.slice(0, 7)}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900"
          />
        </label>
        {!showAll ? (
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
            <button type="button" className={btn(view === "register")} onClick={() => setView("register")}>Attendance register</button>
            <button type="button" className={btn(view === "diary")} onClick={() => setView("diary")}>Teaching diary</button>
          </div>
        ) : null}
        {isAdmin ? (
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
            <button type="button" className={btn(scope === "centre")} onClick={() => setScope("centre")}>This centre</button>
            <button type="button" className={btn(scope === "all")} onClick={() => setScope("all")}>Compare all centres</button>
          </div>
        ) : null}
      </div>

      {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}
      {!loading && result.error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{result.error}</p> : null}

      {!loading && !result.error && !showAll && (isAdmin ? reviewCounts.waiting : reviewCounts.sentBack) ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-sm ${
            isAdmin ? "border-amber-200 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span>
            {isAdmin
              ? `${reviewCounts.waiting} session${reviewCounts.waiting === 1 ? "" : "s"} waiting for your approval this month.`
              : `${reviewCounts.sentBack} session${reviewCounts.sentBack === 1 ? " was" : "s were"} sent back by the admin to correct.`}
          </span>
          <button
            type="button"
            onClick={() => {
              setView("diary");
              setReviewFilter(isAdmin ? "waiting" : "sentBack");
            }}
            className="rounded-lg bg-white px-3 py-1 text-sm font-semibold ring-1 ring-current"
          >
            {isAdmin ? "Review now" : "Correct now"}
          </button>
        </div>
      ) : null}

      {!loading && !result.error && showAll ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[760px] text-sm text-slate-800">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                {["Centre", "SATHEE VISHIST", "Attendance %", "Sessions held", "Didn't come", "Not recorded", "Topics missing", "Understood (avg)"].map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparison.map((c) => (
                <tr key={c.name} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-medium text-slate-900">{c.name}</td>
                  <td className="px-3 py-2 text-slate-800">{c.teachers}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{c.pct == null ? "—" : `${c.pct}%`}</td>
                  <td className="px-3 py-2 text-slate-800">{c.held}</td>
                  <td className={`px-3 py-2 ${c.absent ? "font-semibold text-red-700" : "text-slate-800"}`}>{c.absent}</td>
                  <td className={`px-3 py-2 ${c.missing ? "font-semibold text-amber-800" : "text-slate-800"}`}>{c.missing}</td>
                  <td className={`px-3 py-2 ${c.topicsMissing ? "font-semibold text-amber-800" : "text-slate-800"}`}>{c.topicsMissing}</td>
                  <td className={`px-3 py-2 ${c.avgRating != null && c.avgRating < 3 ? "font-semibold text-red-700" : "text-slate-800"}`}>
                    {ratingText(c.avgRating)}
                    {c.rated ? <span className="ml-1 text-xs font-normal text-slate-500">({c.rated} rated)</span> : null}
                  </td>
                </tr>
              ))}
              {!comparison.length ? (
                <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-500">No SATHEE VISHIST visits this month.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}

      {!loading && !result.error && register && view === "register" ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Tile label="Attendance" value={register.totals.pct == null ? "—" : `${register.totals.pct}%`} sub="came ÷ visit days due" tone="slate" />
            <Tile label="Sessions held" value={register.totals.held} tone="emerald" />
            <Tile label="Didn't come" value={register.totals.absent} tone="red" />
            <Tile label="Not recorded" value={register.totals.missing} sub="visit day, nobody answered" tone="amber" />
            <Tile label="Topics missing" value={register.totals.topicsMissing} sub="session with no topic written" tone="amber" />
            <Tile
              label="Understood"
              value={ratingText(register.totals.avgRating)}
              sub={register.totals.rated ? `${register.totals.rated} sessions rated${register.totals.lowRatings ? ` · ${register.totals.lowRatings} low` : ""}` : "no sessions rated yet"}
              tone={register.totals.avgRating != null && register.totals.avgRating < 3 ? "red" : "slate"}
            />
          </div>
          {!register.rows.length ? (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
              No SATHEE VISHIST at this centre and no teacher visits recorded this month.
            </p>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
                <span className="text-xs text-slate-500">{register.rows.length} teachers · lowest attendance first</span>
                <button type="button" onClick={downloadRegister} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white">
                  <Download size={15} /> Download register
                </button>
              </div>
              <div className="max-h-[70vh] overflow-auto">
                <table className="border-separate border-spacing-0 text-sm text-slate-800">
                  <thead>
                    <tr className="text-left text-xs text-slate-600">
                      <th className="sticky left-0 top-0 z-20 min-w-[12rem] border-b border-slate-200 bg-slate-50 px-3 py-2 font-semibold">Teacher</th>
                      <th className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 px-2 py-2 font-semibold">%</th>
                      <th className="sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-2 py-2 font-semibold">Sessions</th>
                      <th className="sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-2 py-2 font-semibold" title="Did the students understand? Average of the rated sessions">Understood</th>
                      {register.dates.map((d) => (
                        <th key={d} className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 px-0.5 py-1 text-center font-medium">
                          <div className="text-[10px] text-slate-400">{weekday(d).slice(0, 2)}</div>
                          <div>{Number(d.slice(8))}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {register.rows.map((r) => (
                      <tr key={r.key} className="hover:bg-blue-50/40">
                        <td className="sticky left-0 z-10 border-b border-slate-100 bg-white px-3 py-1.5">
                          <p className="font-medium text-slate-900">{r.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {[r.subject, r.visitDays.length ? r.visitDays.map((d) => cap(d).slice(0, 3)).join(", ") : r.isVishist ? "No visit days set" : "From timetable", r.visitTime]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          {r.missedInARow >= 2 ? <p className="text-[11px] font-semibold text-red-700">Missed last {r.missedInARow} visits</p> : null}
                        </td>
                        <td className="border-b border-slate-100 px-2 py-1.5 text-center">
                          <p className="font-semibold text-slate-900">{r.pct == null ? "—" : `${r.pct}%`}</p>
                          {r.due ? <p className="text-[10px] text-slate-500">{r.cameOnDue}/{r.due}</p> : null}
                        </td>
                        <td className="border-b border-slate-100 px-2 py-1.5 text-center text-xs">
                          {r.sessions}
                          {r.topicsMissing ? <p className="text-[10px] font-semibold text-amber-800">{r.topicsMissing} no topic</p> : null}
                        </td>
                        <td className={`border-b border-slate-100 px-2 py-1.5 text-center text-xs font-semibold ${r.avgRating != null && r.avgRating < 3 ? "text-red-700" : "text-slate-800"}`}>
                          {ratingText(r.avgRating)}
                          {r.lowRatings ? <p className="text-[10px] font-semibold text-red-700">{r.lowRatings} low</p> : null}
                        </td>
                        {register.dates.map((d) => (
                          <td key={d} className="border-b border-slate-100 px-0.5 py-1.5 text-center"><Cell value={r.cells[d]} /></td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="flex flex-wrap gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1"><Cell value="came" /> Came, approved</span>
            <span className="flex items-center gap-1"><Cell value="pending" /> Came, waiting for approval</span>
            <span className="flex items-center gap-1"><Cell value="absent" /> Didn&apos;t come</span>
            <span className="flex items-center gap-1"><Cell value="missing" /> Visit day, not recorded</span>
            <span>Blank: not a visit day</span>
          </p>
        </>
      ) : null}

      {!loading && !result.error && register && view === "diary" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {REVIEW_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setReviewFilter(f.key)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
                  reviewFilter === f.key ? "bg-blue-600 text-white ring-blue-600" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
                }`}
              >
                {f.label}
                {f.key ? ` (${reviewCounts[f.key]})` : ""}
              </button>
            ))}
            {isAdmin && readyToApprove.length ? (
              <button
                type="button"
                onClick={approveAll}
                disabled={bulk.busy}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                <CheckCheck size={15} /> {bulk.busy ? "Approving…" : `Approve all waiting (${readyToApprove.length})`}
              </button>
            ) : null}
          </div>
          {bulk.message ? <p className="text-sm text-emerald-700">{bulk.message}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <select value={teacher} onChange={(e) => setTeacher(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900">
              <option value="">All teachers</option>
              {teachers.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select value={subject} onChange={(e) => setSubject(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900">
              <option value="">All subjects</option>
              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <label className="relative">
              <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search topic" className="w-44 rounded-lg border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-sm text-slate-900 placeholder:text-slate-400" />
            </label>
            <label className="flex items-center gap-1.5 text-sm text-slate-700">
              <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
              Only low ratings (1–2)
            </label>
            <span className="text-xs text-slate-500">{visibleEntries.length} sessions</span>
            <button type="button" onClick={downloadDiary} disabled={!visibleEntries.length} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
              <Download size={15} /> Download diary
            </button>
          </div>
          {visibleEntries.length ? (
            <ul className="grid gap-3 lg:grid-cols-2">
              {visibleEntries.map((e) => (
                <DiaryEntry key={e.id} entry={e} canEdit={canEdit} isAdmin={isAdmin} onSaved={replaceSession} />
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
              No sessions recorded this month.
            </p>
          )}
        </>
      ) : null}
    </section>
  );
}
