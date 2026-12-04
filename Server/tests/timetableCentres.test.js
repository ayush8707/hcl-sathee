const assert = require("assert");
const path = require("path");

const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
// The centres list in the database: only the HCL states and Barmer.
stub("Models/Centre", { findAll: async () => ["HCL RAJASTHAN", "HCL JHARKHAND", "HCL MADHYA PRADESH", "SATHEE BARMER"].map((name) => ({ name })) });
const saved = [];
stub("Models/Timetable", { upsert: async (t) => (saved.push(t.centre), t), findByCentreKey: async () => null });
stub("Models/Schedule", { upsert: async (s) => (saved.push(`schedule:${s.centre}`), s), findByCentreKey: async () => null });

const Timetable = require("../src/Controllers/TimetableController");
const Schedule = require("../src/Controllers/ScheduleController");

const call = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; },
    };
    Promise.resolve(handler({ query: {}, params: {}, ...req }, res)).catch(reject);
  });
const grid = { kind: "grid", days: ["Monday"], slots: [{ time: "8 – 9 AM", cells: ["Maths"] }] };
const mitra = (centre) => ({ id: 7, role: "SATHEE MITRA", centre });

(async () => {
  // The case from Barmer: the SATHEE MITRA saves their own timetable.
  let r = await call(Timetable.saveTimetable, { user: mitra("SATHEE BARMER"), body: { centre: "SATHEE BARMER", ...grid } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  // A SATHEE Kendra that isn't in the centres list yet, and an HCL state.
  r = await call(Timetable.saveTimetable, { user: mitra("SATHEE ERODE II"), body: { centre: "SATHEE ERODE II", ...grid } });
  assert.strictEqual(r.status, 200);
  r = await call(Timetable.saveTimetable, { user: mitra("HCL JHARKHAND"), body: { centre: "HCL SATHEE JHARKHAND", ...grid } });
  assert.strictEqual(r.status, 200);
  // Teaching schedule too.
  r = await call(Schedule.saveSchedule, { user: mitra("SATHEE DEHRADUN"), body: { centre: "SATHEE DEHRADUN", rows: [] } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  // Still refused: a made-up centre, and another Kendra's timetable.
  r = await call(Timetable.saveTimetable, { user: { id: 1, role: "ADMIN" }, body: { centre: "NOWHERE", ...grid } });
  assert.strictEqual(r.status, 400);
  r = await call(Timetable.saveTimetable, { user: mitra("SATHEE BARMER"), body: { centre: "HCL RAJASTHAN", ...grid } });
  assert.strictEqual(r.status, 403);
  r = await call(Timetable.saveTimetable, { user: mitra("SATHEE ERODE I"), body: { centre: "SATHEE ERODE II", ...grid } });
  assert.strictEqual(r.status, 403);
  assert.deepStrictEqual(saved, ["SATHEE BARMER", "SATHEE ERODE II", "HCL SATHEE JHARKHAND", "schedule:SATHEE DEHRADUN"]);
  console.log("timetable centre tests passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
