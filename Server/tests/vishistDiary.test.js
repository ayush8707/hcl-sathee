const assert = require("assert");
const path = require("path");
const D = require("../src/Utils/vishistDiary");

assert.strictEqual(D.startMinutes("3:00 – 4:00 PM"), 15 * 60);
assert.strictEqual(D.startMinutes("10:30 AM"), 10 * 60 + 30);
assert.strictEqual(D.startMinutes("15:00"), 15 * 60);
assert.strictEqual(D.startMinutes("4:45-5:45 PM"), 16 * 60 + 45);
assert.ok(D.sameSubject("Batch: Physics", "physics"));
assert.ok(D.sameSubject("SSC/RRB-Maths", "Maths"));
assert.ok(!D.sameSubject("Chemistry", "Physics"));
// A topic that only repeats the chapter or subject name is too vague.
assert.ok(D.vagueTopic({ topicTaught: "Sound", chapter: "sound " }));
assert.ok(D.vagueTopic({ topicTaught: "Monthly class test", chapter: "Monthly Class Test" }));
assert.ok(D.vagueTopic({ topicTaught: "Physics", chapter: "", subject: "Physics" }));
assert.ok(D.vagueTopic({ topicTaught: "biology", subject: "Batch: Biology" }));
assert.ok(!D.vagueTopic({ topicTaught: "Echo and speed of sound", chapter: "Sound", subject: "Physics" }));
assert.ok(!D.vagueTopic({ topicTaught: "Doubt clearing and PYQ", chapter: "Structure of atom", subject: "Chemistry" }));
assert.strictEqual(D.parseRating("5"), 5);
assert.strictEqual(D.parseRating(0), null);
assert.ok(D.badRating({ rating: "9" }) && !D.badRating({ rating: "" }) && !D.badRating({}));

// Students present: same day + subject (+ same start time when known).
const classes = [
  { date: "2026-12-22", subject: "Physics", time: "3:00 PM", studentId: 1, status: "present" },
  { date: "2026-12-22", subject: "Physics", time: "3:00 PM", studentId: 2, status: "present" },
  { date: "2026-12-22", subject: "Physics", time: "3:00 PM", studentId: 3, status: "absent" },
  { date: "2026-12-22", subject: "Physics", time: "5:00 PM", studentId: 4, status: "present" },
  { date: "2026-12-22", subject: "Chemistry", time: "3:00 PM", studentId: 5, status: "present" },
];
const out = D.attachStudentsPresent(
  [
    { id: 1, date: "2026-12-22", subject: "Physics", timeSlot: "3:00 – 4:00 PM", status: "pending" },
    { id: 2, date: "2026-12-22", subject: "Physics", timeSlot: null, status: "approved" }, // no time: whole day
    { id: 3, date: "2026-12-22", subject: "Biology", status: "pending" }, // no class taken
    { id: 4, date: "2026-12-22", subject: "Physics", status: "absent" },
  ],
  classes
);
assert.deepStrictEqual(out.map((s) => s.studentsPresent), [2, 3, null, null]);

// Controller: fill in a topic later; register access.
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const { indiaDate } = require("../src/Utils/vishistVisits");
const today = indiaDate();
const rec = { 1: { id: 1, centre: "SATHEE BARMER", date: today, status: "pending" }, 2: { id: 2, centre: "SATHEE BARMER", date: indiaDate(new Date(), 10), status: "pending" }, 3: { id: 3, centre: "SATHEE BARMER", date: today, status: "absent" }, 4: { id: 4, centre: "HCL JHARKHAND", date: today, status: "pending" } };
const saved = [];
let askedCentre;
stub("Models/VishistAttendance", {
  findById: async (id) => rec[id] || null,
  updateDiary: async (id, d) => (saved.push([id, d]), { ...rec[id], ...d }),
  findByDateRange: async (from, to, centre) => ((askedCentre = centre), [{ id: 9, date: from, subject: "Physics", status: "pending", centre: "SATHEE BARMER" }]),
});
stub("Models/DailySubjectAttendance", { findByDateRange: async (from) => [{ date: from, subject: "Physics", studentId: 1, status: "present" }] });
stub("Models/User", { findVishists: async () => [{ id: 7, name: "Sharma Sir", centre: "SATHEE BARMER", availableDays: ["Monday"], subject: "Physics" }, { id: 8, name: "Jh Sir", centre: "HCL JHARKHAND", availableDays: [] }] });
const C = require("../src/Controllers/VishistAttendanceController");
const call = (handler, req) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
  Promise.resolve(handler({ query: {}, params: {}, body: {}, ...req }, res)).catch(reject);
});
const mitra = { id: 3, role: "SATHEE MITRA", centre: "SATHEE BARMER" };
(async () => {
  let r = await call(C.updateVishistDiary, { user: mitra, params: { id: 1 }, body: { topicTaught: "Optics – reflection", homework: "Ex 9.1" } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(saved[0], [1, { topicTaught: "Optics – reflection", chapter: "", homework: "Ex 9.1", rating: null, feedback: "" }]);
  // Feedback: 1-5 with a comment; anything else refused.
  r = await call(C.updateVishistDiary, { user: mitra, params: { id: 1 }, body: { topicTaught: "Optics", rating: "4", feedback: "Most students followed" } });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual([saved[1][1].rating, saved[1][1].feedback], [4, "Most students followed"]);
  assert.strictEqual((await call(C.updateVishistDiary, { user: mitra, params: { id: 1 }, body: { topicTaught: "Optics", rating: 7 } })).status, 400);
  assert.strictEqual((await call(C.updateVishistDiary, { user: mitra, params: { id: 1 }, body: { topicTaught: "x" } })).status, 400);
  assert.strictEqual((await call(C.updateVishistDiary, { user: mitra, params: { id: 2 }, body: { topicTaught: "Optics" } })).status, 400); // too old
  assert.strictEqual((await call(C.updateVishistDiary, { user: { role: "ADMIN" }, params: { id: 2 }, body: { topicTaught: "Optics" } })).status, 200); // admin: any
  assert.strictEqual((await call(C.updateVishistDiary, { user: mitra, params: { id: 3 }, body: { topicTaught: "Optics" } })).status, 400); // didn't come
  assert.strictEqual((await call(C.updateVishistDiary, { user: mitra, params: { id: 4 }, body: { topicTaught: "Optics" } })).status, 403); // other Kendra
  // Register: a SATHEE MITRA only gets their Kendra; the admin may ask for all.
  r = await call(C.getVishistRegister, { user: mitra, query: { from: "2026-12-01", to: "2026-12-28", centre: "all" } });
  assert.strictEqual(askedCentre, "SATHEE BARMER");
  assert.deepStrictEqual(r.body.vishists.map((v) => v.name), ["Sharma Sir"]);
  assert.strictEqual(r.body.sessions[0].studentsPresent, 1);
  r = await call(C.getVishistRegister, { user: { role: "ADMIN" }, query: { from: "2026-12-01", to: "2026-12-28", centre: "all" } });
  assert.strictEqual(askedCentre, null); assert.strictEqual(r.body.vishists.length, 2);
  assert.strictEqual((await call(C.getVishistRegister, { user: mitra, query: { from: "2026-09-01", to: "2026-12-28" } })).status, 400);
  console.log("vishist diary tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
