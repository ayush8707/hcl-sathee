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

const clock = (value) =>
  value ? new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }) : "—";
const longDay = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

/** What happened on one tapped day: state, times, selfies, late check-out. */
function DayDetails({ day, onClose }) {
  if (!day) return null;
  const r = day.record;
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-slate-900">{longDay(day.day)}</p>
          <p className="text-slate-600">{DAY_STATE_LABELS[day.state] || (day.state === "future" ? "Not yet" : "—")}</p>
        </div>
        <button type="button" onClick={onClose} className="text-xs font-medium text-slate-500 hover:text-slate-800">
          Close
        </button>
      </div>
      {r?.arrivalTime ? (
        <div className="mt-3 grid grid-cols-2 gap-3">
          {[
            ["Check-in", r.arrivalTime, r.arrivalPhotoUrl],
            ["Check-out", r.departureTime, r.departurePhotoUrl],
          ].map(([label, time, photo]) => (
            <div key={label} className="flex items-center gap-2">
              {photo ? (
                <a href={photo} target="_blank" rel="noreferrer">
                  <img src={photo} alt={`${label} selfie`} className="h-12 w-12 rounded-lg object-cover ring-1 ring-slate-200" />
                </a>
              ) : (
                <span className="h-12 w-12 rounded-lg bg-white ring-1 ring-slate-200" />
              )}
              <div>
                <p className="text-xs text-slate-500">{label}</p>
                <p className="font-semibold text-slate-800">{clock(time)}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <ul className="mt-2 space-y-0.5 text-xs text-slate-600">
        {day.hours ? <li>{formatHours(day.hours)} at the Kendra</li> : null}
        {r?.departureLate ? <li className="font-medium text-orange-700">Check-out uploaded late (next day)</li> : null}
        {r?.arrivalTime && r?.departureTime ? (
          <li>{r.approved ? "Approved by admin" : day.state === "pending" ? "Waiting for admin approval" : "Not approved in time"}</li>
        ) : null}
        {r?.arrivalTime && !r?.departureTime && day.state === "noCheckout" ? <li>No check-out, so this day counts as absent</li> : null}
      </ul>
    </div>
  );
}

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
/**
 * Also used by the admin for any SATHEE MITRA: pass `title` / `subtitle`, and
 * `leaves` (their approved leave) since "my leave requests" is the SATHEE
 * MITRA's own list. Tap a day to see its check-in, check-out and selfies.
 */
export default function MyMonthCalendar({
  userId,
  availableDays,
  refreshKey,
  title = "My month",
  subtitle = "Your attendance, leave and hours worked. Tap a day for details.",
  leaves: givenLeaves = null,
}) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() };
  });
  const [records, setRecords] = useState(null);
  const [ownLeaves, setLeaves] = useState([]);
  const leaves = givenLeaves || ownLeaves;
  const usesGivenLeaves = givenLeaves != null;
  const [error, setError] = useState("");
  const [picked, setPicked] = useState(null); // "YYYY-MM-DD" of the tapped day

  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const from = isoDay(cursor.y, cursor.m, 1);
  const to = isoDay(cursor.y, cursor.m, daysInMonth);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    Promise.all([fetchMitraAttendanceRange(from, to), usesGivenLeaves ? [] : fetchMyLeaveRequests().catch(() => [])])
      .then(([rows, myLeaves]) => {
        if (!active) return;
        setRecords(rows.filter((r) => String(r.userId) === String(userId)));
        setLeaves(myLeaves.filter((l) => String(l.status || "").toLowerCase() === "approved"));
        setError("");
      })
      .catch(() => active && setError("This month could not be loaded."));
    return () => {
      active = false;
    };
  }, [userId, from, to, refreshKey, usesGivenLeaves]);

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
      days.push({ d, day, state, hours, record, late: Boolean(record?.departureLate), isToday: day === today });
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
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => { setPicked(null); shift(-1); }} aria-label="Previous month" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-[120px] text-center text-sm font-semibold text-slate-800">{monthLabel}</span>
          <button
            type="button"
            onClick={() => {
              setPicked(null);
              shift(1);
            }}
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
          <button
            type="button"
            key={day}
            onClick={() => setPicked((prev) => (prev === day ? null : day))}
            aria-pressed={picked === day}
            title={[DAY_STATE_LABELS[state], late ? "check-out uploaded late" : "", hours ? `${formatHours(hours)} worked` : ""].filter(Boolean).join(" · ")}
            className={`relative flex h-12 flex-col items-center justify-center rounded-lg text-sm font-semibold ring-1 ring-inset sm:h-14 ${STYLES[state]} ${
              isToday ? "outline outline-2 outline-blue-500" : ""
            } ${picked === day ? "ring-2 ring-slate-800" : ""}`}
          >
            {d}
            {hours ? <span className="text-[9px] font-medium leading-none opacity-80">{formatHours(hours)}</span> : null}
            {late ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-orange-500" aria-hidden="true" /> : null}
          </button>
        ))}
      </div>

      {picked ? <DayDetails day={month.days.find((x) => x.day === picked)} onClose={() => setPicked(null)} /> : null}

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-100 ring-1 ring-emerald-200" /> Present (approved)</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-sky-50 ring-1 ring-sky-200" /> Waiting for approval</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-orange-50 ring-1 ring-orange-200" /> No check-out</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-100 ring-1 ring-amber-200" /> Leave</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-orange-500" /> Late check-out</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-50 ring-1 ring-red-200" /> Absent</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-slate-50 ring-1 ring-slate-200" /> Day off</span>
      </div>
    </section>
  );
}
