import { useState } from "react";
import { X } from "lucide-react";
import { addStudentLeave } from "../../services/studentLeaves";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { LEAVE_REASONS } from "../../utils/studentLeaves";
import { isoOf } from "../../utils/studentRegister";

/** Mark one or more students as gone to their hometown (or away), from / until. */
export default function LeaveForm({ students, isAdmin, onClose, onSaved }) {
  const [from, setFrom] = useState(() => isoOf(new Date()));
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("hometown");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900";

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      onSaved(await addStudentLeave({ studentIds: students.map((s) => s.id), from, to, reason, note }));
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-label="Gone to hometown">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-800 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Gone to hometown</h3>
            <p className="text-xs text-slate-500">
              {students.length === 1 ? students[0].name : `${students.length} students: ${students.slice(0, 4).map((s) => s.name).join(", ")}${students.length > 4 ? "…" : ""}`}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-600">
            Gone from
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Coming back on
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={input} />
          </label>
          <label className="col-span-2 text-xs font-semibold text-slate-600">
            Reason
            <select value={reason} onChange={(e) => setReason(e.target.value)} className={input}>
              {Object.entries(LEAVE_REASONS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          <label className="col-span-2 text-xs font-semibold text-slate-600">
            Note {reason === "other" ? "" : "(optional)"}
            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="e.g. family wedding in Jaisalmer" className={`${input} placeholder:text-slate-400`} />
          </label>
        </div>
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          These days still count as <b>absent</b>; the register shows <b>H</b> (gone home) so the reason is clear.
          {isAdmin ? "" : " It counts once the admin approves."}
        </p>
        {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={save} disabled={saving || !from || !to} className="flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
            {saving ? "Saving…" : isAdmin ? "Save" : "Send to admin"}
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
