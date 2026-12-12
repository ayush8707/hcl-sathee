import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { fetchStudentAttendanceHistory } from "../../services/studentPerformance";
import { downloadTableXlsx } from "../../utils/exportTable";
import { BATCH_PREFIX, isBatchSubject } from "../../utils/combinedBatches";

const pad = (n) => String(n).padStart(2, "0");
const isoDay = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const niceDay = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const subjectLabel = (subject) => (isBatchSubject(subject) ? String(subject).slice(BATCH_PREFIX.length) : subject);

/**
 * One student's class attendance, month by month: every class with present
 * or absent, grouped by day, with totals, a subject filter, "absent only"
 * and an Excel download.
 */
export default function StudentAttendanceHistory({ student }) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() };
  });
  const [records, setRecords] = useState(null);
  const [error, setError] = useState("");
  const [subject, setSubject] = useState("");
  const [absentOnly, setAbsentOnly] = useState(false);

  const from = isoDay(cursor.y, cursor.m, 1);
  const to = isoDay(cursor.y, cursor.m, new Date(cursor.y, cursor.m + 1, 0).getDate());
  const isCurrentMonth = from.slice(0, 7) === isoDay(new Date().getFullYear(), new Date().getMonth(), 1).slice(0, 7);
  const monthLabel = new Date(cursor.y, cursor.m, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  useEffect(() => {
    if (!student?.id) return undefined;
    let active = true;
    fetchStudentAttendanceHistory(student.id, { from, to })
      .then((rows) => {
        if (!active) return;
        setRecords(rows);
        setError("");
      })
      .catch(() => {
        if (!active) return;
        setRecords([]);
        setError("This student's attendance could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [student?.id, from, to]);

  const shift = (delta) => {
    setRecords(null);
    setCursor(({ y, m }) => {
      const next = new Date(y, m + delta, 1);
      return { y: next.getFullYear(), m: next.getMonth() };
    });
  };

  const subjects = useMemo(
    () => [...new Set((records || []).map((r) => subjectLabel(r.subject)))].sort(),
    [records]
  );
  const shown = useMemo(
    () =>
      (records || []).filter(
        (r) => (!subject || subjectLabel(r.subject) === subject) && (!absentOnly || r.status === "absent")
      ),
    [records, subject, absentOnly]
  );

  // Totals for the chosen subject (or all), not affected by "absent only".
  const totals = useMemo(() => {
    const rows = (records || []).filter((r) => !subject || subjectLabel(r.subject) === subject);
    const present = rows.filter((r) => r.status === "present").length;
    const absent = rows.filter((r) => r.status === "absent").length;
    const byDay = new Map();
    for (const r of rows) byDay.set(r.date, (byDay.get(r.date) || false) || r.status === "present");
    const daysPresent = [...byDay.values()].filter(Boolean).length;
    return {
      present,
      absent,
      percent: present + absent ? Math.round((present / (present + absent)) * 100) : null,
      daysPresent,
      days: byDay.size,
    };
  }, [records, subject]);

  const byDay = useMemo(() => {
    const map = new Map();
    for (const r of shown) {
      if (!map.has(r.date)) map.set(r.date, []);
      map.get(r.date).push(r);
    }
    return [...map.entries()];
  }, [shown]);

  const download = () =>
    downloadTableXlsx({
      filename: `${String(student.name || "student").replace(/\s+/g, "-")}-attendance-${from.slice(0, 7)}`,
      sheetName: "Attendance",
      headers: ["Date", "Time", "Subject", "Status", "Topic", "Note"],
      rows: shown.map((r) => [
        r.date,
        r.time || "",
        subjectLabel(r.subject),
        r.status === "present" ? "Present" : "Absent",
        r.topic || "",
        isBatchSubject(r.subject) ? "Batch class (not their subject)" : "",
      ]),
    });

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Attendance history</h3>
          <p className="text-xs text-slate-500">Every class, present or absent, day by day.</p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-[130px] text-center text-sm font-semibold">{monthLabel}</span>
          <button
            type="button"
            onClick={() => shift(1)}
            disabled={isCurrentMonth}
            aria-label="Next month"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Attendance", totals.percent == null ? "—" : `${totals.percent}%`, "text-slate-900"],
          ["Classes present", totals.present, "text-emerald-700"],
          ["Classes absent", totals.absent, "text-red-700"],
          ["Days present", `${totals.daysPresent} of ${totals.days}`, "text-slate-800"],
        ].map(([label, value, tone]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            <p className={`text-lg font-bold ${tone}`}>{records == null ? "—" : value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          aria-label="Subject"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <input type="checkbox" checked={absentOnly} onChange={(e) => setAbsentOnly(e.target.checked)} />
          Absent only
        </label>
        <button
          type="button"
          onClick={download}
          disabled={!shown.length}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <Download size={15} /> Excel
        </button>
      </div>

      {error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {records == null ? (
        <p className="py-8 text-center text-sm text-slate-400">Loading…</p>
      ) : !byDay.length ? (
        <p className="py-8 text-center text-sm text-slate-500">
          {records.length ? "Nothing matches these filters." : "No class attendance marked for this student in this month."}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl ring-1 ring-slate-200">
          {byDay.map(([date, rows]) => (
            <li key={date} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start">
              <p className="w-28 shrink-0 text-sm font-semibold text-slate-800">{niceDay(date)}</p>
              <div className="flex flex-1 flex-wrap gap-2">
                {rows.map((r) => {
                  const present = r.status === "present";
                  return (
                    <span
                      key={r.id}
                      title={r.topic ? `Topic: ${r.topic}` : ""}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${
                        present ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-red-50 text-red-800 ring-red-200"
                      }`}
                    >
                      {present ? <Check size={13} /> : <X size={13} />}
                      {r.time ? <span className="text-slate-500">{r.time}</span> : null}
                      {subjectLabel(r.subject)}
                      {isBatchSubject(r.subject) ? <span className="text-slate-500">(batch class)</span> : null}
                      <span className="font-semibold">{present ? "Present" : "Absent"}</span>
                    </span>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
