import { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
} from "recharts";

// Compare view: each test type keeps its own colour (validated for colour
// blindness); the table below the chart gives the exact numbers.
const COMPARE_SERIES = [
  { key: "performance", label: "Weekly (performance)", short: "Weekly", tiny: "Wk", color: "#257de0" },
  { key: "pre-mid", label: "Monthly (pre-mid)", short: "Monthly", tiny: "Mo", color: "#f47230" },
  { key: "mid", label: "Mid", short: "Mid", tiny: "Mid", color: "#00b894" },
];

const COMPARE_CONFIG = {
  title: "Compare: Weekly vs Monthly vs Mid",
  subtitle: "Average % in each subject, test types side by side",
  labels: [],
};

const markPercent = (mark) => {
  if (mark?.subjectPercentage != null && Number.isFinite(Number(mark.subjectPercentage))) return Number(mark.subjectPercentage);
  const obtained = Number(mark?.marksObtained);
  const total = Number(mark?.totalMarks);
  return total > 0 && Number.isFinite(obtained) ? (obtained / total) * 100 : null;
};
const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/** Per subject (and "Overall"): the average % in each test type. */
const buildComparison = (testMarks = []) => {
  const bySubject = new Map();
  const overall = { performance: [], "pre-mid": [], mid: [] };
  for (const mark of testMarks) {
    const subject = String(mark?.subject || "").trim();
    const type = mark?.testType || "performance";
    const pct = markPercent(mark);
    if (!subject || pct == null || !overall[type]) continue;
    if (!bySubject.has(subject)) bySubject.set(subject, { performance: [], "pre-mid": [], mid: [] });
    bySubject.get(subject)[type].push(pct);
    overall[type].push(pct);
  }
  const row = (label, lists) => ({
    label,
    performance: round1(avg(lists.performance)),
    "pre-mid": round1(avg(lists["pre-mid"])),
    mid: round1(avg(lists.mid)),
  });
  const rows = [...bySubject.entries()].map(([subject, lists]) => row(subject, lists));
  if (rows.length > 1) rows.push(row("Overall", overall));
  const present = COMPARE_SERIES.filter((s) => rows.some((r) => r[s.key] != null));
  return { rows, present };
};

// "Quantitative Aptitude" -> "Quant. Apt." so names fit under the bars on a phone.
const shortName = (name) => {
  const text = String(name || "");
  if (text.length <= 10) return text;
  return text
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => (w.length > 5 ? `${w.slice(0, 5)}.` : w))
    .join(" ");
};

/** Weekly vs Monthly vs Mid for one student (also used on Progress and Analytics). */
export function TestTypeComparison({ student }) {
  const narrow = typeof window !== "undefined" && window.innerWidth < 640;
  const { rows, present } = useMemo(
    () => buildComparison(Array.isArray(student?.testMarks) ? student.testMarks : []),
    [student]
  );
  if (!rows.length) {
    return (
      <div className="flex h-72 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-sm text-slate-400">
        No test marks yet to compare.
      </div>
    );
  }
  const change = (r) => (r.mid != null && r.performance != null ? round1(r.mid - r.performance) : null);
  return (
    <div className="space-y-4">
      {present.length > 1 ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
          {present.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="h-80 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "#64748B" }}
              tickFormatter={narrow ? shortName : undefined}
              angle={narrow ? -35 : 0}
              textAnchor={narrow ? "end" : "middle"}
              height={narrow ? 56 : 30}
              axisLine={false}
              tickLine={false}
              interval={0}
            />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} unit="%" />
            <Tooltip
              cursor={{ fill: "#EFF6FF" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg">
                    <p className="mb-1 font-semibold text-slate-900">{label}</p>
                    {present.map((s) => {
                      const v = payload[0].payload[s.key];
                      return (
                        <p key={s.key} className="flex items-center gap-2 text-slate-700">
                          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
                          {s.short}: <b>{v == null ? "no test" : `${v}%`}</b>
                        </p>
                      );
                    })}
                  </div>
                );
              }}
            />
            {present.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 sm:uppercase sm:tracking-wide">
            <tr>
              <th className="px-2 py-2 sm:px-4">
                Subject<span className="font-normal sm:hidden"> (%)</span>
              </th>
              {COMPARE_SERIES.map((s) => (
                <th key={s.key} className="px-1.5 py-2 text-right sm:px-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
                    <span className="sm:hidden">{s.tiny}</span>
                    <span className="hidden sm:inline">{s.short}</span>
                  </span>
                </th>
              ))}
              <th className="px-2 py-2 text-right sm:px-4">
                <span className="sm:hidden" title="Mid vs Weekly">±</span>
                <span className="hidden sm:inline">Mid vs Weekly</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const diff = change(r);
              return (
                <tr key={r.label} className={r.label === "Overall" ? "bg-slate-50 font-semibold" : ""}>
                  <td className="px-2 py-2 text-slate-900 sm:px-4">{r.label}</td>
                  {COMPARE_SERIES.map((s) => (
                    <td key={s.key} className="px-1.5 py-2 text-right tabular-nums text-slate-700 sm:px-3">
                      {r[s.key] == null ? (
                        "—"
                      ) : (
                        <>
                          {r[s.key]}
                          <span className="hidden sm:inline">%</span>
                        </>
                      )}
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums sm:px-4">
                    {diff == null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span className={diff >= 0 ? "text-emerald-700" : "text-rose-700"}>
                        {diff >= 0 ? "▲" : "▼"} {Math.abs(diff)}
                        <span className="hidden sm:inline"> pts</span>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Each bar is the average % across all tests of that type. &ldquo;Mid vs Weekly&rdquo; shows whether the Mid test
        went better (▲) or worse (▼) than the weekly tests, in percentage points (± on a phone).
      </p>
    </div>
  );
}

const PERFORMANCE_CONFIG = {
  performance: {
    title: "Weekly Performance Tests",
    subtitle: "Test performance across weeks (Week 1, 2, 3)",
    labels: ["Week 1", "Week 2", "Week 3"],
  },
  "pre-mid": {
    title: "Pre-Mid Tests (Monthly)",
    subtitle: "Test performance across months (Month 1, 2, 3)",
    labels: ["Month 1", "Month 2", "Month 3"],
  },
  mid: {
    title: "Mid Tests (in Six Months)",
    subtitle: "Test performance across mid tests (Mid 1, 2, 3)",
    labels: ["Mid 1", "Mid 2", "Mid 3"],
  },
};

export default function StudentPerformanceChart({ student }) {
  const [selectedTestType, setSelectedTestType] = useState("performance");

  const isCompare = selectedTestType === "compare";
  const config = isCompare ? COMPARE_CONFIG : PERFORMANCE_CONFIG[selectedTestType];

  const chartData = useMemo(() => {
    if (!student || !config || isCompare) return [];

    const filteredMarks = (Array.isArray(student.testMarks) ? student.testMarks : []).filter(
      (mark) => (mark?.testType || "performance") === selectedTestType
    );

    // Group by test and calculate performance
    const byTest = {};
    for (const mark of filteredMarks) {
      if (!mark || !mark.testId) continue;
      if (!byTest[mark.testId]) {
        byTest[mark.testId] = {
          testId: mark.testId,
          testNumber: mark.testNumber || 0,
          marks: [],
          created_at: mark.created_at,
        };
      }
      const percentage = mark.subjectPercentage ?? null;
      if (percentage != null) {
        byTest[mark.testId].marks.push(Number(percentage));
      }
    }

    // Sort by test number and create chart data
    const tests = Object.values(byTest)
      .sort((a, b) => a.testNumber - b.testNumber)
      .slice(0, 3);

    return config.labels.map((label, index) => {
      const test = tests[index];
      if (!test || !test.marks.length) {
        return {
          label,
          percentage: null,
          barValue: 0,
        };
      }

      const avg = test.marks.reduce((sum, val) => sum + val, 0) / test.marks.length;
      const rounded = Math.round(avg * 10) / 10;

      return {
        label,
        percentage: rounded,
        barValue: rounded,
      };
    });
  }, [student, selectedTestType, config, isCompare]);

  if (!student) return null;

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-6">
        <div className="mb-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{config.title}</h2>
            <p className="mt-1 text-sm text-slate-500">{config.subtitle}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[...Object.keys(PERFORMANCE_CONFIG), "compare"].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedTestType(key)}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                  selectedTestType === key
                    ? "bg-blue-600 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {key === "performance" ? "Weekly" : key === "pre-mid" ? "Monthly" : key === "mid" ? "Mid" : "Compare"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isCompare ? (
        <TestTypeComparison student={student} />
      ) : (
      <div className="h-72 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        {!chartData.length ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            No test data available for this student yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 24, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: "#64748B" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: "#64748B" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg">
                      <p className="font-semibold text-slate-900">{d.label}</p>
                      {d.percentage == null ? (
                        <p className="mt-1 text-slate-400">No percentage exists</p>
                      ) : (
                        <p className="mt-1 text-slate-700">{d.percentage}%</p>
                      )}
                    </div>
                  );
                }}
                cursor={{ fill: "#EFF6FF" }}
              />
              <Bar
                dataKey="barValue"
                radius={[6, 6, 0, 0]}
                animationDuration={800}
                animationEasing="ease-out"
              >
                {chartData.map((entry, i) => (
                  <Cell
                    key={i}
                    fill={entry.percentage == null ? "#E2E8F0" : "#3B82F6"}
                  />
                ))}
                <LabelList
                  dataKey="percentage"
                  position="top"
                  formatter={(value) =>
                    value == null ? "No percentage exists" : `${value}%`
                  }
                  style={{ fontSize: 11, fill: "#64748B" }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      )}
    </div>
  );
}
