import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, X } from "lucide-react";
import MyMonthCalendar from "./MyMonthCalendar";
import { fetchLeaveRequests } from "../../services/leaveRequests";
import { useEscapeToClose } from "../../hooks/useEscapeToClose";

/**
 * "SATHEE MITRA month" on Attendance Record: pick a SATHEE MITRA of this
 * centre and see their month calendar straight away (no date filters).
 */
export default function MitraMonthPicker({ mitras = [], onClose }) {
  const [chosen, setChosen] = useState(mitras.length === 1 ? mitras[0] : null);
  const [leaves, setLeaves] = useState([]);
  useEscapeToClose(onClose);

  useEffect(() => {
    let active = true;
    fetchLeaveRequests()
      .then((rows) => active && setLeaves(rows.filter((l) => String(l.status || "").toLowerCase() === "approved")))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="SATHEE MITRA month"
    >
      <div className="w-full max-w-2xl">
        <div className="mb-2 flex items-center justify-between gap-2">
          {chosen && mitras.length > 1 ? (
            <button
              type="button"
              onClick={() => setChosen(null)}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow"
            >
              <ChevronLeft size={16} /> All SATHEE MITRAs
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow"
          >
            <X size={16} /> Close
          </button>
        </div>

        {chosen ? (
          <MyMonthCalendar
            userId={chosen.id}
            availableDays={chosen.availableDays}
            leaves={leaves.filter((l) => String(l.userId) === String(chosen.id))}
            title={`${chosen.name}: month`}
            subtitle="Check-in, check-out, approval and leave for each day. Tap a day for details."
          />
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">SATHEE MITRA month</h3>
            <p className="text-xs text-slate-500">Choose a SATHEE MITRA to see their month calendar.</p>
            {mitras.length ? (
              <ul className="mt-4 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                {mitras.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setChosen(m)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50"
                    >
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">{m.name}</span>
                        <span className="block text-xs text-slate-500">{m.email || m.phone || ""}</span>
                      </span>
                      <CalendarDays size={18} className="text-blue-600" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-500">No SATHEE MITRA at this centre yet.</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
