import { formatVisitTime } from "../../utils/visitTime";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const inputClass =
  "w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors";

/**
 * A SATHEE Vishist's subject, visit days and (optional) visit time, used by
 * "Add user" and "Edit visit". `value` = { subject, availableDays, from, to }.
 */
export default function VishistVisitFields({ value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const preview = value.from && value.to && value.to > value.from ? formatVisitTime(`${value.from}-${value.to}`) : "";
  return (
    <>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1.5">Subject they teach</label>
        <input
          type="text"
          value={value.subject}
          onChange={(e) => set({ subject: e.target.value })}
          className={inputClass}
          placeholder="e.g. Physics"
        />
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Visit day(s)</p>
        <p className="mb-2 text-xs text-slate-500">
          Days change every week? Leave these empty: the Kendra&apos;s timetable says when they teach, and the
          SATHEE MITRA is asked inside that class.
        </p>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {WEEKDAYS.map((day) => {
            const checked = value.availableDays.includes(day);
            return (
              <label
                key={day}
                className={`flex cursor-pointer items-center justify-center rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                  checked ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    set({
                      availableDays: e.target.checked
                        ? WEEKDAYS.filter((d) => d === day || value.availableDays.includes(d))
                        : value.availableDays.filter((d) => d !== day),
                    })
                  }
                  className="hidden"
                />
                {day.slice(0, 3)}
              </label>
            );
          })}
        </div>
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">
          Visit time <span className="font-normal text-slate-500">(optional)</span>
        </p>
        <p className="mb-2 text-xs text-slate-500">
          If set, the SATHEE MITRA is asked &ldquo;Did they come?&rdquo; once this time starts.
        </p>
        <div className="flex items-center gap-2">
          <input
            type="time"
            aria-label="Visit starts"
            value={value.from}
            onChange={(e) => set({ from: e.target.value })}
            className={inputClass}
          />
          <span className="text-sm text-slate-500">to</span>
          <input
            type="time"
            aria-label="Visit ends"
            value={value.to}
            onChange={(e) => set({ to: e.target.value })}
            className={inputClass}
          />
        </div>
        {preview ? <p className="mt-1.5 text-xs font-medium text-violet-700">{preview}</p> : null}
      </div>
    </>
  );
}
