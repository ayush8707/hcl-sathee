const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const { indiaDate } = require("../src/Utils/attendanceDates");
const saves = [];
stub("Models/MitraAttendance", { upsertCheckIn: async (r) => (saves.push(r), { ...r }) });
stub("Models/User", { findById: async () => ({ id: 7, name: "Jharkhand MITRA", centre: "HCL JHARKHAND" }) });
const C = require("../src/Controllers/MitraAttendanceController");
const uploadMitraAttendancePhoto = C.uploadMitraAttendancePhoto || C.uploadMitraPhoto || C.upload;
const call = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(handler({ query: {}, params: {}, ...req }, res)).catch(reject);
  });
const file = { buffer: Buffer.from("x"), originalname: "s.jpg", mimetype: "image/jpeg" };
const mitra = { id: 7, role: "SATHEE MITRA", centre: "HCL JHARKHAND" };
const at = (metresNorth, accuracy) => ({ latitude: String(22.570083 + metresNorth / 111320), longitude: "86.434194", accuracy: String(accuracy) });

(async () => {
  // The Jharkhand laptop: ~1.5 km away, location only guessed (accuracy 2 km).
  let r = await call(uploadMitraAttendancePhoto, { user: mitra, file, body: { date: indiaDate(), type: "arrival", ...at(1546, 2000) } });
  assert.strictEqual(r.status, 400);
  assert.match(r.body.message, /Laptops and computers have no GPS/);
  // A phone with real GPS that is really far away: the usual message.
  r = await call(uploadMitraAttendancePhoto, { user: mitra, file, body: { date: indiaDate(), type: "arrival", ...at(1546, 12) } });
  assert.match(r.body.message, /step outside or near a window/);
  // A phone at the Kendra: accepted.
  r = await call(uploadMitraAttendancePhoto, { user: mitra, file, body: { date: indiaDate(), type: "arrival", ...at(20, 8) } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(saves.length, 1);
  console.log("rough location tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
