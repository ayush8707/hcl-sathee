const assert = require("assert");
const path = require("path");
const file = (rel) => require.resolve(path.join(__dirname, "..", "src", rel));
// Model: approve needs a topic and clears the review note; edits clear it too.
let row;
const updates = [];
require.cache[file("config/supabase")] = { id: "s", filename: "s", loaded: true, exports: {
  getSupabase: () => ({
    from: () => {
      const q = {
        select: () => q, eq: () => q,
        maybeSingle: async () => ({ data: row, error: null }),
        update: (patch) => { updates.push(patch); q.patched = { ...row, ...patch }; return q; },
        single: async () => ({ data: q.patched, error: null }),
      };
      return q;
    },
  }),
  assertNoError: (e) => { if (e) throw e; },
  selectAllRows: async () => [],
} };
const Model = require("../src/Models/VishistAttendance");
(async () => {
  row = { id: 1, status: "pending", topic_taught: "", review_note: null };
  await assert.rejects(() => Model.approve(1, 9), /Add what was taught/);
  row = { id: 1, status: "pending", topic_taught: "Optics", review_note: "write chapter" };
  const ok = await Model.approve(1, 9);
  assert.strictEqual(ok.status, "approved");
  assert.strictEqual(updates.at(-1).review_note, null);
  await Model.updateDiary(1, { topicTaught: "Optics", chapter: "Light" });
  assert.strictEqual(updates.at(-1).review_note, null);
  const sent = await Model.sendBack(1, "Write the homework");
  assert.strictEqual(sent.reviewNote, "Write the homework");

  // Controller: send back (admin) and the approved-session lock.
  delete require.cache[file("Controllers/VishistAttendanceController")];
  const sessions = { 1: { id: 1, centre: "SATHEE BARMER", date: new Date().toISOString().slice(0, 10), status: "pending" }, 2: { id: 2, centre: "SATHEE BARMER", date: new Date().toISOString().slice(0, 10), status: "approved" }, 3: { id: 3, centre: "SATHEE BARMER", date: "2026-12-01", status: "absent" } };
  const sentBack = []; const edited = [];
  require.cache[file("Models/VishistAttendance")] = { id: "m", filename: "m", loaded: true, exports: {
    findById: async (id) => sessions[id] || null,
    sendBack: async (id, note) => (sentBack.push([id, note]), { ...sessions[id], reviewNote: note }),
    updateDiary: async (id, d) => (edited.push(id), { ...sessions[id], ...d }),
  } };
  const C = require("../src/Controllers/VishistAttendanceController");
  const call = (handler, req) => new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(handler({ query: {}, params: {}, body: {}, ...req }, res)).catch(reject);
  });
  const admin = { id: 1, role: "ADMIN" };
  const mitra = { id: 3, role: "SATHEE MITRA", centre: "SATHEE BARMER" };
  let r = await call(C.sendBackVishistSession, { user: admin, params: { id: 1 }, body: { note: "Write the chapter" } });
  assert.strictEqual(r.status, 200); assert.deepStrictEqual(sentBack[0], [1, "Write the chapter"]);
  assert.strictEqual((await call(C.sendBackVishistSession, { user: admin, params: { id: 1 }, body: { note: "" } })).status, 400);
  assert.strictEqual((await call(C.sendBackVishistSession, { user: admin, params: { id: 2 }, body: { note: "Fix it" } })).status, 400); // approved
  assert.strictEqual((await call(C.sendBackVishistSession, { user: admin, params: { id: 3 }, body: { note: "Fix it" } })).status, 400); // didn't come
  // Approved: locked for the SATHEE MITRA, the admin can still correct it.
  r = await call(C.updateVishistDiary, { user: mitra, params: { id: 2 }, body: { topicTaught: "Optics" } });
  assert.strictEqual(r.status, 400); assert.match(r.body.message, /approved/);
  assert.strictEqual((await call(C.updateVishistDiary, { user: admin, params: { id: 2 }, body: { topicTaught: "Optics" } })).status, 200);
  assert.strictEqual((await call(C.updateVishistDiary, { user: mitra, params: { id: 1 }, body: { topicTaught: "Optics" } })).status, 200);
  console.log("vishist review tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
