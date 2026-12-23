const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const { parseFollowUp } = require("../src/Utils/followUps");
const today = "2026-12-23";
assert.match(parseFollowUp({ outcome: "nope" }, today).error, /Choose/);
assert.match(parseFollowUp({ outcome: "left" }, today).error, /why the student left/);
assert.match(parseFollowUp({ outcome: "will_come", returnDate: "2026-12-01" }, today).error, /today or later/);
assert.deepStrictEqual(parseFollowUp({ outcome: "will_come", returnDate: "2026-12-28" }, today).value, { outcome: "will_come", note: null, returnDate: "2026-12-28" });

const students = { 5: { id: 5, name: "Hawa", centre: "SATHEE BARMER", status: "active" }, 9: { id: 9, name: "Ravi", centre: "HCL JHARKHAND", status: "active" } };
const saved = []; const statuses = [];
stub("Models/Student", {
  findById: async (id) => students[id] || null,
  setStatus: async (id, s) => (statuses.push([id, s]), { ...students[id], status: s.status, leftReason: s.reason }),
});
stub("Models/StudentFollowUp", { create: async (f) => (saved.push(f), { id: saved.length, ...f }), findByRange: async (from, to, centre) => [{ centre }] });
stub("Models/User", { findById: async () => ({ name: "Mitra Barmer" }) });
const C = require("../src/Controllers/StudentFollowUpController");
const call = (handler, req) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
  Promise.resolve(handler({ query: {}, params: {}, body: {}, ...req }, res)).catch(reject);
});
const mitra = { id: 3, role: "SATHEE MITRA", centre: "SATHEE BARMER" };
(async () => {
  // Own centre: saved with the student's centre and the caller's name.
  let r = await call(C.addFollowUp, { user: mitra, body: { studentId: 5, outcome: "not_reachable" } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(saved[0].centre, "SATHEE BARMER"); assert.strictEqual(saved[0].createdByName, "Mitra Barmer");
  assert.strictEqual(statuses.length, 0);
  // Another centre's student: refused.
  r = await call(C.addFollowUp, { user: mitra, body: { studentId: 9, outcome: "not_reachable" } });
  assert.strictEqual(r.status, 403);
  // "Left": the student is marked left with the reason.
  r = await call(C.addFollowUp, { user: mitra, body: { studentId: 5, outcome: "left", note: "Got a job in Jodhpur" } });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(statuses[0][1].status, "left"); assert.strictEqual(statuses[0][1].reason, "Got a job in Jodhpur");
  assert.strictEqual(r.body.student.status, "left");
  // Back to active; the admin may act on any centre.
  r = await call(C.setStudentStatus, { user: { id: 1, role: "ADMIN" }, params: { studentId: 9 }, body: { status: "active" } });
  assert.strictEqual(r.status, 200);
  r = await call(C.setStudentStatus, { user: mitra, params: { studentId: 5 }, body: { status: "left" } });
  assert.strictEqual(r.status, 400); // no reason
  // Reading: a SATHEE MITRA only gets their own centre, whatever they ask for.
  r = await call(C.getFollowUps, { user: mitra, query: { from: "2026-12-01", to: "2026-12-23", centre: "all" } });
  assert.strictEqual(r.body.followUps[0].centre, "SATHEE BARMER");
  r = await call(C.getFollowUps, { user: { role: "ADMIN" }, query: { from: "2026-12-01", to: "2026-12-23", centre: "all" } });
  assert.strictEqual(r.body.followUps[0].centre, null);
  console.log("follow-up tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
