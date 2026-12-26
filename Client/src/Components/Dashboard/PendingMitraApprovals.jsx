import { useEffect, useState } from "react";
import { ArrowRight, Check, CheckCheck, Clock, Hourglass, Loader2, UserCheck } from "lucide-react";
import { approveMitraAttendance } from "../../services/mitraAttendance";
import { approveVishistAttendance } from "../../services/vishistAttendance";
import { APPROVALS_CHANGED, usePendingApprovals } from "../../hooks/usePendingApprovals";
import { fetchKendraTimings } from "../../services/kendraTimings";
import { dayFlags, duration, timingFor } from "../../utils/kendraTimings";

const formatLeft = (ms) => {
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  if (days) return `${days} day${days === 1 ? "" : "s"} ${hours} h`;
  return hours ? `${hours} h ${minutes} min` : `${minutes} min`;
};
const time = (value) =>
  value ? new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }) : "—";
const day = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

function Photo({ url, alt }) {
  if (!url) return <span className="h-11 w-11 shrink-0 rounded-lg bg-slate-100" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="shrink-0">
      <img src={url} alt={alt} className="h-11 w-11 rounded-lg object-cover ring-1 ring-slate-200" />
    </a>
  );
}

/**
 * Admin reminder: everything at this centre that is waiting for the admin's
 * approval, approvable right here.
 *  - SATHEE MITRA days (checked in and out): within 7 days of check-out,
 *    after that they can't be approved, so the most urgent come first.
 *  - SATHEE MITRAs checked in but not out yet (shown, approved later).
 *  - SATHEE Vishist visits recorded as "came".
 */
export function PendingMitraApprovals({ portalName, onReview }) {
  const { ready, waiting, vishist, count, loaded } = usePendingApprovals(portalName);
  const [busy, setBusy] = useState(null); // key being approved, or "all"
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // Late arrival / early leaving, shown before the admin approves.
  const [timings, setTimings] = useState([]);
  useEffect(() => {
    let active = true;
    fetchKendraTimings()
      .then((rows) => active && setTimings(rows))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const changed = () => window.dispatchEvent(new Event(APPROVALS_CHANGED));

  const approveOne = async (item) => {
    if (item.kind === "mitra") await approveMitraAttendance(item.record.userId, item.record.date);
    else await approveVishistAttendance(item.record.id);
  };

  const items = [
    ...ready.map((record) => ({ kind: "mitra", key: `m-${record.userId}-${record.date}`, record })),
    ...vishist.map((record) => ({ kind: "vishist", key: `v-${record.id}`, record })),
  ];

  const approve = async (list, label) => {
    setError("");
    setDone("");
    setBusy(list.length > 1 ? "all" : list[0].key);
    let ok = 0;
    for (const item of list) {
      try {
        await approveOne(item);
        ok += 1;
      } catch (err) {
        setError(err?.response?.data?.message || "An approval didn't go through. Please try again.");
        break;
      }
    }
    setBusy(null);
    if (ok) setDone(label || `Approved ${ok}.`);
    changed();
  };

  if (!loaded || (!count && !waiting.length && !done)) return null;

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <Clock size={20} />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-amber-900">
              {count
                ? `${count} attendance${count === 1 ? "" : "s"} waiting for your approval`
                : "Nothing to approve right now"}
            </h3>
            {ready.length ? (
              <p className="text-sm text-amber-800">
                SATHEE MITRA days can be approved up to 7 days after check-out. The first one closes in{" "}
                <b>{formatLeft(ready[0].msLeft)}</b>.
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {items.length > 1 ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => approve(items, `Approved all ${items.length}.`)}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy === "all" ? <Loader2 size={16} className="animate-spin" /> : <CheckCheck size={16} />}
              Approve all {items.length}
            </button>
          ) : null}
          {onReview ? (
            <button
              type="button"
              onClick={onReview}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100"
            >
              Attendance Record <ArrowRight size={15} />
            </button>
          ) : null}
        </div>
      </div>

      {error ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">{error}</p> : null}
      {done ? <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">{done}</p> : null}

      {items.length || waiting.length ? (
        <ul className="mt-4 divide-y divide-amber-100 overflow-hidden rounded-xl bg-white ring-1 ring-amber-200">
          {items.map((item) => {
            const r = item.record;
            const isMitra = item.kind === "mitra";
            return (
              <li key={item.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
                {isMitra ? (
                  <div className="flex gap-1.5">
                    <Photo url={r.arrivalPhotoUrl} alt={`${r.name} check-in`} />
                    <Photo url={r.departurePhotoUrl} alt={`${r.name} check-out`} />
                  </div>
                ) : (
                  <Photo url={r.photoUrl} alt={`${r.vishistName} visit`} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {isMitra ? r.name || "SATHEE MITRA" : r.vishistName || r.teacherName || "SATHEE Vishist"}
                    <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      {isMitra ? "SATHEE MITRA" : "SATHEE VISHIST"}
                    </span>
                  </p>
                  <p className="text-xs text-slate-600">
                    {day(r.date)} ·{" "}
                    {isMitra
                      ? `In ${time(r.arrivalTime)} · Out ${time(r.departureTime)}${r.departureLate ? " (uploaded late, next day)" : ""} · ${formatLeft(r.msLeft)} left`
                      : [r.timeSlot, r.subject, r.markedByName ? `recorded by ${r.markedByName}` : ""]
                          .filter(Boolean)
                          .join(" · ")}
                  </p>
                  {isMitra
                    ? (() => {
                        const f = dayFlags(r, timingFor(r.centre || portalName, timings));
                        if (!f.lateBy && !f.earlyBy) return null;
                        return (
                          <p className="mt-0.5 text-xs font-semibold text-rose-700">
                            {[f.lateBy ? `Came late ${duration(f.lateBy)}` : "", f.earlyBy ? `Left early ${duration(f.earlyBy)}` : ""]
                              .filter(Boolean)
                              .join(" · ")}
                            {f.earlyBy ? (
                              <span className="font-normal text-slate-600">
                                {" "}
                                — {r.earlyLeaveReason ? `reason: “${r.earlyLeaveReason}”` : "no reason given"}
                              </span>
                            ) : null}
                          </p>
                        );
                      })()
                    : null}
                </div>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => approve([item], `Approved ${isMitra ? r.name || "SATHEE MITRA" : r.vishistName || "the visit"}.`)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {busy === item.key ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve
                </button>
              </li>
            );
          })}
          {waiting.map((r) => (
            <li key={`w-${r.userId}`} className="flex flex-wrap items-center gap-3 bg-slate-50/60 px-4 py-3">
              <Photo url={r.arrivalPhotoUrl} alt={`${r.name} check-in`} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-700">{r.name || "SATHEE MITRA"}</p>
                <p className="text-xs text-slate-500">Checked in at {time(r.arrivalTime)} · not checked out yet</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Hourglass size={14} /> Approve after check-out
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 inline-flex items-center gap-2 text-sm text-emerald-800">
          <UserCheck size={16} /> All caught up.
        </p>
      )}
    </section>
  );
}
