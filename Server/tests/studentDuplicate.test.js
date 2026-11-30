const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const students = [];
stub("config/supabase", {
  getSupabase: () => ({ rpc: async () => ({ data: students.length + 1, error: null }) }),
  assertNoError: () => {},
  selectAllRows: async () => [],
});
stub("Models/Student", {
  findByEmail: async () => null,
  findByPhone: async (phone) => students.filter((s) => s.phone === phone),
  create: async (s) => {
    const row = { id: students.length + 1, ...s };
    students.push(row);
    return row;
  },
});
stub("Models/SubjectPerformance", { create: async (r) => r });
stub("Models/SubjectAttendance", { create: async (r) => r });
const { addStudent, importStudents } = require("../src/Controllers/StudentController");
const call = (handler, body) =>
  new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(handler({ body, user: { role: "ADMIN" } }, res, reject)).catch(reject);
  });
const kid = (name, phone, centre = "HCL RAJASTHAN") => ({ name, gender: "Female", phone, course: "NEET", centre });

(async () => {
  let r = await call(addStudent, kid("arpita", "9929915970"));
  assert.strictEqual(r.status, 201);
  // Same name (any case / spacing) + phone + Kendra: refused, with the existing ID.
  r = await call(addStudent, kid("  Arpita ", "99299 15970", "HCL SATHEE RAJASTHAN"));
  assert.strictEqual(r.status, 409);
  assert.match(r.body.message, /arpita is already added at this Kendra \(Student ID RJ-JU-001\)/i);
  // A sibling sharing the phone, or the same name at another Kendra, is fine.
  assert.strictEqual((await call(addStudent, kid("ritu", "9929915970"))).status, 201);
  assert.strictEqual((await call(addStudent, kid("arpita", "9929915970", "HCL JHARKHAND"))).status, 201);
  assert.strictEqual((await call(addStudent, kid("arpita", "9000000000"))).status, 201);

  // Importing the same sheet twice adds nobody the second time, and a row
  // repeated inside one sheet is added once.
  const sheet = [
    { __row: 2, ...kid("Suman Narayan Dev", "9709098949", "HCL JHARKHAND") },
    { __row: 3, ...kid("Neelam", "9000000005") },
    { __row: 4, ...kid("suman narayan dev", "9709098949", "HCL JHARKHAND") },
  ];
  let imp = await call(importStudents, { students: sheet });
  assert.deepStrictEqual([imp.body.created, imp.body.failed], [2, 1]);
  assert.match(imp.body.results.find((x) => x.row === 4).message, /already added/);
  imp = await call(importStudents, { students: sheet });
  assert.deepStrictEqual([imp.body.created, imp.body.failed], [0, 3]);
  console.log("student duplicate tests passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
