const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const saved = [];
stub("Models/Student", {
  findByEmail: async (e) => (e === "taken@x.in" ? { id: 99 } : null),
  findByPhone: async () => [], // duplicates are tested in studentDuplicate.test.js
  create: async (s) => (saved.push(s), { id: saved.length, ...s }),
});
stub("Models/SubjectPerformance", { create: async (r) => r });
stub("Models/SubjectAttendance", { create: async (r) => r });
// No Kendra ID for this test centre, so no student-ID sequence is needed.
const { addStudent } = require("../src/Controllers/StudentController");
const call = (body) =>
  new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(b) { resolve({ status: this.statusCode, body: b }); return this; },
    };
    Promise.resolve(addStudent({ body, user: { role: "SATHEE MITRA", centre: "TEST CENTRE" } }, res, reject)).catch(reject);
  });
const base = { firstName: "Asha", gender: "Female", phone: "9876543210", course: "SSC", centre: "TEST CENTRE" };

(async () => {
  let r = await call({ ...base });
  assert.strictEqual(r.status, 201, JSON.stringify(r.body));
  assert.strictEqual(saved[0].email, null);
  r = await call({ ...base, email: "  " });
  assert.strictEqual(r.status, 201);
  r = await call({ ...base, email: "Asha@X.in" });
  assert.strictEqual(r.status, 201);
  assert.strictEqual(saved[2].email, "asha@x.in");
  r = await call({ ...base, email: "not-an-email" });
  assert.strictEqual(r.status, 400);
  r = await call({ ...base, email: "taken@x.in" });
  assert.strictEqual(r.status, 409);
  r = await call({ ...base, gender: "" });
  assert.strictEqual(r.status, 400);
  console.log("student email-optional tests passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
