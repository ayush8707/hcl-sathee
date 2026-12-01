const assert = require("assert");
const path = require("path");

const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};

// ---- Stand-ins for the database ------------------------------------------
const students = [
  { id: 1, centre: "HCL RAJASTHAN", name: "Private Name", phone: "9999999999" },
  { id: 2, centre: "HCL SATHEE RAJASTHAN", name: "Private Name 2" },
  { id: 3, centre: "SATHEE BARMER" },
  { id: 4, centre: "SATHEE ERODE II" },
  { id: 5, centre: null },
  { id: 6, centre: "HCL UTTAR PRADESH" },
];
let studentQueries = 0;
let selectedColumns = "";
stub("Models/Centre", {
  findAll: async () => [
    { name: "HCL RAJASTHAN" },
    { name: "HCL JHARKHAND" },
    { name: "SATHEE BARMER" },
    { name: "SATHEE ERODE II" },
    { name: "HCL UTTAR PRADESH" },
  ],
});
stub("config/supabase", {
  getSupabase: () => ({
    from: () => ({
      select: (columns) => {
        selectedColumns = columns;
        return {};
      },
    }),
  }),
  selectAllRows: async (build) => {
    build();
    studentQueries += 1;
    return students.map(({ id, centre }) => ({ id, centre }));
  },
});

const { buildPublicKendras } = require("../src/Utils/publicKendras");
const controller = require("../src/Controllers/PublicController");

// ---- Counting -------------------------------------------------------------
const rows = buildPublicKendras([{ name: "HCL RAJASTHAN" }, { name: "HCL Rajasthan" }], ["HCL RAJASTHAN", "HCL SATHEE RAJASTHAN"]);
assert.strictEqual(rows.length, 1, "a centre is listed once");
assert.deepStrictEqual(rows[0], {
  id: "RJ-JU-01",
  name: "Kendriya Vidyalaya Khetri Nagar",
  district: "Jhunjhunu",
  state: "Rajasthan",
  partner: "Hindustan Copper Limited (HCL)",
  students: 2,
});

const fakeRes = () => {
  const res = { headers: {}, statusCode: 200, body: null };
  res.set = (k, v) => { res.headers[k] = v; return res; };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};

(async () => {
  const res = fakeRes();
  await controller.getPublicKendras({}, res);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.success, true);
  const byId = Object.fromEntries(res.body.kendras.map((k) => [k.id || k.name, k]));
  assert.strictEqual(byId["RJ-JU-01"].students, 2);
  assert.strictEqual(byId["JH-EM-01"].students, 0);
  assert.strictEqual(byId["RJ-BA-01"].partner, "Hero Future Energies");
  assert.strictEqual(byId["TN-EE-02"].state, "Tamil Nadu");
  assert.strictEqual(byId["TN-EE-02"].students, 1);
  // A centre added later, with no details yet: readable name and the state from its name.
  assert.deepStrictEqual(byId["Uttar Pradesh"], { id: "", name: "Uttar Pradesh", district: "", state: "Uttar Pradesh", partner: "", students: 1 });

  // Only Kendra details and totals: nothing about any student.
  for (const k of res.body.kendras) {
    assert.deepStrictEqual(Object.keys(k).sort(), ["district", "id", "name", "partner", "state", "students"]);
  }
  assert.ok(!JSON.stringify(res.body).includes("Private Name"));
  assert.ok(!JSON.stringify(res.body).includes("9999999999"));
  assert.strictEqual(selectedColumns, "id, centre", "reads only the centre of each student");
  assert.strictEqual(res.headers["Cache-Control"], "public, max-age=600");

  // Answers from memory for a while, so callers cannot load the database.
  await controller.getPublicKendras({}, fakeRes());
  assert.strictEqual(studentQueries, 1);
  controller._clearCache();
  await controller.getPublicKendras({}, fakeRes());
  assert.strictEqual(studentQueries, 2);

  console.log("publicKendras tests passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
