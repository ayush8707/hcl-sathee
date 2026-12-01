import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { Calendar, Upload, X, Download } from "lucide-react";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { downloadTimetableTemplate } from "../../utils/uploadTemplates";
import {
  deleteTimetable,
  loadTimetableForPortal,
  readLocalTimetable,
  saveTimetable,
} from "../../services/timetables";
import { parseDatedWeeks } from "../../utils/monthlyTimetable";

const ACCEPT =
  ".xls,.xlsx,.csv,.svg,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,image/svg+xml";

const DAY_ORDER = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });

const normalizeHeader = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[%()]/g, " ")
    .replace(/\s+/g, " ");

const pickColumn = (headers, aliases) => {
  const normalized = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const idx = normalized.indexOf(alias);
    if (idx >= 0) return idx;
  }
  return -1;
};

const normalizeDay = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return (
    DAY_ORDER.find(
      (day) =>
        day.toLowerCase() === raw.toLowerCase() ||
        day.toLowerCase().startsWith(raw.toLowerCase().slice(0, 3))
    ) || raw
  );
};

const normalizeTime = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[\u2013\u2014\u2212\-]+/g, "–")
    .replace(/\s+/g, "");

const isDayName = (value) => {
  const h = normalizeHeader(value);
  return DAY_ORDER.some((day) => normalizeHeader(day) === h);
};

const isSpreadsheet = (file) => {
  const name = String(file?.name || "").toLowerCase();
  const type = String(file?.type || "").toLowerCase();
  return (
    name.endsWith(".xls") ||
    name.endsWith(".xlsx") ||
    name.endsWith(".csv") ||
    type.includes("sheet") ||
    type.includes("excel") ||
    type.includes("csv")
  );
};

const isSvg = (file) =>
  String(file?.type || "").includes("svg") ||
  String(file?.name || "").toLowerCase().endsWith(".svg");

const parseWeeklyGrid = (matrix) => {
  const headerRowIndex = matrix.findIndex((row) => {
    const cells = row.map(normalizeHeader);
    const hasTime = cells.some(
      (c) => c === "time" || c === "timing" || c === "period" || c === "slot"
    );
    return hasTime && row.filter(isDayName).length >= 3;
  });
  if (headerRowIndex < 0) return null;

  const headers = matrix[headerRowIndex];
  const timeIdx = pickColumn(headers, ["time", "timing", "period", "slot"]);
  if (timeIdx < 0) return null;

  const dayColumns = headers
    .map((header, index) => ({ index, day: normalizeDay(header) }))
    .filter(
      (col) => col.index !== timeIdx && DAY_ORDER.includes(col.day)
    )
    .sort(
      (a, b) => DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day)
    );

  if (!dayColumns.length) return null;

  const slots = [];
  for (let i = headerRowIndex + 1; i < matrix.length; i += 1) {
    const row = matrix[i] || [];
    const time = normalizeTime(row[timeIdx]);
    if (!time) continue;
    slots.push({
      time,
      cells: dayColumns.map(({ index }) => String(row[index] ?? "").trim()),
    });
  }

  if (!slots.length) return null;
  return {
    days: dayColumns.map((c) => c.day),
    slots,
  };
};

const parseLongToGrid = (matrix) => {
  const headerRowIndex = matrix.findIndex((row) =>
    row.some((cell) => {
      const h = normalizeHeader(cell);
      return h === "day" || h === "time" || h.includes("subject");
    })
  );
  if (headerRowIndex < 0) return null;

  const headers = matrix[headerRowIndex];
  const dayIdx = pickColumn(headers, ["day", "weekday"]);
  const timeIdx = pickColumn(headers, ["time", "slot", "timing"]);
  const subjectIdx = pickColumn(headers, ["subject", "class", "course"]);
  if (dayIdx < 0 || timeIdx < 0 || subjectIdx < 0) return null;

  const map = new Map();
  const timeOrder = [];

  for (let i = headerRowIndex + 1; i < matrix.length; i += 1) {
    const row = matrix[i] || [];
    const day = normalizeDay(row[dayIdx]);
    const time = normalizeTime(row[timeIdx]);
    const subject = String(row[subjectIdx] ?? "").trim();
    if (!day || !time || !subject) continue;
    if (!timeOrder.includes(time)) timeOrder.push(time);
    map.set(`${time}__${day}`, subject);
  }

  const days = DAY_ORDER.filter((day) =>
    [...map.keys()].some((k) => k.endsWith(`__${day}`))
  );
  if (!days.length || !timeOrder.length) return null;

  return {
    days,
    slots: timeOrder.map((time) => ({
      time,
      cells: days.map((day) => map.get(`${time}__${day}`) || ""),
    })),
  };
};

const parseWorkbookToGrid = (workbook) => {
  for (const sheetName of workbook.SheetNames) {
    const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1,
      defval: "",
    });
    if (!matrix.length) continue;
    // A month timetable (several weekly blocks, each with dates) first.
    const monthly = parseDatedWeeks(matrix);
    if (monthly) return { days: monthly.days, slots: monthly.weeks[0].slots, weeks: monthly.weeks };
    const weekly = parseWeeklyGrid(matrix);
    if (weekly) return weekly;
    const longForm = parseLongToGrid(matrix);
    if (longForm) return longForm;
  }
  return null;
};

const shortDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

const titleFromGrid = (grid) => {
  if (grid.weeks?.length) {
    const first = grid.weeks[0].dates.find(Boolean);
    const last = grid.weeks.at(-1).dates.filter(Boolean).at(-1);
    return `Month Timetable — ${shortDate(first)} to ${shortDate(last)} (${grid.weeks.length} weeks)`;
  }
  const first = grid.slots[0]?.time?.replace("–", " ");
  const last = grid.slots[grid.slots.length - 1]?.time?.replace("–", " ");
  if (first && last) {
    return `Weekly Timetable — ${first} to ${last}`;
  }
  return "Weekly Timetable";
};

const isBreakCell = (value) => /lunch|break|recess/i.test(String(value || ""));

function EmptyTimetable({ readOnly, onUploadClick }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16 px-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-violet-50 border border-violet-100 flex items-center justify-center">
        <Calendar size={28} className="text-violet-500" />
      </div>
      <div>
        <p className="text-lg font-bold text-gray-800">No Timetable Available</p>
        <p className="text-sm text-gray-500 mt-1 max-w-sm leading-relaxed">
          {readOnly
            ? "No timetable has been uploaded for this centre yet."
            : "Upload an Excel (.xlsx) or SVG weekly timetable. It saves to the cloud so phones can see it."}
        </p>
      </div>
      {!readOnly ? (
        <div className="mt-1 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onUploadClick}
            className="px-6 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-all inline-flex items-center gap-2"
          >
            <Upload size={16} />
            Upload Timetable
          </button>
          <p className="text-xs text-gray-500">
            New to this?{" "}
            <button
              type="button"
              onClick={downloadTimetableTemplate}
              className="font-semibold text-violet-600 hover:underline inline-flex items-center gap-1"
            >
              <Download size={12} /> Download the template
            </button>{" "}
            so the columns line up.
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** A month timetable: one button per week (opens on this week), then that week's table with dates. */
function MonthWeeks({ title, days, weeks }) {
  const today = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const current = Math.max(0, weeks.findIndex((w) => w.dates.includes(today)));
  const [index, setIndex] = useState(current);
  const week = weeks[Math.min(index, weeks.length - 1)];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {weeks.map((w, i) => (
          <button
            key={w.label + i}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${
              i === index ? "bg-violet-600 text-white ring-violet-600" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
            }`}
          >
            {w.label} · {shortDate(w.dates[0])}–{shortDate(w.dates.at(-1))}
          </button>
        ))}
      </div>
      <WeeklyTable
        title={title}
        days={days.map((day, i) => `${day} ${week.dates[i] ? shortDate(week.dates[i]) : ""}`.trim())}
        slots={week.slots}
      />
    </div>
  );
}

function WeeklyTable({ title, days, slots }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      </div>
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead>
          <tr className="bg-slate-800 text-white">
            <th className="border border-slate-700 px-3 py-2.5 text-left font-semibold whitespace-nowrap">
              Time
            </th>
            {days.map((day) => (
              <th
                key={day}
                className="border border-slate-700 px-3 py-2.5 text-left font-semibold whitespace-nowrap"
              >
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {slots.map((slot, rowIndex) => {
            const lunchRow = slot.cells.every(
              (cell) => !cell || isBreakCell(cell)
            ) && slot.cells.some(isBreakCell);
            return (
              <tr
                key={`${slot.time}-${rowIndex}`}
                className={
                  lunchRow
                    ? "bg-amber-50"
                    : rowIndex % 2 === 0
                      ? "bg-white"
                      : "bg-slate-50"
                }
              >
                <td className="border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-violet-700 whitespace-nowrap">
                  {slot.time}
                </td>
                {slot.cells.map((cell, cellIndex) => (
                  <td
                    key={`${slot.time}-${days[cellIndex]}`}
                    className={`border border-slate-200 px-3 py-2 text-slate-800 ${
                      isBreakCell(cell) ? "font-medium text-amber-800" : ""
                    }`}
                  >
                    {cell || "—"}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function TimeTable({
  isOpen,
  onClose,
  readOnly = false,
  portalName = "",
  isCustomCentre = false,
}) {
  const backdropRef = useRef(null);
  const fileInputRef = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    if (isOpen) window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    document.body.style.overflow = isOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const load = async () => {
      setError("");
      setIsDirty(false);

      // Skip loading for custom centres
      if (isCustomCentre) {
        setData(null);
        setLoading(false);
        return;
      }

      const local = readLocalTimetable(portalName);
      if (local?.kind) setData(local);

      setLoading(true);
      try {
        const { timetable: stored, synced, error: syncError } =
          await loadTimetableForPortal(portalName, {
            canMigrate: !readOnly,
          });
        if (cancelled) return;

        if (!stored?.kind) {
          if (!local?.kind) setData(null);
          setIsDirty(false);
          return;
        }

        setData(stored);
        setIsDirty(!synced);
        if (!synced && syncError) {
          setError(
            `${syncError}. Tap Save to sync so your phone can see this timetable.`
          );
        }

        if (!synced && !readOnly) {
          try {
            setSaving(true);
            const saved = await saveTimetable(portalName, stored);
            if (!cancelled) {
              setData(saved || stored);
              setIsDirty(false);
              setError("");
            }
          } catch (err) {
            console.error(err);
            if (!cancelled) {
              setIsDirty(true);
              setError(
                getApiErrorMessage(
                  err,
                  "Timetable is only on this device. Tap Save to sync to the cloud."
                )
              );
            }
          } finally {
            if (!cancelled) setSaving(false);
          }
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setError(getApiErrorMessage(err, "Unable to load timetable"));
          setData((prev) => prev || local || null);
          if (local?.kind) setIsDirty(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, portalName, readOnly, isCustomCentre]);

  const hasUpload = Boolean(data);
  const subtitle = useMemo(() => {
    if (data?.kind === "grid") return data.title || "Weekly Centre Classes";
    if (data?.kind === "svg") return "Uploaded SVG timetable";
    if (portalName) return `${portalName} · Centre Classes`;
    return "Centre Classes";
  }, [data, portalName]);

  if (!isOpen) return null;

  const handleBackdropClick = (event) => {
    if (event.target === backdropRef.current) onClose();
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (!file) return;

    if (!isSpreadsheet(file) && !isSvg(file)) {
      setError("Please upload an Excel (.xlsx) or SVG file.");
      return;
    }

    setSaving(true);
    try {
      setError("");

      let payload;
      if (isSvg(file)) {
        const dataUrl = await fileToDataUrl(file);
        payload = {
          kind: "svg",
          name: file.name,
          dataUrl,
          updatedAt: new Date().toISOString(),
        };
      } else {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });
        const grid = parseWorkbookToGrid(workbook);

        if (!grid) {
          setError(
            "Could not read the timetable. Use a weekly sheet: Time | Monday | Tuesday | …"
          );
          return;
        }

        payload = {
          kind: "grid",
          name: file.name,
          title: titleFromGrid(grid),
          days: grid.days,
          slots: grid.slots,
          ...(grid.weeks ? { weeks: grid.weeks } : {}),
          updatedAt: new Date().toISOString(),
        };
      }

      setData(payload);
      const saved = await saveTimetable(portalName, payload);
      setData(saved || payload);
      setIsDirty(false);
    } catch (err) {
      console.error(err);
      setIsDirty(true);
      setError(
        getApiErrorMessage(
          err,
          "Timetable was read but could not sync. Tap Save to retry."
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!data?.kind) {
      setError("Nothing to save. Upload a timetable first.");
      return;
    }
    setSaving(true);
    try {
      const saved = await saveTimetable(portalName, data);
      setData(saved || data);
      setIsDirty(false);
      setError("");
    } catch (err) {
      console.error(err);
      setIsDirty(true);
      setError(getApiErrorMessage(err, "Unable to save timetable"));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    try {
      await deleteTimetable(portalName);
      setData(null);
      setIsDirty(false);
      setError("");
    } catch (err) {
      console.error(err);
      setError(getApiErrorMessage(err, "Unable to remove timetable"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={backdropRef}
      onClick={handleBackdropClick}
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
    >
      <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-[#3B82F6]/30">
        <div className="flex items-center justify-between p-5 border-b">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-violet-100 flex items-center justify-center shrink-0">
              <Calendar size={22} className="text-violet-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xl font-semibold text-black">Timetable</h2>
              <p className="text-sm text-gray-600 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-xl transition-colors"
          >
            <X size={22} className="text-gray-500" />
          </button>
        </div>

        <div className="p-5 overflow-auto flex-1">
          {error ? (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          ) : null}

          {loading && !hasUpload ? (
            <p className="py-16 text-center text-sm text-slate-500">Loading timetable…</p>
          ) : !hasUpload ? (
            <EmptyTimetable
              readOnly={readOnly}
              onUploadClick={() => fileInputRef.current?.click()}
            />
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium text-violet-800 truncate min-w-0">
                    {data.name || "Timetable"}
                  </p>
                  {!readOnly ? (
                    <button
                      type="button"
                      onClick={handleRemove}
                      disabled={saving}
                      className="shrink-0 text-violet-600 hover:text-violet-800 text-xs font-semibold disabled:opacity-50"
                    >
                      {saving ? "Removing…" : "Remove"}
                    </button>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs text-violet-600">
                  {isDirty
                    ? "Not synced — tap Save so phone & laptop stay in sync"
                    : "Saved to cloud (phone & laptop)"}
                </p>
              </div>

              {data.kind === "grid" && data.weeks?.length ? (
                <MonthWeeks title={data.title || "Month Timetable"} days={data.days} weeks={data.weeks} />
              ) : data.kind === "grid" ? (
                <WeeklyTable
                  title={data.title || "Weekly Timetable"}
                  days={data.days}
                  slots={data.slots}
                />
              ) : (
                <div className="overflow-auto rounded-xl border border-slate-200 bg-white p-3">
                  <img
                    src={data.dataUrl}
                    alt={data.name || "Timetable"}
                    className="mx-auto max-h-[60vh] w-full object-contain"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-5 border-t flex flex-wrap items-center justify-end gap-3">
          {!readOnly ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={downloadTimetableTemplate}
                className="px-4 py-2.5 border border-slate-200 text-slate-600 rounded-2xl hover:bg-slate-50 transition-colors font-medium inline-flex items-center gap-2 text-sm"
              >
                <Download size={16} />
                Template
              </button>
              <button
                type="button"
                disabled={saving || loading}
                onClick={() => fileInputRef.current?.click()}
                className="px-5 py-2.5 border border-violet-300 text-violet-700 rounded-2xl hover:bg-violet-50 transition-colors font-medium inline-flex items-center gap-2 disabled:opacity-50"
              >
                <Upload size={18} />
                {hasUpload ? "Replace Upload" : "Upload"}
              </button>
              <button
                type="button"
                disabled={!hasUpload || saving}
                onClick={handleSave}
                className="px-5 py-2.5 rounded-2xl bg-violet-600 text-white font-medium hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? "Syncing…" : isDirty ? "Sync to phone" : "Save"}
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="px-7 py-2.5 bg-[#0F172A] text-white rounded-2xl hover:bg-black transition-colors font-medium"
          >
            Close Timetable
          </button>
        </div>
      </div>
    </div>
  );
}
