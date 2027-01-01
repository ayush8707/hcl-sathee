import { useState } from "react";
import { CheckCheck, Home, Phone } from "lucide-react";
import { removeStudentLeave, reviewStudentLeave } from "../../services/studentLeaves";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { LEAVE_REASONS } from "../../utils/studentLeaves";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const span = (l) => (l.from === l.to ? short(l.from) : `${short(l.from)} – ${short(l.to)}`);

/**
 * Students gone to their hometown: waiting for the admin's approval (approve
 * / reject / approve all), away now, and not back by their return date.
 */
export default function LeavesPanel({ leaves, studentsById, statusOf, isAdmin, canLog, onChanged }) {
  const [busy, setBusy] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const name = (l) => studentsById.get(l.studentId)?.name || "Student";
  const pending = leaves.filter((l) => l.status === "pending");
  const away = [...studentsById.keys()].map((id) => statusOf(id)).filter((s) => s?.kind === "away");
  const overdue = [...studentsById.keys()].map((id) => ({ id, s: statusOf(id) })).filter((x) => x.s?.kind === "overdue");
  if (!pending.length && !away.length && !overdue.length) return null;

  const act = async (fn, key) => {
    setBusy(key);
    setError("");
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not update."));
    } finally {
      setBusy(null);
    }
  };
  const approveAll = () =>
    act(async () => {
      for (const l of pending) await reviewStudentLeave(l.id, "approved");
    }, "all");

  return (
    <div className="rounded-2xl border border-violet-200 bg-white p-4 text-slate-800 shadow-sm">
      <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <Home size={17} className="text-violet-600" /> Gone to hometown
      </h3>
      <p className="text-xs text-slate-500">
        Away now: <b>{away.length}</b> · Waiting for approval: <b>{pending.length}</b> · Not back by their date: <b className={overdue.length ? "text-red-700" : ""}>{overdue.length}</b>.
        These days still count as absent.
      </p>
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}

      {pending.length ? (
        <div className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-amber-800">Waiting for {isAdmin ? "your" : "the admin's"} approval</p>
            {isAdmin && pending.length > 1 ? (
              <button type="button" onClick={approveAll} disabled={Boolean(busy)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60">
                <CheckCheck size={14} /> Approve all ({pending.length})
              </button>
            ) : null}
          </div>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-amber-200">
            {pending.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  <b>{name(l)}</b> · {span(l)} · {LEAVE_REASONS[l.reason] || l.reason}
                  {l.note ? <span className="text-slate-500"> · “{l.note}”</span> : null}
                  {l.createdByName ? <span className="text-xs text-slate-500"> · by {l.createdByName}</span> : null}
                </span>
                {isAdmin ? (
                  rejecting === l.id ? (
                    <span className="flex flex-wrap items-center gap-1.5">
                      <input value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="Why rejected?" className="w-44 rounded-lg border border-slate-300 px-2 py-1 text-sm text-slate-900" />
                      <button type="button" disabled={note.trim().length < 3 || Boolean(busy)} onClick={() => act(() => reviewStudentLeave(l.id, "rejected", note), l.id).then(() => { setRejecting(null); setNote(""); })} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50">Reject</button>
                      <button type="button" onClick={() => setRejecting(null)} className="text-xs text-slate-600">Cancel</button>
                    </span>
                  ) : (
                    <span className="flex gap-1.5">
                      <button type="button" disabled={Boolean(busy)} onClick={() => act(() => reviewStudentLeave(l.id, "approved"), l.id)} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50">Approve</button>
                      <button type="button" disabled={Boolean(busy)} onClick={() => setRejecting(l.id)} className="rounded-lg border border-red-300 px-2.5 py-1 text-xs font-semibold text-red-700">Reject</button>
                    </span>
                  )
                ) : canLog ? (
                  <button type="button" disabled={Boolean(busy)} onClick={() => act(() => removeStudentLeave(l.id), l.id)} className="text-xs font-semibold text-slate-600 hover:underline">Remove</button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {overdue.length ? (
        <div className="mt-3">
          <p className="text-sm font-semibold text-red-700">Not back by their return date: call them</p>
          <ul className="mt-1 grid gap-1.5 sm:grid-cols-2">
            {overdue.map(({ id, s }) => {
              const st = studentsById.get(id);
              const phone = st?.phone || st?.parents?.fatherPhone;
              return (
                <li key={id} className="rounded-lg bg-red-50 px-3 py-1.5 text-sm">
                  <b>{st?.name}</b> · was due back {short(s.leave.to)}
                  {phone ? (
                    <a href={`tel:${phone}`} className="ml-2 inline-flex items-center gap-1 text-xs text-blue-700"><Phone size={11} /> {phone}</a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
