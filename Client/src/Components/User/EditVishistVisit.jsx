import { useState } from "react";
import { X } from "lucide-react";
import { useEscapeToClose } from "../../hooks/useEscapeToClose";
import { joinVisitTime, splitVisitTime } from "../../utils/visitTime";
import VishistVisitFields from "./VishistVisitFields";

/** Admin: change a SATHEE Vishist's subject, visit days and visit time. */
export default function EditVishistVisit({ user, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    subject: user.subject || "",
    availableDays: Array.isArray(user.availableDays) ? user.availableDays : [],
    ...splitVisitTime(user.visitTime),
  }));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEscapeToClose(onClose, !saving);

  const submit = async (e) => {
    e.preventDefault();
    const visitTime = joinVisitTime(form.from, form.to);
    if (visitTime.error) {
      setError(visitTime.error);
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onSave({ subject: form.subject.trim(), availableDays: form.availableDays, visitTime: visitTime.value });
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Couldn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="edit-vishist-title" className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b bg-slate-50 px-6 py-4">
          <h2 id="edit-vishist-title" className="text-lg font-semibold text-slate-900">
            {user.name}&apos;s visits
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-600">
            <X size={20} />
          </button>
        </div>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col text-black">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
            <VishistVisitFields value={form} onChange={setForm} />
            {error ? <p className="rounded-xl bg-red-50 px-4 py-2 text-xs text-red-600">{error}</p> : null}
          </div>
          <div className="flex shrink-0 gap-3 border-t px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 rounded-xl py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-400/30 hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
