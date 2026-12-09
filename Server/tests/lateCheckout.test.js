const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const { indiaDate } = require("../src/Utils/attendanceDates");
const today = indiaDate();
const yesterday = indiaDate(new Date(), 1);
let open = { userId: 7, date: yesterday, arrivalTime: new Date(Date.now() - 86400e3).toISOString(), departureTime: null };
const saves = [];
stub("Models/MitraAttendance", {
  findOpenCheckout: async (userId, since, before) => {
    assert.strictEqual(before, today);
    return open && open.date >= since ? open : null;
  },
  upsertCheckIn: async (r) => {
    saves.push(r);
    if (r.type === "departure" && r.date === yesterday) open = null; // checked out now
    return { ...r };
  },
});
stub("Models/User", { findById: async () => ({ id: 7, name: "M", centre: "HCL UTTAR PRADESH" }) }); // no geofence
const C = require("../src/Controllers/MitraAttendanceController");
const upload = C.uploadMitraPhoto;
const call = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(handler({ query: {}, params: {}, ...req }, res)).catch(reject);
  });
const file = { buffer: Buffer.from("x"), originalname: "s.jpg", mimetype: "image/jpeg" };
const mitra = { id: 7, role: "SATHEE MITRA", centre: "HCL UTTAR PRADESH" };

(async () => {
  // The app asks: is a check-out missing?
  let r = await call(C.getOpenCheckout, { user: mitra });
  assert.strictEqual(r.body.openCheckout.date, yesterday);
  // Checking in today is blocked until yesterday's check-out is uploaded.
  r = await call(upload, { user: mitra, file, body: { date: today, type: "arrival" } });
  assert.strictEqual(r.status, 409);
  assert.match(r.body.message, /didn't check out on .* first/);
  assert.strictEqual(r.body.openCheckout.date, yesterday);
  // A check-out for some other past day is refused.
  r = await call(upload, { user: mitra, file, body: { date: indiaDate(new Date(), 3), type: "departure" } });
  assert.strictEqual(r.status, 400);
  // Yesterday's check-out, uploaded today: saved, marked late, time = now.
  r = await call(upload, { user: mitra, file, body: { date: yesterday, type: "departure" } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const late = saves[saves.length - 1];
  assert.strictEqual(late.late, true);
  assert.ok(Date.now() - late.time.getTime() < 5000);
  // Now today's check-in works, and today's check-out isn't late.
  r = await call(upload, { user: mitra, file, body: { date: today, type: "arrival" } });
  assert.strictEqual(r.status, 200);
  r = await call(upload, { user: mitra, file, body: { date: today, type: "departure" } });
  assert.strictEqual(saves[saves.length - 1].late, false);
  // Nothing missing: the app gets null.
  assert.strictEqual((await call(C.getOpenCheckout, { user: mitra })).body.openCheckout, null);
  console.log("late check-out tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
