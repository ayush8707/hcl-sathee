const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const students = { 1: { id: 1, name: "Ravi", course: "SSC", centre: "HCL RAJASTHAN" }, 2: { id: 2, name: "Neha", course: "NEET", centre: "SATHEE BARMER" } };
stub("Models/Student", { findByIds: async (ids) => ids.map((id) => students[id]).filter(Boolean) });
stub("Models/DailySubjectAttendance", {
  findByStudentId: async (id) =>
    [
      { id: 11, studentId: 1, date: "2026-12-01", time: "10:30", subject: "Reasoning Ability", status: "present", topic: "Series", course: "SSC", photoUrl: "x" },
      { id: 12, studentId: 1, date: "2026-12-02", time: "10:30", subject: "Quantitative Aptitude", status: "absent", topic: null, course: "SSC" },
      { id: 13, studentId: 1, date: "2026-11-20", time: "9", subject: "English Language", status: "present", course: "SSC" },
    ].filter((r) => r.studentId === Number(id)),
});
const { getStudentAttendanceHistory } = require("../src/Controllers/StudentPerformanceController");
const call = (req) =>
  new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(getStudentAttendanceHistory({ query: {}, ...req }, res, reject)).catch(reject);
  });
(async () => {
  // Admin: December only, newest first.
  let r = await call({ user: { role: "ADMIN" }, params: { studentId: "1" }, query: { from: "2026-12-01", to: "2026-12-31" } });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.body.records.map((x) => `${x.date}:${x.status}`), ["2026-12-02:absent", "2026-12-01:present"]);
  assert.ok(!("photoUrl" in r.body.records[0]));
  // SATHEE MITRA of the same centre: allowed; of another centre: refused.
  r = await call({ user: { role: "SATHEE MITRA", centre: "HCL RAJASTHAN" }, params: { studentId: "1" } });
  assert.strictEqual(r.body.records.length, 3);
  r = await call({ user: { role: "SATHEE MITRA", centre: "HCL RAJASTHAN" }, params: { studentId: "2" } });
  assert.strictEqual(r.status, 403);
  r = await call({ user: { role: "ADMIN" }, params: { studentId: "99" } });
  assert.strictEqual(r.status, 404);
  console.log("attendance history tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
