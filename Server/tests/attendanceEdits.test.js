const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const { indiaDate } = require("../src/Utils/attendanceDates");
const today = indiaDate();
const students = {
  1: { id: 1, name: "Hawa", centre: "SATHEE BARMER", subjects: ["Reasoning Ability"] },
  2: { id: 2, name: "Guddi", centre: "SATHEE BARMER", subjects: ["Reasoning Ability"] },
  3: { id: 3, name: "Devi", centre: "SATHEE BARMER", subjects: ["Reasoning Ability"] },
};
let stored = []; // what's in the table
const edits = [];
stub("Models/Student", { findByIds: async (ids) => ids.map((id) => students[id]) });
stub("Models/DailySubjectAttendance", {
  findByDateRange: async () => stored.map((r) => ({ ...r })),
  upsert: async (r) => {
    stored = stored.filter((x) => !(x.studentId === r.studentId && x.subject === r.subject && x.time === r.time));
    stored.push(r);
    return r;
  },
});
stub("Models/AttendanceEdit", { create: async (e) => (edits.push(e), { id: edits.length, ...e }), findByRange: async () => edits });
stub("Models/User", { findById: async () => ({ name: "Asha" }) });
stub("Utils/recomputeSubjectAttendance", { recomputeSubjectAttendance: async () => ({}) });
const C = require("../src/Controllers/StudentPerformanceController");
const call = (handler, req) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
  Promise.resolve(handler({ query: {}, params: {}, ...req }, res, reject)).catch(reject);
});
const mitra = { id: 7, role: "SATHEE MITRA", centre: "SATHEE BARMER" };
const body = (marks, date = today) => ({
  date, subject: "Reasoning Ability", time: "10:00 – 11:00 AM", centre: "SATHEE BARMER",
  records: Object.entries(marks).map(([id, status]) => ({ studentId: Number(id), status })),
});
(async () => {
  // Saved by mistake: everyone present. First save: nothing to record.
  let r = await call(C.saveDailySubjectAttendance, { user: mitra, body: body({ 1: "present", 2: "present", 3: "present" }) });
  assert.strictEqual(r.body.savedCount, 3); assert.strictEqual(r.body.changed, 0); assert.strictEqual(edits.length, 0);
  // Corrected: Hawa and Devi were absent.
  r = await call(C.saveDailySubjectAttendance, { user: mitra, body: body({ 1: "absent", 2: "present", 3: "absent" }) });
  assert.strictEqual(r.body.changed, 2);
  assert.strictEqual(edits.length, 1);
  assert.deepStrictEqual(edits[0].changes.map((c) => [c.name, c.from, c.to]), [["Hawa", "present", "absent"], ["Devi", "present", "absent"]]);
  assert.deepStrictEqual([edits[0].editedByName, edits[0].centre, edits[0].date], ["Asha", "SATHEE BARMER", today]);
  // Saving the same marks again: no new change record.
  r = await call(C.saveDailySubjectAttendance, { user: mitra, body: body({ 1: "absent", 2: "present", 3: "absent" }) });
  assert.strictEqual(r.body.changed, 0); assert.strictEqual(edits.length, 1);
  // Older than 2 days: the SATHEE MITRA can't change it.
  r = await call(C.saveDailySubjectAttendance, { user: mitra, body: body({ 1: "present" }, indiaDate(new Date(), 5)) });
  assert.strictEqual(r.status, 400);
  // The admin sees the changes.
  r = await call(C.getAttendanceEdits, { user: { role: "ADMIN" }, query: { from: today, to: today, centre: "SATHEE BARMER" } });
  assert.strictEqual(r.body.edits.length, 1);
  console.log("attendance edit tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
