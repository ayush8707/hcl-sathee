const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const { indiaDate } = require("../src/Utils/attendanceDates");
stub("Models/Student", { findByIds: async (ids) => ids.map((id) => ({ id, name: "S", centre: "HCL RAJASTHAN", subjects: ["Physics"] })) });
stub("Models/DailySubjectAttendance", { upsert: async (r) => r });
stub("Utils/recomputeSubjectAttendance", { recomputeSubjectAttendance: async () => ({}) });
const saves = [];
stub("Models/MitraAttendance", { findOpenCheckout: async () => null, upsertCheckIn: async (r) => (saves.push(r), { ...r }) });
stub("Models/User", { findById: async () => ({ id: 7, name: "Asha", email: "a@x", centre: "HCL UTTAR PRADESH" }) });
const { saveDailySubjectAttendance } = require("../src/Controllers/StudentPerformanceController");
const { uploadMitraAttendancePhoto, uploadMitraPhoto, upload } = require("../src/Controllers/MitraAttendanceController");
const uploadHandler = uploadMitraAttendancePhoto || uploadMitraPhoto || upload;
const call = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(handler(req, res, reject)).catch(reject);
  });
const mitra = { id: 7, role: "SATHEE MITRA", centre: "HCL RAJASTHAN" };
const classBody = (date) => ({ date, subject: "Physics", records: [{ studentId: 1, status: "present" }] });

(async () => {
  // Class attendance: SATHEE MITRA today / 2 days late yes, 3 days no; admin any day.
  assert.strictEqual((await call(saveDailySubjectAttendance, { user: mitra, body: classBody(indiaDate(new Date(), 0)) })).body.savedCount, 1);
  assert.strictEqual((await call(saveDailySubjectAttendance, { user: mitra, body: classBody(indiaDate(new Date(), 2)) })).body.savedCount, 1);
  const old = await call(saveDailySubjectAttendance, { user: mitra, body: classBody(indiaDate(new Date(), 3)) });
  assert.strictEqual(old.status, 400);
  assert.match(old.body.message, /last 2 days/);
  assert.strictEqual((await call(saveDailySubjectAttendance, { user: { role: "ADMIN" }, body: classBody(indiaDate(new Date(), 10)) })).body.savedCount, 1);

  // Check-in: other days refused; an offline selfie keeps its time and notes when it arrived.
  assert.ok(uploadHandler, "upload handler found");
  const file = { buffer: Buffer.from("x"), originalname: "a.jpg", mimetype: "image/jpeg" };
  let r = await call(uploadHandler, { user: mitra, file, body: { date: indiaDate(new Date(), 1), type: "arrival" } });
  assert.strictEqual(r.status, 400);
  r = await call(uploadHandler, { user: mitra, file, body: { date: indiaDate(), type: "arrival" } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(saves.at(-1).sentAt, null);
  const takenAt = new Date(Date.now() - 40 * 60 * 1000);
  r = await call(uploadHandler, {
    user: mitra,
    file,
    body: { date: indiaDate(takenAt), type: "departure", capturedAt: takenAt.toISOString() },
  });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(saves.at(-1).time.toISOString(), takenAt.toISOString());
  assert.ok(saves.at(-1).sentAt instanceof Date);
  console.log("attendance date endpoint tests passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
