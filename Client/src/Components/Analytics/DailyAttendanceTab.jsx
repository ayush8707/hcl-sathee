import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fetchDailyPresence } from "../../services/studentPerformance";
import { getSession } from "../../utils/authSession";
import { getCanonicalCentreKey, getCentreValueFromPortal, isAdminRole } from "../../utils/portalMapping";
import { PERIODS, longDate, pct, periodRange, shortDate, summariseCentres } from "../../utils/dailyAttendance";

// Categorical slots 1 and 2 (validated pair): present = blue, absent = orange.
const PRESENT = "#257de0";
const ABSENT = "#f47230";
const GRID = "#e2e8f0";
const AXIS = "#64748b";

function DayTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-slate-800">{longDate(d.date)}</p>
      {d.centre ? <p className="text-slate-500">{d.centre}</p> : null}
      <p className="mt-1 flex items-center gap-2 text-slate-700">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: PRESENT }} /> Present: {d.present}
      </p>
      <p className="flex items-center gap-2 text-slate-700">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: ABSENT }} /> Absent: {d.absent}
      </p>
      <p className="mt-1 font-semibold text-slate-800">{pct(d.present, d.marked)}% present</p>
    </div>
  );
}

/** Stacked present / absent bars, one per day. */
function DailyBars({ days, height = 280, compact = false }) {
  const data = days.map((d) => ({ ...d, label: shortDate(d.date) }));
  // Keep bars readable on long ranges: scroll sideways instead of squeezing.
  const minWidth = Math.max(data.length * (compact ? 22 : 34), 280);
  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth }}>
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: compact ? -24 : -8, bottom: 0 }} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} />
            <Tooltip content={<DayTooltip />} cursor={{ fill: "rgba(148,163,184,0.15)" }} />
            <Bar dataKey="present" name="Present" stackId="s" fill={PRESENT} stroke="#fff" strokeWidth={1} maxBarSize={28} />
            <Bar dataKey="absent" name="Absent" stackId="s" fill={ABSENT} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function PresentAbsentKey() {
  return (
    <div className="flex items-center gap-4 text-xs text-slate-600">
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: PRESENT }} /> Present
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: ABSENT }} /> Absent
      </span>
    </div>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {sub ? <p className="text-xs text-slate-500">{sub}</p> : null}
    </div>
  );
}

function CentreTable({ centres }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-slate-50 text-left text-slate-600">
          <tr>
            <th className="px-3 py-2 font-semibold">Centre</th>
            <th className="px-3 py-2 font-semibold">Days taken</th>
            <th className="px-3 py-2 font-semibold">Avg present / day</th>
            <th className="px-3 py-2 font-semibold">Avg absent / day</th>
            <th className="px-3 py-2 font-semibold">Attendance %</th>
            <th className="px-3 py-2 font-semibold">Lowest day</th>
          </tr>
        </thead>
        <tbody>
          {centres.map((c) => (
            <tr key={c.centreKey} className="border-t border-slate-100">
              <td className="px-3 py-2 font-medium text-slate-800">{c.centre}</td>
              <td className="px-3 py-2 text-slate-700">{c.dayCount}</td>
              <td className="px-3 py-2 text-slate-700">{c.avgPresent}</td>
              <td className="px-3 py-2 text-slate-700">{c.avgAbsent}</td>
              <td className="px-3 py-2 font-semibold text-slate-900">{c.percentage}%</td>
              <td className="px-3 py-2 text-slate-700">
                {c.lowest ? `${shortDate(c.lowest.date)} (${c.lowest.percentage}%)` : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DailyAttendanceTab({ portalName }) {
  const isAdmin = isAdminRole(getSession()?.role);
  const [period, setPeriod] = useState("thisMonth");
  const [scope, setScope] = useState("centre"); // "centre" | "all"
  // Each result remembers what it was loaded for; a stale one means "loading".
  const [result, setResult] = useState({ key: "", days: [], error: "" });

  const range = useMemo(() => periodRange(period), [period]);
  const showAll = isAdmin && scope === "all";
  const centreParam = showAll ? "all" : getCentreValueFromPortal(portalName) || portalName;
  const requestKey = `${range.from}|${range.to}|${centreParam}`;
  const ownKey = getCanonicalCentreKey(getCentreValueFromPortal(portalName) || portalName);

  useEffect(() => {
    let live = true;
    fetchDailyPresence({ ...range, centre: centreParam })
      .then((rows) => live && setResult({ key: requestKey, days: rows, error: "" }))
      .catch((e) =>
        live && setResult({ key: requestKey, days: [], error: e.response?.data?.message || "Could not load attendance" })
      );
    return () => {
      live = false;
    };
  }, [range, centreParam, requestKey]);

  const loading = result.key !== requestKey;
  const error = loading ? "" : result.error;

  const centres = useMemo(() => (loading ? [] : summariseCentres(result.days)), [loading, result.days]);
  const own = centres.find((c) => c.centreKey === ownKey) || (showAll ? null : centres[0]);

  const button = (active) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition ${
      active ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
    }`;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" className={button(period === p.key)} onClick={() => setPeriod(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
        {isAdmin ? (
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
            <button type="button" className={button(scope === "centre")} onClick={() => setScope("centre")}>
              This centre
            </button>
            <button type="button" className={button(scope === "all")} onClick={() => setScope("all")}>
              Compare all centres
            </button>
          </div>
        ) : null}
        <span className="text-xs text-slate-500">
          {shortDate(range.from)} – {shortDate(range.to)}
        </span>
      </div>

      <p className="text-xs text-slate-500">
        A student counts as present on a day if marked present in at least one class that day. Days with no
        attendance taken (holidays, Sundays) are not shown.
      </p>

      {loading ? <p className="text-sm text-slate-500">Loading attendance…</p> : null}
      {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

      {!loading && !error && !centres.length ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-slate-500">
          No student attendance was taken in this period.
        </div>
      ) : null}

      {!loading && !error && centres.length && !showAll && own ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Attendance" value={`${own.percentage}%`} sub={`${own.dayCount} days taken`} />
            <Stat label="Avg present / day" value={own.avgPresent} />
            <Stat label="Avg absent / day" value={own.avgAbsent} />
            <Stat
              label="Lowest day"
              value={own.lowest ? `${own.lowest.percentage}%` : "—"}
              sub={own.lowest ? longDate(own.lowest.date) : ""}
            />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">Students present and absent, day by day</h3>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">{own.centre}</p>
              <PresentAbsentKey />
            </div>
            <DailyBars days={own.days} />
          </div>
        </>
      ) : null}

      {!loading && !error && centres.length && showAll ? (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">Attendance % by centre</h3>
            <p className="mb-3 text-xs text-slate-500">Students present ÷ students marked, all days in the period</p>
            <ResponsiveContainer width="100%" height={Math.max(centres.length * 40 + 30, 120)}>
              <BarChart data={centres} layout="vertical" margin={{ top: 0, right: 48, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={GRID} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} unit="%" />
                <YAxis type="category" dataKey="centre" width={150} tick={{ fontSize: 12, fill: "#334155" }} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ fill: "rgba(148,163,184,0.15)" }}
                  formatter={(v) => [`${v}%`, "Attendance"]}
                  contentStyle={{ fontSize: 12, borderRadius: 8 }}
                />
                <Bar dataKey="percentage" fill={PRESENT} radius={[0, 4, 4, 0]} barSize={20} isAnimationActive={false}>
                  <LabelList dataKey="percentage" position="right" formatter={(v) => `${v}%`} style={{ fontSize: 12, fill: "#0f172a" }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div>
            <h3 className="text-base font-semibold text-slate-900">Day by day, each centre</h3>
            <div className="mb-3 mt-1">
              <PresentAbsentKey />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {centres.map((c) => (
                <div key={c.centreKey} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <p className="font-semibold text-slate-800">{c.centre}</p>
                    <p className="text-sm font-semibold text-slate-900">{c.percentage}%</p>
                  </div>
                  <DailyBars days={c.days} height={180} compact />
                </div>
              ))}
            </div>
          </div>

          <CentreTable centres={centres} />
        </>
      ) : null}
    </section>
  );
}
