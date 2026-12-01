const assert = require("assert");
const { dueVisits, visitDateProblem, weekdayOf, indiaDate } = require("../src/Utils/vishistVisits");
const { isVishistUser, isSatheeVishistRole, isPortalViewerRole, isSatheeMitraRole } = require("../src/Utils/centreMatch");

// Friday 27 Nov 2026, 10:00 in India.
const now = new Date("2026-11-27T04:30:00Z");
assert.strictEqual(indiaDate(now), "2026-11-27");
assert.strictEqual(weekdayOf("2026-11-27"), "Friday");
assert.strictEqual(weekdayOf("2026-11-21"), "Saturday");

assert.strictEqual(visitDateProblem("2026-11-27", now), null);
assert.strictEqual(visitDateProblem("2026-11-21", now), null); // 6 days ago: still allowed
assert.match(visitDateProblem("2026-11-20", now), /last 7 days/);
assert.match(visitDateProblem("2026-11-28", now), /future/);
assert.match(visitDateProblem("27-11-2026", now), /valid/);
assert.match(visitDateProblem("", now), /valid/);

const vishists = [
  { id: 1, name: "Mr. Sharma", subject: "Physics", availableDays: ["Friday"], created_at: "2026-10-01T00:00:00Z" },
  { id: 2, name: "Ms. Rao", subject: null, availableDays: ["Tuesday", "Saturday"], created_at: "2026-10-01T00:00:00Z" },
  // Added on Wednesday: last Saturday's visit is before they joined.
  { id: 3, name: "New", subject: "Maths", availableDays: ["Saturday", "Friday"], created_at: "2026-11-25T06:00:00Z" },
];
const due = dueVisits({ vishists, records: [{ vishistUserId: 2, date: "2026-11-24" }], now });
assert.deepStrictEqual(
  due.map((d) => `${d.name}|${d.date}|${d.weekday}|${d.isToday}`),
  [
    "Mr. Sharma|2026-11-27|Friday|true",
    "New|2026-11-27|Friday|true",
    "Ms. Rao|2026-11-21|Saturday|false",
  ]
);
assert.strictEqual(due[0].subject, "Physics");
// Once answered, it disappears.
assert.strictEqual(
  dueVisits({ vishists, records: [{ vishistUserId: 1, date: "2026-11-27" }], now }).some((d) => d.vishistUserId === 1),
  false
);

// Roles: a SATHEE Vishist is its own role, never a portal user.
assert.strictEqual(isSatheeVishistRole("SATHEE VISHIST"), true);
assert.strictEqual(isSatheeVishistRole("Sathee  Vishist"), true);
assert.strictEqual(isSatheeMitraRole("SATHEE VISHIST"), false);
assert.strictEqual(isPortalViewerRole("SATHEE VISHIST"), false);
assert.strictEqual(isVishistUser({ role: "SATHEE VISHIST" }), true);
// Vishists added before the role existed still count.
assert.strictEqual(isVishistUser({ role: "SATHEE MITRA", isVishist: true }), true);
assert.strictEqual(isVishistUser({ role: "SATHEE MITRA", is_vishist: true }), true);
assert.strictEqual(isVishistUser({ role: "SATHEE MITRA", isVishist: false }), false);

console.log("vishist visit tests passed");

// Visit times (e.g. MP: Mon–Wed 4:45–5:45 PM).
const { normalizeVisitTime, formatVisitTime } = require("../src/Utils/visitTime");
assert.strictEqual(normalizeVisitTime("16:45-17:45"), "16:45-17:45");
assert.strictEqual(normalizeVisitTime("4:45 PM – 5:45 PM"), "16:45-17:45");
assert.strictEqual(normalizeVisitTime("4:45 - 5:45 PM"), "16:45-17:45");
assert.strictEqual(normalizeVisitTime("11:30 AM to 12:30 PM"), "11:30-12:30");
assert.strictEqual(normalizeVisitTime(""), "");
assert.strictEqual(normalizeVisitTime(null), "");
assert.strictEqual(normalizeVisitTime("17:45-16:45"), null); // ends before it starts
assert.strictEqual(normalizeVisitTime("teatime"), null);
assert.strictEqual(formatVisitTime("16:45-17:45"), "4:45 – 5:45 PM");
assert.strictEqual(formatVisitTime("11:30-12:30"), "11:30 AM – 12:30 PM");
assert.strictEqual(formatVisitTime(""), "");

// Monday 30 Nov 2026. Swagata comes 4:45–5:45 PM, Mohini 5:45–6:45 PM.
const mp = [
  { id: 11, name: "Swagata Jan", availableDays: ["Monday", "Tuesday", "Wednesday"], visitTime: "16:45-17:45" },
  { id: 12, name: "Mohini Choudhary", availableDays: ["Monday", "Tuesday", "Wednesday"], visitTime: "17:45-18:45" },
  { id: 13, name: "No time", availableDays: ["Monday"] },
];
const at = (ist) => new Date(`2026-11-30T${ist}:00+05:30`);
const todayNames = (ist) =>
  dueVisits({ vishists: mp, records: [], now: at(ist) }).filter((d) => d.isToday).map((d) => d.name);
assert.deepStrictEqual(todayNames("10:00"), ["No time"]); // before any slot
assert.deepStrictEqual(todayNames("16:50"), ["Swagata Jan", "No time"]);
assert.deepStrictEqual(todayNames("19:00"), ["Swagata Jan", "Mohini Choudhary", "No time"]);
const swagata = dueVisits({ vishists: mp, records: [], now: at("17:00") }).find((d) => d.name === "Swagata Jan");
assert.strictEqual(swagata.timeSlot, "4:45 – 5:45 PM");
// Past days are asked about whatever the time.
const earlyTuesday = dueVisits({ vishists: mp, records: [], now: new Date("2026-12-01T09:00:00+05:30") });
assert.deepStrictEqual(
  earlyTuesday.filter((d) => d.date === "2026-11-30").map((d) => d.name),
  ["Swagata Jan", "Mohini Choudhary", "No time"]
);
console.log("vishist visit time tests passed");

// A teacher with no fixed days (days come from the timetable) never gets the weekly card.
assert.deepStrictEqual(dueVisits({ vishists: [{ id: 20, name: "Kiran", availableDays: [] }], records: [], now }), []);
console.log("vishist no-fixed-days test passed");
