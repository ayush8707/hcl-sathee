import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { fetchAttendanceDetail } from "../../services/dailySubjectAttendance";

const DAYS = 14;

const localDate = (value) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const niceDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const daysBetween = (from, to) => Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000);

/**
 * Admin attendance page: classes whose attendance was saved after the day
 * of the class (a SATHEE MITRA may mark a forgotten class up to 2 days late).
 */
export default function LateClassesNote({ portalName }) {
  const [late, setLate] = useState([]);

  useEffect(() => {
    let active = true;
    const to = new Date();
    const from = new Date(to);
    from.setDate(to.getDate() - (DAYS - 1));
    fetchAttendanceDetail({ from: localDate(from), to: localDate(to), centre: portalName })
      .then((records) => {
        if (!active) return;
        const classes = new Map();
        for (const r of records) {
          if (!r.created_at || !r.date) continue;
          const markedOn = localDate(r.created_at);
          if (markedOn <= r.date) continue;
          const key = `${r.date}|${r.subject}|${r.time || ""}`;
          if (!classes.has(key)) classes.set(key, { date: r.date, subject: r.subject, time: r.time, markedOn, students: 0 });
          classes.get(key).students += 1;
        }
        setLate([...classes.values()].sort((a, b) => b.date.localeCompare(a.date)));
      })
      .catch(() => active && setLate([]));
    return () => {
      active = false;
    };
  }, [portalName]);

  if (!late.length) return null;

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <Clock size={16} /> Classes marked late (last {DAYS} days)
      </h3>
      <ul className="mt-2 space-y-1 text-sm text-amber-900">
        {late.slice(0, 8).map((c) => {
          const days = daysBetween(c.date, c.markedOn);
          return (
            <li key={`${c.date}|${c.subject}|${c.time}`}>
              <strong>{c.subject}</strong>
              {c.time ? ` (${c.time})` : ""} · class of {niceDate(c.date)}, marked on {niceDate(c.markedOn)}{" "}
              <span className="font-semibold">
                ({days} day{days === 1 ? "" : "s"} late)
              </span>{" "}
              · {c.students} student{c.students === 1 ? "" : "s"}
            </li>
          );
        })}
        {late.length > 8 ? <li className="text-amber-800">…and {late.length - 8} more</li> : null}
      </ul>
    </section>
  );
}
