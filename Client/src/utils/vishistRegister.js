// SATHEE VISHIST register and teaching diary (Progress and Analytics).

const pad = (n) => String(n).padStart(2, "0");
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const weekdayOf = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00`).getDay()];

/** Every date from `from` to `to`. */
export const datesBetween = (from, to) => {
  const out = [];
  for (let d = new Date(`${from}T00:00:00`); isoOf(d) <= to; d.setDate(d.getDate() + 1)) out.push(isoOf(d));
  return out;
};

const teacherKey = (name) => String(name || "").toLowerCase().replace(/[^a-z]/g, "");
export const topicKey = (topic) => String(topic || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const came = (s) => s.status !== "absent";

/**
 * vishists: [{ id, name, subject, availableDays, visitTime, created_at }]
 * sessions: visit records (vishistUserId, vishistName/teacherName, date, status, topicTaught...)
 * A day is "due" when it is one of the Vishist's visit days (from when they
 * were added, up to yesterday; today counts once it is recorded). Each cell: "came" | "absent" | "missing" (due, nobody
 * recorded it) | "" (not a visit day, nothing recorded).
 * Timetable teachers not added as a Vishist have no visit days: only what was
 * recorded shows, and no %.
 */
export const buildVishistRegister = ({ vishists, sessions, from, to, today }) => {
  const last = to < today ? to : today;
  const dates = datesBetween(from, to);
  const rows = new Map();
  const rowFor = (key, base) => {
    if (!rows.has(key)) rows.set(key, { ...base, byDate: new Map() });
    return rows.get(key);
  };
  for (const v of vishists) {
    rowFor(`u${v.id}`, {
      key: `u${v.id}`,
      name: v.name,
      subject: v.subject,
      visitDays: (v.availableDays || []).map((d) => String(d).toLowerCase()),
      visitTime: v.visitTime,
      joined: v.created_at ? isoOf(new Date(v.created_at)) : "",
      isVishist: true,
    });
  }
  for (const s of sessions) {
    const key = s.vishistUserId != null && rows.has(`u${s.vishistUserId}`) ? `u${s.vishistUserId}` : `t${teacherKey(s.teacherName || s.vishistName)}`;
    const row = rowFor(key, { key, name: s.teacherName || s.vishistName || "Teacher", subject: s.subject, visitDays: [], joined: "", isVishist: false });
    if (!row.byDate.has(s.date)) row.byDate.set(s.date, []);
    row.byDate.get(s.date).push(s);
  }

  const list = [...rows.values()].map((row) => {
    // Today's visit isn't due until the day is over (it may not have happened yet).
    const isDue = (d) => d <= last && d < today && row.visitDays.includes(weekdayOf(d)) && (!row.joined || d >= row.joined);
    const cells = Object.fromEntries(
      dates.map((d) => {
        const day = row.byDate.get(d) || [];
        // Came: approved by the admin, or still waiting for approval.
        if (day.some(came)) return [d, day.filter(came).every((s) => s.status === "approved") ? "came" : "pending"];
        if (day.length) return [d, "absent"];
        return [d, isDue(d) ? "missing" : ""];
      })
    );
    const dueDays = dates.filter(isDue);
    const cameDays = dates.filter((d) => cells[d] === "came" || cells[d] === "pending").length;
    const absentDays = dates.filter((d) => cells[d] === "absent").length;
    const missingDays = dates.filter((d) => cells[d] === "missing").length;
    const all = [...row.byDate.values()].flat();
    const held = all.filter(came);
    const cameOnDue = dueDays.filter((d) => cells[d] === "came" || cells[d] === "pending").length;
    const rated = held.filter((s) => Number(s.rating) >= 1);
    const ratingSum = rated.reduce((n, s) => n + Number(s.rating), 0);
    const avgRating = rated.length ? Math.round((ratingSum / rated.length) * 10) / 10 : null;
    let missedInARow = 0;
    for (let i = dueDays.length - 1; i >= 0 && cells[dueDays[i]] !== "came" && cells[dueDays[i]] !== "pending"; i -= 1) missedInARow += 1;
    return {
      ...row,
      cells,
      due: dueDays.length,
      cameDays,
      absentDays,
      missingDays,
      sessions: held.length,
      topicsMissing: held.filter((s) => !String(s.topicTaught || "").trim()).length,
      cameOnDue,
      avgRating,
      ratedSessions: rated.length,
      ratingSum,
      lowRatings: rated.filter((s) => Number(s.rating) <= 2).length,
      pct: dueDays.length ? Math.round((cameOnDue / dueDays.length) * 100) : null,
      missedInARow,
    };
  });
  list.sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101) || String(a.name).localeCompare(String(b.name)));

  const totals = {
    held: list.reduce((n, r) => n + r.sessions, 0),
    absent: list.reduce((n, r) => n + r.absentDays, 0),
    missing: list.reduce((n, r) => n + r.missingDays, 0),
    topicsMissing: list.reduce((n, r) => n + r.topicsMissing, 0),
    due: list.reduce((n, r) => n + r.due, 0),
    cameDue: list.reduce((n, r) => n + r.cameOnDue, 0),
    rated: list.reduce((n, r) => n + r.ratedSessions, 0),
    lowRatings: list.reduce((n, r) => n + r.lowRatings, 0),
  };
  const ratingSum = list.reduce((n, r) => n + r.ratingSum, 0);
  totals.avgRating = totals.rated ? Math.round((ratingSum / totals.rated) * 10) / 10 : null;
  totals.pct = totals.due ? Math.round((totals.cameDue / totals.due) * 100) : null;
  return { rows: list, dates, totals };
};

/**
 * Sessions that took place, newest first, each marked `repeatOf` (date) when
 * the same topic was already taught in that subject earlier in the list.
 */
export const diaryEntries = (sessions) => {
  const held = sessions.filter(came).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.timeSlot || "").localeCompare(String(b.timeSlot || "")));
  const seen = new Map();
  const out = held.map((s) => {
    const key = `${topicKey(s.subject)}|${topicKey(s.topicTaught)}`;
    const repeatOf = topicKey(s.topicTaught) && seen.has(key) ? seen.get(key) : null;
    if (topicKey(s.topicTaught) && !seen.has(key)) seen.set(key, s.date);
    return { ...s, repeatOf };
  });
  return out.reverse();
};
