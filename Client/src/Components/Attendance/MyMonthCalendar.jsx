import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { fetchMitraAttendanceRange } from "../../services/mitraAttendance";
import { fetchMyLeaveRequests } from "../../services/leaveRequests";
import { DAY_STATE_LABELS, mitraDayState, summarizeMitra } from "../../utils/mitraAttendancePolicy";

const pad = (n) => String(n).padStart(2, "0");
const isoDay = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayIso = () => {
  const now = new Date();
  return isoDay(now.getFullYear(), now.getMonth(), now.getDate());
};

const hoursBetween = (from, to) => {
  if (!from || !to) return null;
  const hours = (new Date(to) - new Date(from)) / 3600000;
  return hours > 0 && hours < 24 ? hours : null;
};

const formatHours = (hours) => {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m ? `${h}h ${m}m` : `${h}h`;
};

const STYLES = {
  present: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  pending: "bg-sky-50 text-sky-800 ring-sky-200",
  inProgress: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  noCheckout: "bg-orange-50 text-orange-800 ring-orange-200",
  notApproved: "bg-red-50 text-red-700 ring-red-200",
  leave: "bg-amber-100 text-amber-800 ring-amber-200",
  absent: "bg-red-50 text-red-700 ring-red-200",
  off: "bg-slate-50 text-slate-400 ring-slate-100",
  future: "bg-white text-slate-400 ring-slate-100",
};

/**
 * A SATHEE MITRA's own month: present / leave / absent days, totals and hours.
 * `availableDays` (e.g. ["Monday", ...]) marks working days; without it,
 * Monday to Saturday count as working days.
 */
export default function MyMonthCalendar({ userId, availableDays, refreshKey }) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() };
  });
  const [records, setRecords] = useState(null);
  const [leaves, setLeaves] = useState([]);
  const [error, setError] = useState("");

  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const from = isoDay(cursor.y, cursor.m, 1);
  const to = isoDay(cursor.y, cursor.m, daysInMonth);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    Promise.all([fetchMitraAttendanceRange(from, to), fetchMyLeaveRequests().catch(() => [])])
      .then(([rows, myLeaves]) => {
        if (!active) return;
        setRecords(rows.filter((r) => String(r.userId) === String(userId)));
        setLeaves(myLeaves.filter((l) => String(l.status || "").toLowerCase() === "approved"));
        setError("");
      })
      .catch(() => active && setError("Your month could not be loaded."));
    return () => {
      active = false;
    };
  }, [userId, from, to, refreshKey]);

  // Present = checked in + out + approved (see utils/mitraAttendancePolicy).
  const month = useMemo(() => {
    const byDate = new Map((records || []).map((r) => [String(r.date).slice(0, 10), r]));
    const today = todayIso();
    const days = [];
    let hoursTotal = 0;

    for (let d = 1; d <= daysInMonth; d += 1) {
      const day = isoDay(cursor.y, cursor.m, d);
      const record = byDate.get(day);
      const hours = record ? hoursBetween(record.arrivalTime, record.departureTime) : null;
      const state = mitraDayState({ record, iso: day, today, availableDays, leaves });
      if (hours) hoursTotal += hours;
      days.push({ d, day, state, hours, late: Boolean(record?.departureLate), isToday: day === today });
    }
    const totals = { ...summarizeMitra({ records: records || [], from, to, availableDays, leaves }), hours: hoursTotal };
    return { days, totals, leadingBlanks: (new Date(cursor.y, cursor.m, 1).getDay() + 6) % 7 };
  }, [records, leaves, availableDays, cursor, daysInMonth, from, to]);

  const monthLabel = new Date(cursor.y, cursor.m, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const isCurrentMonth = from.slice(0, 7) === todayIso().slice(0, 7);
  const shift = (delta) =>
    setCursor(({ y, m }) => {
      const next = new Date(y, m + delta, 1);
      return { y: next.getFullYear(), m: next.getMonth() };
    });

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">My month</h3>
          <p className="text-xs text-slate-500">Your attendance, leave and hours worked.</p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-[120px] text-center text-sm font-semibold text-slate-800">{monthLabel}</span>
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

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          ["Attendance", month.totals.percent == null ? "—" : `${month.totals.percent}%`, "text-slate-900"],
          ["Present", month.totals.present, "text-emerald-700"],
          ["Waiting approval", month.totals.pending, "text-sky-700"],
          ["Absent", month.totals.absent, "text-red-700"],
          ["Leave", month.totals.leave, "text-amber-700"],
        ].map(([label, value, tone]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            <p className={`text-lg font-bold ${tone}`}>{records == null && !error ? "—" : value}</p>
          </div>
        ))}
      </div>

      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

      <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
          <div key={w} className="text-[11px] font-semibold uppercase text-slate-400">
            {w}
          </div>
        ))}
        {Array.from({ length: month.leadingBlanks }, (_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {month.days.map(({ d, day, state, hours, late, isToday }) => (
          <div
            key={day}
            title={[DAY_STATE_LABELS[state], late ? "check-out uploaded late" : "", hours ? `${formatHours(hours)} worked` : ""].filter(Boolean).join(" · ")}
            className={`flex h-12 flex-col items-center justify-center rounded-lg text-sm font-semibold ring-1 ring-inset sm:h-14 ${STYLES[state]} ${
              isToday ? "outline outline-2 outline-blue-500" : ""
            }`}
          >
            {d}
            {hours ? <span className="text-[9px] font-medium leading-none opacity-80">{formatHours(hours)}</span> : null}
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-100 ring-1 ring-emerald-200" /> Present (approved)</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-sky-50 ring-1 ring-sky-200" /> Waiting for approval</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-orange-50 ring-1 ring-orange-200" /> No check-out</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-100 ring-1 ring-amber-200" /> Leave</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-50 ring-1 ring-red-200" /> Absent</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-slate-50 ring-1 ring-slate-200" /> Day off</span>
      </div>
    </section>
  );
}
