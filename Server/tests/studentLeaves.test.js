const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const { parseLeave } = require("../src/Utils/studentLeaves");
const today = "2027-01-05";
assert.match(parseLeave({}, today).error, /student/);
assert.match(parseLeave({ studentId: 1, from: "2027-01-05", to: "2027-01-03", reason: "hometown" }, today).error, /return date/);
assert.match(parseLeave({ studentId: 1, from: "2026-12-20", to: "2027-01-10", reason: "hometown" }, today).error, /at most 7 days ago/);
assert.ok(parseLeave({ studentId: 1, from: "2026-12-20", to: "2027-01-10", reason: "hometown" }, today, { admin: true }).value);
assert.match(parseLeave({ studentId: 1, from: "2027-01-05", to: "2027-01-10", reason: "other" }, today).error, /reason/);
assert.deepStrictEqual(parseLeave({ studentIds: [1, "2", 2], from: "2027-01-05", to: "2027-01-12", reason: "hometown" }, today).value.ids, ["1", "2"]);

const students = { 1: { id: 1, name: "Hawa", centre: "SATHEE BARMER" }, 2: { id: 2, name: "Guddi", centre: "SATHEE BARMER" }, 9: { id: 9, name: "Ravi", centre: "HCL JHARKHAND" } };
const rows = []; const reviews = []; const removed = [];
const leaves = { 5: { id: 5, centre: "SATHEE BARMER", status: "pending" }, 6: { id: 6, centre: "SATHEE BARMER", status: "approved" } };
stub("Models/Student", { findByIds: async (ids) => ids.map((id) => students[id] || null) });
stub("Models/User", { findById: async () => ({ name: "Asha" }) });
stub("Models/StudentLeave", {
  createMany: async (r) => (rows.push(...r), r.map((x, i) => ({ id: i + 1, ...x }))),
  findOverlapping: async (from, to, centre) => [{ centre }],
  findById: async (id) => leaves[id] || null,
  review: async (id, r) => (reviews.push([id, r]), { id, ...r }),
  remove: async (id) => (removed.push(id), true),
});
const C = require("../src/Controllers/StudentLeaveController");
const call = (handler, req) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
  Promise.resolve(handler({ query: {}, params: {}, body: {}, ...req }, res)).catch(reject);
});
const mitra = { id: 7, role: "SATHEE MITRA", centre: "SATHEE BARMER" };
const admin = { id: 1, role: "ADMIN" };
const { indiaDate } = require("../src/Utils/attendanceDates");
const now = indiaDate();
(async () => {
  // SATHEE MITRA marks two students: waiting for the admin.
  let r = await call(C.addLeave, { user: mitra, body: { studentIds: [1, 2], from: now, to: now, reason: "hometown" } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(rows.map((x) => [x.student_id, x.status, x.created_by_name]), [[1, "pending", "Asha"], [2, "pending", "Asha"]]);
  // Another centre's student: refused.
  assert.strictEqual((await call(C.addLeave, { user: mitra, body: { studentIds: [9], from: now, to: now, reason: "hometown" } })).status, 403);
  // The admin's own entry is approved at once.
  await call(C.addLeave, { user: admin, body: { studentId: 9, from: now, to: now, reason: "illness" } });
  assert.strictEqual(rows.at(-1).status, "approved");
  // Approve / reject (reject needs a note).
  assert.strictEqual((await call(C.reviewLeave, { user: admin, params: { id: 5 }, body: { status: "approved" } })).status, 200);
  assert.strictEqual((await call(C.reviewLeave, { user: admin, params: { id: 5 }, body: { status: "rejected" } })).status, 400);
  assert.strictEqual((await call(C.reviewLeave, { user: admin, params: { id: 5 }, body: { status: "rejected", note: "Was seen at the Kendra" } })).status, 200);
  // The SATHEE MITRA removes a waiting one, not an approved one.
  assert.strictEqual((await call(C.removeLeave, { user: mitra, params: { id: 5 } })).status, 200);
  assert.strictEqual((await call(C.removeLeave, { user: mitra, params: { id: 6 } })).status, 400);
  assert.strictEqual((await call(C.removeLeave, { user: admin, params: { id: 6 } })).status, 200);
  // Reading: own centre only for the SATHEE MITRA.
  r = await call(C.getLeaves, { user: mitra, query: { from: now, to: now, centre: "all" } });
  assert.strictEqual(r.body.leaves[0].centre, "SATHEE BARMER");
  console.log("student leave tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
