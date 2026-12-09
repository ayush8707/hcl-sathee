const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const rows = [{ id: 5, name: "Mid assessment test", course: "SSC", centre: "HCL JHARKHAND", centre_key: "HCLJHARKHAND", test_number: 1 }];
let inserted = 0;
stub("config/supabase", {
  getSupabase: () => ({
    from: () => {
      const q = {
        select: () => q, eq: () => q,
        insert: (row) => { inserted += 1; q.row = { id: 99, ...row }; return q; },
        single: async () => ({ data: q.row, error: null }),
      };
      return q;
    },
  }),
  assertNoError: (e) => { if (e) throw e; },
  selectAllRows: async () => rows,
});
const Test = require("../src/Models/Test");
(async () => {
  // Same name, different capitals and spaces: the existing test comes back.
  let t = await Test.create({ name: "  Mid  Assessment Test ", course: "ssc", centre: "HCL JHARKHAND" });
  assert.strictEqual(t.id, 5);
  assert.strictEqual(t.existed, true);
  assert.strictEqual(inserted, 0);
  // A new name is created.
  t = await Test.create({ name: "Weekly Test 1", course: "SSC", centre: "HCL JHARKHAND" });
  assert.strictEqual(t.id, 99);
  assert.strictEqual(inserted, 1);
  console.log("duplicate test name tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
