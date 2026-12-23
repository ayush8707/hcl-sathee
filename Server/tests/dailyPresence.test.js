const assert = require("assert");
const path = require("path");
const { summariseDailyPresence } = require("../src/Utils/dailyPresence");

const r = (studentId, date, status, centre = "SATHEE BARMER") => ({ studentId, date, status, centre });
const days = summariseDailyPresence([
  r(1, "2026-12-01", "absent"), r(1, "2026-12-01", "present"), // present in one class -> present
  r(2, "2026-12-01", "absent"), r(2, "2026-12-01", "absent"),  // absent in all -> absent
  r(3, "2026-12-01", "present", "Barmer"),                     // other spelling, same centre
  r(4, "2026-12-01", "present", "HCL JHARKHAND"),
  r(1, "2026-12-02", "absent"),
]);
assert.deepStrictEqual(
  days.map((d) => [d.date, d.centreKey, d.present, d.absent]),
  [["2026-12-01", "HCLJHARKHAND", 1, 0], ["2026-12-01", "SATHEEBARMER", 2, 1], ["2026-12-02", "SATHEEBARMER", 0, 1]]
);
assert.strictEqual(days[1].centre, "SATHEE BARMER");

// Controller: admin "all" sees every centre; a partner only their own.
const file = require.resolve(path.join(__dirname, "..", "src", "Models", "DailySubjectAttendance"));
let askedCentre;
require.cache[file] = { id: file, filename: file, loaded: true, exports: {
  findByDateRange: async (from, to, centre) => { askedCentre = centre; return [r(1, from, "present")]; },
} };
const { getDailyPresence } = require("../src/Controllers/StudentPerformanceController");
const call = (query, user) => new Promise((resolve) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ code: this.statusCode, body: b }); } };
  getDailyPresence({ query, user }, res, (e) => resolve({ error: e }));
});
(async () => {
  let out = await call({ from: "2026-12-01", to: "2026-12-14", centre: "all" }, { role: "ADMIN" });
  assert.strictEqual(out.code, 200); assert.strictEqual(askedCentre, null); assert.strictEqual(out.body.days.length, 1);
  out = await call({ from: "2026-12-01", to: "2026-12-14", centre: "all" }, { role: "HCL PARTNER", centre: "HCL JHARKHAND" });
  assert.strictEqual(askedCentre, "HCL JHARKHAND");
  out = await call({ from: "2026-01-01", to: "2026-12-14" }, { role: "ADMIN" });
  assert.strictEqual(out.code, 400);
  console.log("daily presence tests passed");
})().catch((e) => { console.error(e); process.exit(1); });

// Student register: one row per student-day, present if present in any class.
{
  const { summariseStudentDays } = require("../src/Utils/dailyPresence");
  const rows = summariseStudentDays([
    { studentId: 1, date: "2026-12-01", status: "absent" }, { studentId: 1, date: "2026-12-01", status: "present" },
    { studentId: 2, date: "2026-12-01", status: "absent" }, { studentId: 1, date: "2026-12-02", status: "absent" },
  ]);
  assert.deepStrictEqual(rows, [
    { studentId: "1", date: "2026-12-01", present: true },
    { studentId: "2", date: "2026-12-01", present: false },
    { studentId: "1", date: "2026-12-02", present: false },
  ]);
  console.log("student days tests passed");
}
