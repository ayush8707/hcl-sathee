const { getCanonicalCentreKey } = require("./centreMatch");

/**
 * Student presence per centre per day, from class attendance records.
 * A student counts once a day: present if marked present in at least one
 * class that day, absent if marked only absent. Days nobody took attendance
 * have no row.
 *
 * @returns {{ date: string, centreKey: string, centre: string, present: number, absent: number, marked: number }[]}
 */
const summariseDailyPresence = (records = []) => {
  const days = new Map(); // `${key}|${date}` -> { date, centreKey, names, students: Map(id -> present) }
  for (const record of records) {
    if (!record?.date || record.studentId == null) continue;
    const centreKey = getCanonicalCentreKey(record.centre) || "UNKNOWN";
    const id = `${centreKey}|${record.date}`;
    if (!days.has(id)) days.set(id, { date: record.date, centreKey, names: new Map(), students: new Map() });
    const day = days.get(id);
    const name = String(record.centre || "").trim();
    if (name) day.names.set(name, (day.names.get(name) || 0) + 1);
    const student = String(record.studentId);
    day.students.set(student, day.students.get(student) === true || record.status === "present");
  }

  return [...days.values()]
    .map((day) => {
      const statuses = [...day.students.values()];
      const present = statuses.filter(Boolean).length;
      // The centre's most-used spelling names it.
      const centre = [...day.names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || day.centreKey;
      return { date: day.date, centreKey: day.centreKey, centre, present, absent: statuses.length - present, marked: statuses.length };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.centreKey.localeCompare(b.centreKey));
};

module.exports = { summariseDailyPresence };
