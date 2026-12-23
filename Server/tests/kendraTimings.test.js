const assert = require("assert");
const path = require("path");
const T = require("../src/Utils/kendraTimings");

// 17:30 IST = 12:00 UTC.
const ist = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return new Date(Date.UTC(2026, 11, 22, h, m) - 330 * 60000); };
const raj = T.timingFor("HCL SATHEE RAJASTHAN");
assert.deepStrictEqual([raj.openTime, raj.closeTime], ["10:00", "17:30"]);
assert.strictEqual(T.timingFor("SATHEE BARMER").openTime, "08:00");
assert.strictEqual(T.timingFor("HCL UTTAR PRADESH"), null);
// Saved timing wins over the default.
assert.strictEqual(T.timingFor("SATHEE BARMER", [{ centreKey: "SATHEEBARMER", openTime: "09:00", closeTime: "16:00" }]).closeTime, "16:00");
assert.strictEqual(T.minutesEarly(ist("16:30"), raj), 60);
assert.strictEqual(T.minutesEarly(ist("17:25"), raj), 0); // inside the 10-minute grace
assert.strictEqual(T.minutesEarly(ist("18:00"), raj), 0);
assert.strictEqual(T.minutesLate(ist("10:45"), raj), 45);
assert.strictEqual(T.minutesLate(ist("10:05"), raj), 0);
assert.ok(T.isValidTime("08:00") && !T.isValidTime("8") && !T.isValidTime("25:00"));

// Check-out before closing needs a reason.
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
let now = ist("16:30");
const RealDate = Date;
global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now.getTime()])); } static now() { return now.getTime(); } };
const saves = [];
stub("Models/MitraAttendance", { findOpenCheckout: async () => null, upsertCheckIn: async (r) => (saves.push(r), r) });
stub("Models/User", { findById: async () => ({ id: 7, name: "M", centre: "HCL RAJASTHAN" }) });
stub("Models/KendraTiming", { findSaved: async () => [] });
stub("Utils/kendraLocations", { parsePosition: () => null, checkGeofence: () => ({ allowed: true }) });
const C = require("../src/Controllers/MitraAttendanceController");
const call = (body) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
  Promise.resolve(C.uploadMitraPhoto({ user: { id: 7, role: "SATHEE MITRA" }, file: { buffer: Buffer.from("x") }, body }, res)).catch(reject);
});
const today = "2026-12-22";
(async () => {
  let r = await call({ date: today, type: "departure" });
  assert.strictEqual(r.status, 400); assert.strictEqual(r.body.code, "earlyReason");
  assert.match(r.body.message, /closes at 5:30 PM/); assert.strictEqual(r.body.minutesEarly, 60);
  r = await call({ date: today, type: "departure", earlyReason: "ok" }); // too short
  assert.strictEqual(r.status, 400);
  r = await call({ date: today, type: "departure", earlyReason: "Doctor appointment for my mother" });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(saves.pop().earlyLeaveReason, "Doctor appointment for my mother");
  // On time: no reason needed, none saved. Check-in is never asked.
  now = ist("17:35");
  r = await call({ date: today, type: "departure" });
  assert.strictEqual(r.status, 200); assert.strictEqual(saves.pop().earlyLeaveReason, null);
  now = ist("12:00");
  r = await call({ date: today, type: "arrival" });
  assert.strictEqual(r.status, 200);
  console.log("kendra timing tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
