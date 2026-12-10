const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const { indiaDate } = require("../src/Utils/attendanceDates");
// Student 1 is JEE (no Biology), student 2 is NEET.
const students = {
  1: { id: 1, name: "Jeet", course: "JEE", centre: "HCL JHARKHAND", subjects: ["Physics", "Chemistry", "Mathematics"] },
  2: { id: 2, name: "Neha", course: "NEET", centre: "HCL JHARKHAND", subjects: ["Physics", "Chemistry", "Biology"] },
};
const saved = [];
const recomputed = [];
stub("Models/Student", { findByIds: async (ids) => ids.map((id) => students[id]) });
stub("Models/DailySubjectAttendance", { upsert: async (r) => (saved.push(r), r) });
stub("Utils/recomputeSubjectAttendance", { recomputeSubjectAttendance: async (id, subject) => (recomputed.push(`${id}:${subject}`), {}) });
const { saveDailySubjectAttendance } = require("../src/Controllers/StudentPerformanceController");
const call = (req) =>
  new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(saveDailySubjectAttendance(req, res, reject)).catch(reject);
  });
const mitra = { id: 7, role: "SATHEE MITRA", centre: "HCL JHARKHAND" };

(async () => {
  // "Biology (JEE+NEET)": NEET student under Biology, JEE student as a batch student.
  const r = await call({
    user: mitra,
    body: {
      date: indiaDate(), subject: "Biology", time: "3:00 – 5:00 PM", course: "NEET",
      records: [{ studentId: 2, status: "present" }, { studentId: 1, status: "present", subject: "Batch: Biology" }],
    },
  });
  assert.strictEqual(r.body.savedCount, 2, JSON.stringify(r.body));
  assert.deepStrictEqual(saved.map((s) => s.subject), ["Biology", "Batch: Biology"]);
  // Only the NEET student's Biology % is recomputed; the JEE student's subjects are untouched.
  assert.deepStrictEqual(recomputed, ["2:Biology"]);
  // A wrong subject is still refused (not this class's batch subject).
  const bad = await call({
    user: mitra,
    body: { date: indiaDate(), subject: "Biology", time: "3", records: [{ studentId: 1, status: "present", subject: "Batch: Chemistry" }] },
  });
  assert.strictEqual(bad.body.savedCount, 0);
  assert.match(JSON.stringify(bad.body.errors), /not enrolled/);
  console.log("batch class tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
