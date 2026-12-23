import { useState } from "react";
import { Clock, Pencil } from "lucide-react";
import { saveKendraTiming } from "../../services/kendraTimings";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { GRACE_MINUTES, timingFor, toMinutes, twelveHour } from "../../utils/kendraTimings";

/**
 * "Kendra timing: 10:00 AM – 5:30 PM" above the SATHEE MITRA attendance. The
 * admin can change it; check-in after opening is marked late, check-out
 * before closing needs a reason.
 */
export default function KendraTimingBar({ centre, timings, canEdit, onSaved }) {
  const timing = timingFor(centre, timings);
  const [editing, setEditing] = useState(false);
  const [openTime, setOpenTime] = useState("");
  const [closeTime, setCloseTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const startEdit = () => {
    setOpenTime(timing?.openTime || "10:00");
    setCloseTime(timing?.closeTime || "17:30");
    setError("");
    setEditing(true);
  };

  const save = async () => {
    if (toMinutes(closeTime) === null || toMinutes(openTime) === null || toMinutes(closeTime) <= toMinutes(openTime)) {
      setError("Closing time must be after opening time.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await saveKendraTiming({ centre, openTime, closeTime });
      onSaved?.(saved);
      setEditing(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save the timing."));
    } finally {
      setSaving(false);
    }
  };

  if (!centre) return null;

  return (
    <div className="mx-5 mt-4 mb-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
      {editing ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-600">
            Opens
            <input type="time" value={openTime} onChange={(e) => setOpenTime(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-900" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Closes
            <input type="time" value={closeTime} onChange={(e) => setCloseTime(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-900" />
          </label>
          <button type="button" onClick={save} disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {saving ? "Saving…" : "Save timing"}
          </button>
          <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
            Cancel
          </button>
          {error ? <p className="w-full text-sm text-red-700">{error}</p> : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm text-slate-700">
            <Clock size={16} className="text-slate-500" />
            {timing ? (
              <span>
                <b>Kendra timing:</b> {twelveHour(timing.openTime)} – {twelveHour(timing.closeTime)}
                <span className="ml-2 text-xs text-slate-500">
                  Check-in more than {GRACE_MINUTES} min after opening is marked late; checking out more than{" "}
                  {GRACE_MINUTES} min before closing needs a reason.
                </span>
              </span>
            ) : (
              <span>No Kendra timing set for this centre, so late arrival and early leaving are not checked.</span>
            )}
          </p>
          {canEdit ? (
            <button type="button" onClick={startEdit} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700">
              <Pencil size={13} /> {timing ? "Change timing" : "Set timing"}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
