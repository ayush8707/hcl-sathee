import { useState } from "react";
import { CalendarOff, Plus, X } from "lucide-react";
import { addHoliday, removeHoliday } from "../../services/holidays";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { getCanonicalCentreKey } from "../../utils/portalMapping";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/**
 * Holidays in the shown period. Sundays are never counted; these days are
 * not counted either. The admin adds them (for this centre or all centres).
 * `centre`: the centre being viewed, or "" when comparing all centres.
 */
export default function HolidaysPanel({ holidays, centre, from, to, canEdit, onChange }) {
  const key = getCanonicalCentreKey(centre);
  const shown = holidays.filter((h) => h.date >= from && h.date <= to && (!key || h.centreKey === "ALL" || h.centreKey === key));
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [forAll, setForAll] = useState(!centre);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const holiday = await addHoliday({ centre: forAll || !centre ? "all" : centre, date, name });
      onChange([...holidays, holiday]);
      setAdding(false);
      setDate("");
      setName("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save the holiday."));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (h) => {
    setError("");
    try {
      await removeHoliday(h.id);
      onChange(holidays.filter((x) => x.id !== h.id));
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not remove the holiday."));
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarOff size={16} className="text-slate-500" />
        <span className="font-semibold text-slate-800">Holidays:</span>
        {shown.length ? (
          shown.map((h) => (
            <span key={h.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
              {short(h.date)} · {h.name}
              {h.centreKey === "ALL" ? " (all centres)" : ""}
              {canEdit ? (
                <button type="button" onClick={() => remove(h)} aria-label={`Remove ${h.name}`} className="ml-0.5 rounded-full p-0.5 hover:bg-slate-200">
                  <X size={11} />
                </button>
              ) : null}
            </span>
          ))
        ) : (
          <span className="text-xs text-slate-500">none this period</span>
        )}
        <span className="text-xs text-slate-500">· Sundays and holidays are not counted.</span>
        {canEdit && !adding ? (
          <button type="button" onClick={() => setAdding(true)} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Plus size={12} /> Add holiday
          </button>
        ) : null}
      </div>
      {adding ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-600">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Holiday
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} placeholder="e.g. Diwali" className="mt-1 block w-40 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400" />
          </label>
          {centre ? (
            <div className="flex gap-3 pb-1.5 text-xs text-slate-700">
              <label className="flex items-center gap-1"><input type="radio" checked={!forAll} onChange={() => setForAll(false)} /> {centre} only</label>
              <label className="flex items-center gap-1"><input type="radio" checked={forAll} onChange={() => setForAll(true)} /> All centres</label>
            </div>
          ) : null}
          <button type="button" onClick={save} disabled={busy || !date || name.trim().length < 2} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "Saving…" : "Save holiday"}
          </button>
          <button type="button" onClick={() => setAdding(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700">
            Cancel
          </button>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
