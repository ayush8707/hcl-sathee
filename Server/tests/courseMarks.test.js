const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
// Barmer tests saved three ways, one Jharkhand test, one with no centre.
const tests = [
  { id: 1, name: "test 31", course: "SSC", centre: "SATHEE BARMER", centreKey: "SATHEEBARMER", testDate: "2026-12-10" },
  { id: 2, name: "old key", course: "SSC", centre: "Barmer", centreKey: "HCLRAJASTHAN", testDate: "2026-12-09" },
  { id: 3, name: "no centre", course: "SSC", centre: null, centreKey: null, testDate: "2026-12-08" },
  { id: 4, name: "jharkhand", course: "SSC", centre: "HCL JHARKHAND", centreKey: "HCLJHARKHAND", testDate: "2026-12-08" },
  { id: 5, name: "no centre other", course: "SSC", centre: null, centreKey: null, testDate: "2026-12-08" },
];
const marks = [
  { testId: 1, studentId: 1, course: "SSC", centre: "SATHEE BARMER" },
  { testId: 2, studentId: 2, course: "RRB", centre: "Barmer" },
  { testId: 3, studentId: 3, course: "SSC", centre: "SATHEE BARMER" },
  { testId: 4, studentId: 4, course: "SSC", centre: "HCL JHARKHAND" },
  { testId: 5, studentId: 5, course: "SSC", centre: "HCL JHARKHAND" },
];
stub("Models/Test", { findByCourse: async () => tests });
stub("Models/TestSubjectMark", {
  findByTestIds: async (ids) => marks.filter((m) => ids.map(String).includes(String(m.testId))),
});
const { getCourseTestMarks } = require("../src/Controllers/TestMarksController");
const call = (query, user) =>
  new Promise((resolve) => {
    const res = { status: () => res, json: (body) => resolve(body) };
    getCourseTestMarks({ query, user }, res, (e) => resolve({ error: e }));
  });
(async () => {
  const body = await call({ course: "ssc", centre: "SATHEE BARMER" }, { role: "ADMIN" });
  assert.deepStrictEqual(body.tests.map((t) => t.id).sort(), [1, 2, 3]);
  assert.deepStrictEqual(body.marks.map((m) => m.studentId).sort(), [1, 2, 3]);
  console.log("course marks centre tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
