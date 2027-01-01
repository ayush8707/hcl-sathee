import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { fetchAttendanceEdits } from "../../services/studentPerformance";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso) => `${Number(String(iso).slice(8, 10))} ${MONTHS[Number(String(iso).slice(5, 7)) - 1]}`;
const when = (ts) =>
  ts ? new Date(ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "";

/**
 * Saved classes the SATHEE MITRA (or admin) corrected afterwards: who, when,
 * and which students changed from what to what.
 */
export default function AttendanceEditsList({ from, to, centre, showCentre = false }) {
  const [state, setState] = useState({ key: "", edits: [], error: "" });
  const key = `${from}|${to}|${centre}`;
  useEffect(() => {
    let live = true;
    fetchAttendanceEdits({ from, to, centre })
      .then((edits) => live && setState({ key, edits, error: "" }))
      .catch(() => live && setState({ key, edits: [], error: "Attendance changes could not be loaded." }));
    return () => {
      live = false;
    };
  }, [from, to, centre, key]);
  const [open, setOpen] = useState(null);
  if (state.key !== key) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-800 shadow-sm">
      <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <History size={17} className="text-slate-500" /> Attendance corrected after saving ({state.edits.length})
      </h3>
      <p className="text-xs text-slate-500">
        A SATHEE MITRA can correct a saved class for 2 days. Every correction is listed here.
      </p>
      {state.error ? <p className="mt-2 text-sm text-red-700">{state.error}</p> : null}
      {!state.edits.length && !state.error ? <p className="mt-3 text-sm text-slate-500">No corrections in this period.</p> : null}
      <ul className="mt-3 divide-y divide-slate-100">
        {state.edits.map((e) => (
          <li key={e.id} className="py-2.5 text-sm">
            <button type="button" onClick={() => setOpen(open === e.id ? null : e.id)} className="flex w-full flex-wrap items-center justify-between gap-2 text-left">
              <span>
                <b>{short(e.date)}</b> · {e.subject}
                {e.time ? ` · ${e.time}` : ""}
                {showCentre && e.centre ? <span className="text-slate-500"> · {e.centre}</span> : null}
              </span>
              <span className="flex flex-wrap items-center gap-2 text-xs">
                {e.toAbsent ? <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-700">{e.toAbsent} → Absent</span> : null}
                {e.toPresent ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">{e.toPresent} → Present</span> : null}
                <span className="text-slate-500">
                  by {e.editedByName || "—"}, {when(e.createdAt)}
                </span>
                <span className="font-semibold text-blue-700">{open === e.id ? "Hide" : "Details"}</span>
              </span>
            </button>
            {open === e.id ? (
              <ul className="mt-2 grid gap-1 rounded-lg bg-slate-50 p-2 text-xs sm:grid-cols-2">
                {e.changes.map((c) => (
                  <li key={`${c.studentId}-${c.subject}`}>
                    {c.name}: <span className="capitalize">{c.from}</span> → <b className="capitalize">{c.to}</b>
                    {c.subject && c.subject !== e.subject ? <span className="text-slate-500"> ({c.subject})</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
