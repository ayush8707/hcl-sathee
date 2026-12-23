import { useState } from "react";
import { X } from "lucide-react";
import { addFollowUp } from "../../services/followUps";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { isoOf } from "../../utils/studentRegister";
import { OUTCOME_LABELS } from "../../utils/followUpOutcomes";


/** "Log call" for one absent student. outcome "left" also marks the student as left. */
export default function FollowUpForm({ student, onClose, onSaved }) {
  const [outcome, setOutcome] = useState("");
  const [note, setNote] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const needsNote = outcome === "left" || outcome === "other";
  const askReturn = outcome === "will_come" || outcome === "ill";

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const result = await addFollowUp({
        studentId: student.id,
        outcome,
        note,
        returnDate: askReturn ? returnDate : "",
      });
      onSaved?.(result);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save the call."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-label={`Log call for ${student.name}`}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-800 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Log call: {student.name}</h3>
            <p className="text-xs text-slate-500">What did the family say?</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <div className="mt-4 grid gap-2">
          {Object.entries(OUTCOME_LABELS).map(([key, label]) => (
            <label
              key={key}
              className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                outcome === key ? "border-blue-500 bg-blue-50 text-blue-900" : "border-slate-200 text-slate-800"
              } ${key === "left" ? "font-semibold" : ""}`}
            >
              <input type="radio" name="outcome" value={key} checked={outcome === key} onChange={() => setOutcome(key)} />
              {label}
            </label>
          ))}
        </div>
        {askReturn ? (
          <label className="mt-3 block text-sm text-slate-700">
            Coming back on (optional)
            <input
              type="date"
              min={isoOf(new Date())}
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900"
            />
          </label>
        ) : null}
        <label className="mt-3 block text-sm text-slate-700">
          {outcome === "left" ? "Why did they leave? (job, moved, studying elsewhere…)" : needsNote ? "Note" : "Note (optional)"}
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 300))}
            rows={2}
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900"
          />
        </label>
        {outcome === "left" ? (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            The student will be marked <b>Left</b>: removed from the class attendance sheet and from the centre&apos;s
            strength. You can make them active again any time.
          </p>
        ) : null}
        {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={!outcome || saving || (needsNote && note.trim().length < 3)}
            className="flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save call"}
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
