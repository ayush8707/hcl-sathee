const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
let counter = 4; // RJ-JU-001..004 already given out
const saved = [];
stub("config/supabase", {
  getSupabase: () => ({ rpc: async () => ({ data: ++counter, error: null }) }),
  assertNoError: () => {},
  selectAllRows: async () => [],
});
stub("Models/Student", { findByEmail: async () => null, findByPhone: async () => [], create: async (s) => (saved.push(s), { id: saved.length, ...s }) });
stub("Models/SubjectPerformance", { create: async (r) => r });
stub("Models/SubjectAttendance", { create: async (r) => r });
const { addStudent } = require("../src/Controllers/StudentController");
const call = (body) =>
  new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(addStudent({ body, user: { role: "ADMIN" } }, res, reject)).catch(reject);
  });
const base = { firstName: "Asha", gender: "Female", phone: "9876543210", course: "SSC", centre: "HCL RAJASTHAN" };

(async () => {
  await call({ ...base }); // Add Student form: no ID
  await call({ ...base, studentId: "19" }); // Excel roll number
  await call({ ...base, studentId: " 75 ", enrollmentNo: "ENR-OWN" }); // roll number + own enrollment no
  await call({ ...base, studentId: "KMR/2026/07" }); // a real custom ID is kept
  await call({ ...base, centre: "TEST CENTRE", studentId: "19" }); // centre with no Kendra ID: kept as given
  assert.deepStrictEqual(
    saved.map((s) => `${s.studentId} | ${s.enrollmentNo.startsWith("ENR") && s.enrollmentNo !== "ENR-OWN" ? "ENR…" : s.enrollmentNo}`),
    ["RJ-JU-005 | ENR…", "RJ-JU-006 | 19", "RJ-JU-007 | ENR-OWN", "KMR/2026/07 | ENR…", "19 | ENR…"]
  );
  console.log("student id tests passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
