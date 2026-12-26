import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock, ImageOff, Check, CheckCheck, Lock, MapPin, X } from "lucide-react";
import MyMonthCalendar from "./MyMonthCalendar";
import { mapLink } from "../../utils/geolocation";
import {
  fetchMitraAttendance,
  fetchMitraAttendanceRange,
  approveMitraAttendance,
} from "../../services/mitraAttendance";
import TableStatusRow from "../common/TableStatusRow";
import { fetchLeaveRequests } from "../../services/leaveRequests";
import { APPROVAL_WINDOW_MS, DAY_STATE_LABELS, isoOf, mitraDayState, summarizeMitra } from "../../utils/mitraAttendancePolicy";
import KendraTimingBar from "./KendraTimingBar";
import { fetchKendraTimings } from "../../services/kendraTimings";
import { dayFlags, duration, timingFor } from "../../utils/kendraTimings";
import { getCentreValueFromPortal } from "../../utils/portalMapping";

const DAY_STATE_STYLES = {
  present: "border-emerald-200 bg-emerald-50 text-emerald-700",
  pending: "border-sky-200 bg-sky-50 text-sky-700",
  inProgress: "border-emerald-200 bg-white text-emerald-700",
  noCheckout: "border-orange-200 bg-orange-50 text-orange-700",
  notApproved: "border-rose-200 bg-rose-50 text-rose-700",
  absent: "border-rose-200 bg-rose-50 text-rose-700",
  leave: "border-amber-200 bg-amber-50 text-amber-700",
  off: "border-slate-200 bg-slate-50 text-slate-500",
  future: "border-slate-200 bg-slate-50 text-slate-500",
};

const formatTime = (value) => {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const toInputDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseInputDate = (dateStr) => {
  const d = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  return Number.isNaN(d.getTime()) ? new Date() : d;
};

const startOfWeek = (date) => {
  const d = parseInputDate(date);
  const mondayOffset = d.getDay() === 0 ? -6 : 1 - d.getDay();
  const monday = new Date(d);
  monday.setDate(d.getDate() + mondayOffset);
  monday.setHours(0, 0, 0, 0);
  return monday;
};

const getLastPeriods = (dateStr, type, count = 5) => {
  const d = parseInputDate(dateStr);

  if (type === "weekly") {
    const currentWeekStart = startOfWeek(d);
    const firstWeekStart = new Date(currentWeekStart);
    firstWeekStart.setDate(currentWeekStart.getDate() - (count - 1) * 7);

    const periods = [];
    for (let i = 0; i < count; i += 1) {
      const fromDate = new Date(firstWeekStart);
      fromDate.setDate(firstWeekStart.getDate() + i * 7);

      const toDate = new Date(fromDate);
      toDate.setDate(fromDate.getDate() + 6);

      periods.push({
        from: toInputDate(fromDate),
        to: toInputDate(toDate),
        label: `W${i + 1}`,
        shortLabel: `W${i + 1}`,
      });
    }

    return {
      from: toInputDate(firstWeekStart),
      to: toInputDate(currentWeekStart),
      periods,
    };
  }

  const firstMonth = new Date(d.getFullYear(), d.getMonth() - (count - 1), 1);
  const periods = [];
  for (let i = 0; i < count; i += 1) {
    const fromDate = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + i, 1);
    const toDate = new Date(fromDate.getFullYear(), fromDate.getMonth() + 1, 0);

    periods.push({
      from: toInputDate(fromDate),
      to: toInputDate(toDate),
      label: fromDate.toLocaleDateString("en-IN", { month: "short", year: "numeric" }),
      shortLabel: fromDate.toLocaleDateString("en-IN", { month: "short" }),
    });
  }

  return {
    from: toInputDate(firstMonth),
    to: toInputDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
    periods,
  };
};

const getYearRange = (dateStr) => {
  const d = parseInputDate(dateStr);
  const from = new Date(d.getFullYear(), 0, 1);
  const to = new Date(d.getFullYear(), 11, 31);
  return { from: toInputDate(from), to: toInputDate(to) };
};

const percentStatusMeta = (percent) => {
  if (percent == null || Number.isNaN(percent)) {
    return { statusKey: "none", statusLabel: "—" };
  }
  if (percent >= 90) return { statusKey: "excellent", statusLabel: "Excellent" };
  if (percent >= 85) return { statusKey: "good", statusLabel: "Good" };
  if (percent >= 80) return { statusKey: "average", statusLabel: "Average" };
  return { statusKey: "low", statusLabel: "Low" };
};

function TimeCell({ label, time, location, photoUrl, onViewPhoto, sentAt }) {
  return (
    <div className="flex flex-col gap-1 py-1">
      <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</div>
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 text-sm font-medium text-slate-700">
        {photoUrl ? (
          <button
            type="button"
            onClick={() => onViewPhoto?.(photoUrl, label)}
            title={`View ${label.toLowerCase()} photo`}
            className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white transition hover:ring-2 hover:ring-blue-400"
          >
            <img src={photoUrl} alt={`${label} photo`} className="h-full w-full object-cover" />
          </button>
        ) : null}
        <span className="flex-1 text-center">{formatTime(time)}</span>
      </div>
      {sentAt ? (
        <span
          className="text-center text-[11px] font-medium text-amber-700"
          title="Taken with no internet and saved on the phone; this is when it reached the server."
        >
          📱 Sent later at {formatTime(sentAt)}
        </span>
      ) : null}
      {location ? (
        <a
          href={mapLink(location.lat, location.lng)}
          target="_blank"
          rel="noreferrer"
          title={location.accuracyM ? `GPS accuracy ±${location.accuracyM} m` : undefined}
          className="inline-flex items-center justify-center gap-1 text-xs font-medium text-blue-600 hover:underline"
        >
          <MapPin size={12} />
          {location.distanceM != null ? `${location.distanceM} m from Kendra` : "View on map"}
        </a>
      ) : null}
    </div>
  );
}

const EMPTY_RECORD = {
  arrivalPhotoUrl: null,
  arrivalTime: null,
  departurePhotoUrl: null,
  departureTime: null,
  centreId: null,
  dailyAttendancePercentage: null,
  statusKey: "none",
  statusLabel: "—",
  approved: false,
};

/** "Came late 45m" / "Left early 1h 0m" (+ the reason they gave) under a day's status. */
function TimingTags({ flags, reason }) {
  if (!flags.lateBy && !flags.earlyBy) return null;
  return (
    <div className="flex max-w-[14rem] flex-col items-center gap-1">
      {flags.lateBy ? (
        <span className="whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
          Came late {duration(flags.lateBy)}
        </span>
      ) : null}
      {flags.earlyBy ? (
        <>
          <span className="whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
            Left early {duration(flags.earlyBy)}
          </span>
          <span className="text-center text-[11px] leading-snug text-slate-600">
            {reason ? `Reason: “${reason}”` : "No reason given"}
          </span>
        </>
      ) : null}
    </div>
  );
}

export default function SatheeMitraAttendance({
  mitras = [],
  loading = false,
  search = "",
  selectedDate,
  activeTab = "daily",
  canApprove = false,
  isCustomCentre = false,
  portalName = "",
  canEditTiming = false,
}) {
  const [records, setRecords] = useState([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [error, setError] = useState("");
  const [approvingId, setApprovingId] = useState(null);
  const [bulkApproving, setBulkApproving] = useState(false);
  const [notice, setNotice] = useState("");
  const [photo, setPhoto] = useState(null); // { url, title } shown full size
  const [monthOf, setMonthOf] = useState(null); // SATHEE MITRA whose month calendar is open
  // When the records were loaded; the 7-day approval window is judged from it.
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  // Kendra opening hours: late arrival / early leaving are judged from them.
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
  const flagsFor = (record, mitra) =>
    dayFlags(record, timingFor(record?.centre || mitra?.centre || getCentreValueFromPortal(portalName), timings));

  // Approved leave, so leave days don't count as absent.
  const [leaves, setLeaves] = useState([]);
  useEffect(() => {
    let active = true;
    fetchLeaveRequests()
      .then((rows) => active && setLeaves(rows.filter((l) => String(l.status || "").toLowerCase() === "approved")))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const rows = useMemo(() => {
    const q = search.toLowerCase().trim();
    return mitras.filter((m) => {
      if (!q) return true;
      return (
        (m.name || "").toLowerCase().includes(q) ||
        (m.centre || "").toLowerCase().includes(q) ||
        (m.email || "").toLowerCase().includes(q)
      );
    });
  }, [mitras, search]);

  useEffect(() => {
    let isMounted = true;

    const loadRecords = async () => {
      const dateToUse = selectedDate || toInputDate();
      if (isCustomCentre || !dateToUse) {
        setRecords([]);
        setLoadingRecords(false);
        return;
      }

      setLoadingRecords(true);
      setError("");

      try {
        let recordsData = [];
        if (activeTab === "daily") {
          recordsData = await fetchMitraAttendance(dateToUse);
        } else if (activeTab === "weekly") {
          const range = getLastPeriods(dateToUse, "weekly", 5);
          if (range.from && range.to) {
            recordsData = await fetchMitraAttendanceRange(range.from, range.to);
          }
        } else if (activeTab === "monthly") {
          const range = getLastPeriods(dateToUse, "monthly", 5);
          if (range.from && range.to) {
            recordsData = await fetchMitraAttendanceRange(range.from, range.to);
          }
        }

        if (!isMounted) return;
        setRecords(recordsData);
        setLoadedAt(Date.now());
      } catch (err) {
        console.error("Load mitra attendance error:", err);
        if (!isMounted) return;
        setError(
          err.response?.data?.message || "Unable to load SATHEE MITRA attendance"
        );
        setRecords([]);
      } finally {
        if (isMounted) setLoadingRecords(false);
      }
    };

    loadRecords();
    return () => {
      isMounted = false;
    };
  }, [selectedDate, activeTab, isCustomCentre]);

  const recordsByUser = useMemo(() => {
    const map = {};
    for (const record of records) {
      const id = String(record.userId);
      if (!map[id]) map[id] = [];
      map[id].push(record);
    }
    return map;
  }, [records]);

  // Present = in + out + approved; % = present ÷ counted working days
  // (see utils/mitraAttendancePolicy).
  const policyFor = (userId) => {
    const mitra = mitras.find((m) => String(m.id) === String(userId)) || {};
    return {
      availableDays: mitra.availableDays,
      leaves: leaves.filter((l) => String(l.userId) === String(userId)),
      joinedOn: mitra.created_at ? isoOf(new Date(mitra.created_at)) : "",
    };
  };

  const getSummary = (userId) => {
    const entries = recordsByUser[String(userId)] || [];
    if (activeTab === "daily") {
      const record = entries[0] || EMPTY_RECORD;
      const { availableDays, leaves: myLeaves } = policyFor(userId);
      const iso = selectedDate || toInputDate();
      const dayState = mitraDayState({ record: entries[0], iso, today: isoOf(new Date()), availableDays, leaves: myLeaves, now: loadedAt });
      return { ...record, dayState };
    }

    if (activeTab === "weekly" || activeTab === "monthly") {
      const periodConfig = getLastPeriods(selectedDate || toInputDate(), activeTab, 5);
      const periodSummary = periodConfig.periods.map((period) => {
        const value = summarizeMitra({ records: entries, from: period.from, to: period.to, ...policyFor(userId), now: loadedAt }).percent;

        const { statusKey, statusLabel } = percentStatusMeta(value);

        return {
          ...period,
          value,
          statusKey,
          statusLabel,
        };
      });

      const latestPeriod = periodSummary[periodSummary.length - 1] || null;
      // Late arrivals / early check-outs in the latest week or month.
      const mitra = mitras.find((m) => String(m.id) === String(userId));
      const inLatest = latestPeriod
        ? entries.filter((e) => e.date >= latestPeriod.from && e.date <= latestPeriod.to).map((e) => flagsFor(e, mitra))
        : [];
      return {
        lateCount: inLatest.filter((f) => f.lateBy).length,
        earlyCount: inLatest.filter((f) => f.earlyBy).length,
        ...EMPTY_RECORD,
        dailyAttendancePercentage: latestPeriod?.value ?? null,
        statusKey: latestPeriod?.statusKey || "none",
        statusLabel: latestPeriod?.statusLabel || "—",
        periodSummary,
      };
    }

    const validPercents = entries
      .map((entry) => Number(entry.dailyAttendancePercentage))
      .filter((val) => Number.isFinite(val));
    const average =
      validPercents.length > 0
        ? validPercents.reduce((sum, value) => sum + value, 0) /
        validPercents.length
        : entries.length > 0
          ? Math.round((entries.filter((entry) => entry.arrivalTime || entry.departureTime).length / entries.length) * 100)
          : null;

    const { statusKey, statusLabel } = percentStatusMeta(average);
    const arrivalTimes = entries
      .map((entry) => entry.arrivalTime)
      .filter(Boolean)
      .sort();
    const departureTimes = entries
      .map((entry) => entry.departureTime)
      .filter(Boolean)
      .sort();

    return {
      ...EMPTY_RECORD,
      dailyAttendancePercentage: average,
      statusKey,
      statusLabel,
      arrivalTime: arrivalTimes.length ? arrivalTimes[0] : null,
      departureTime: departureTimes.length
        ? departureTimes[departureTimes.length - 1]
        : null,
    };
  };

  const handleApprove = async (userId, date) => {
    setApprovingId(userId);
    setNotice("");
    try {
      const updated = await approveMitraAttendance(userId, date);
      setRecords((prev) =>
        prev.map((r) =>
          String(r.userId) === String(userId) && r.date === date ? updated : r
        )
      );
      return true;
    } catch (err) {
      console.error("Approve attendance error:", err);
      setError(err.response?.data?.message || err.message || "Unable to approve attendance");
      return false;
    } finally {
      setApprovingId(null);
    }
  };

  // Approval needs both photos; the 7-day window starts at check-out.
  const isExpired = (record) =>
    loadedAt - new Date(record.departureTime).getTime() > APPROVAL_WINDOW_MS;
  const pendingMitras =
    canApprove && activeTab === "daily"
      ? rows.filter((mitra) => {
          const record = getSummary(mitra.id);
          return record.arrivalTime && record.departureTime && !record.approved && !isExpired(record);
        })
      : [];

  const handleApproveAll = async () => {
    const date = selectedDate || toInputDate();
    if (!window.confirm(`Mark attendance for all ${pendingMitras.length} SATHEE MITRA who checked in on ${date}?`)) return;
    setBulkApproving(true);
    setError("");
    let done = 0;
    for (const mitra of pendingMitras) {
      if (await handleApprove(mitra.id, date)) done += 1;
    }
    setBulkApproving(false);
    setNotice(`Marked attendance for ${done} of ${pendingMitras.length} SATHEE MITRA.`);
  };

  const busy = loading || loadingRecords;
  const isPercentView = activeTab === "weekly" || activeTab === "monthly";
  const colSpan = canApprove
    ? isPercentView ? 6 : 7
    : isPercentView ? 5 : 6;

  return (
    <div>
      {error ? (
        <div className="mx-5 mt-4 mb-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="mx-5 mt-4 mb-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      ) : null}

      {!isCustomCentre ? (
        <KendraTimingBar
          centre={getCentreValueFromPortal(portalName) || mitras[0]?.centre || ""}
          timings={timings}
          canEdit={canEditTiming}
          onSaved={(saved) => setTimings((prev) => [saved, ...prev.filter((t) => t.centreKey !== saved.centreKey)])}
        />
      ) : null}

      {pendingMitras.length > 0 && !busy ? (
        <div className="mx-5 mt-4 mb-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm text-amber-800">
            <b>{pendingMitras.length}</b> SATHEE MITRA checked in and out and {pendingMitras.length === 1 ? "is" : "are"} waiting
            for approval. Approve within 7 days of check-out, or it expires.
          </p>
          <button
            type="button"
            onClick={handleApproveAll}
            disabled={bulkApproving || Boolean(approvingId)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
          >
            <CheckCheck size={16} />
            {bulkApproving ? "Marking…" : `Approve all (${pendingMitras.length})`}
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px]">
          <thead>
            <tr className="bg-[#CCD2DD]">
              <th className="px-5 py-3.5 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider w-12">
                S.No
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                Name
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                Centre
              </th>
              {isPercentView ? (
                <th className="px-5 py-3.5 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                  {activeTab === "weekly" ? "Last 5 Weeks" : "Last 5 Months"}
                </th>
              ) : (
                <>
                  <th className="px-5 py-3.5 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider">
                    Arrival
                  </th>
                  <th className="px-5 py-3.5 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider">
                    Departure
                  </th>
                </>
              )}
              <th className="px-5 py-3.5 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider">
                Status
              </th>
              {canApprove ? (
                <th className="px-5 py-3.5 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider">
                  Action
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {busy ? (
              <TableStatusRow colSpan={colSpan} className="px-6 py-12 text-center text-sm text-gray-400">
                Loading SATHEE MITRA attendance…
              </TableStatusRow>
            ) : rows.length === 0 ? (
              <TableStatusRow colSpan={colSpan} className="px-6 py-12 text-center text-sm text-gray-400">
                No SATHEE MITRA found for this centre.
              </TableStatusRow>
            ) : (
              rows.map((mitra, index) => {
                const record = getSummary(mitra.id);
                const isEven = index % 2 === 0;
                const dateForRow = selectedDate || toInputDate();

                return (
                  <tr
                    key={mitra.id}
                    className={`transition-colors ${isEven ? "bg-white" : "bg-[#f8f9fb]"} hover:bg-blue-50/40`}
                  >
                    <td className="px-5 py-4 text-xs text-gray-400 tabular-nums align-middle">
                      {String(index + 1).padStart(2, "0")}
                    </td>
                    <td className="px-5 py-4 align-middle">
                      <div className="font-medium text-sm text-gray-900">{mitra.name}</div>
                      {mitra.email ? (
                        <div className="text-xs text-slate-500 mt-0.5">{mitra.email}</div>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setMonthOf(mitra)}
                        className="mt-1.5 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700"
                      >
                        <CalendarDays size={13} /> Month calendar
                      </button>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-700 align-middle">
                      {mitra.centre || "—"}
                    </td>
                    {isPercentView ? (
                      <td className="px-5 py-4 align-middle">
                        <div className="flex flex-wrap gap-2">
                          {(record.periodSummary || []).map((period) => (
                            <div
                              key={`${mitra.id}-${period.from}`}
                              className="min-w-[92px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-left"
                            >
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                {period.shortLabel}
                              </div>
                              <div className="mt-1 text-sm font-semibold text-slate-800">
                                {period.value == null ? "—" : `${period.value}%`}
                              </div>
                            </div>
                          ))}
                        </div>
                      </td>
                    ) : (
                      <>
                        <td className="px-5 py-4 align-middle">
                          <TimeCell label="Arrival" time={record.arrivalTime} sentAt={record.arrivalSentAt} location={record.arrivalLocation} photoUrl={record.arrivalPhotoUrl} onViewPhoto={(url, title) => setPhoto({ url, title: `${mitra.name || "SATHEE MITRA"} · ${title}` })} />
                        </td>
                        <td className="px-5 py-4 align-middle">
                          <TimeCell label="Departure" time={record.departureTime} sentAt={record.departureSentAt} location={record.departureLocation} photoUrl={record.departurePhotoUrl} onViewPhoto={(url, title) => setPhoto({ url, title: `${mitra.name || "SATHEE MITRA"} · ${title}` })} />
                        </td>
                      </>
                    )}
                    <td className="px-5 py-4 text-center align-middle">
                      {activeTab === "daily" ? (
                        <div className="flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${DAY_STATE_STYLES[record.dayState] || DAY_STATE_STYLES.future}`}
                          >
                            {record.dayState === "present" ? <Check size={12} /> : null}
                            {DAY_STATE_LABELS[record.dayState] || "—"}
                          </span>
                          {record.departureLate ? (
                            <span className="whitespace-nowrap rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-800">
                              Late check-out
                            </span>
                          ) : null}
                          <TimingTags flags={flagsFor(record, mitra)} reason={record.earlyLeaveReason} />
                        </div>
                      ) : (
                        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border ${record.statusKey === "excellent"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : record.statusKey === "good"
                              ? "border-blue-200 bg-blue-50 text-blue-700"
                              : record.statusKey === "average"
                                ? "border-amber-200 bg-amber-50 text-amber-700"
                                : record.statusKey === "low"
                                  ? "border-rose-200 bg-rose-50 text-rose-700"
                                  : "border-slate-200 bg-slate-50 text-slate-500"
                          }`}
                        >
                          {record.statusLabel || "—"}
                        </span>
                      )}
                      {isPercentView && (record.lateCount || record.earlyCount) ? (
                        <p className="mt-1.5 text-[11px] font-semibold text-rose-700">
                          {[
                            record.lateCount ? `Came late ${record.lateCount}×` : "",
                            record.earlyCount ? `Left early ${record.earlyCount}×` : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </td>
                    {canApprove ? (
                      <td className="px-5 py-4 text-center align-middle">
                        {activeTab !== "daily" ? (
                          <span className="text-xs text-slate-400">Daily only</span>
                        ) : !record.arrivalTime ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : !record.departureTime && !record.approved ? (
                          <span
                            title="Attendance can be marked after the departure photo"
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700"
                          >
                            <Clock size={12} /> Waiting for departure
                          </span>
                        ) : record.approved ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                            <Check size={12} /> Approved
                          </span>
                        ) : isExpired(record) ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-400">
                            <Lock size={12} /> Expired
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={approvingId === mitra.id}
                            onClick={() => handleApprove(mitra.id, dateForRow)}
                            className="rounded-full bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {approvingId === mitra.id ? "Marking…" : "Mark Attendance"}
                          </button>
                        )}
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {monthOf ? (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 sm:items-center"
          onMouseDown={(e) => e.target === e.currentTarget && setMonthOf(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`${monthOf.name} month`}
        >
          <div className="w-full max-w-2xl">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setMonthOf(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow"
              >
                <X size={16} /> Close
              </button>
            </div>
            <MyMonthCalendar
              userId={monthOf.id}
              availableDays={monthOf.availableDays}
              leaves={leaves.filter((l) => String(l.userId) === String(monthOf.id))}
              title={`${monthOf.name}: month`}
              subtitle="Check-in, check-out, approval and leave for each day. Tap a day for details."
            />
          </div>
        </div>
      ) : null}

      {photo ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/70 p-4"
          onMouseDown={(e) => e.target === e.currentTarget && setPhoto(null)}
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <p className="text-sm font-semibold text-slate-900">{photo.title}</p>
              <button type="button" onClick={() => setPhoto(null)} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <img src={photo.url} alt={photo.title} className="max-h-[75vh] w-full bg-slate-100 object-contain" />
          </div>
        </div>
      ) : null}
    </div>
  );
}