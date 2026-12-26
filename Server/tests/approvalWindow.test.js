const assert = require("assert");
const path = require("path");
// The admin can approve a SATHEE MITRA day up to 7 days after check-out.
let row;
const updates = [];
const file = require.resolve(path.join(__dirname, "..", "src", "config", "supabase"));
require.cache[file] = { id: file, filename: file, loaded: true, exports: {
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
const MitraAttendance = require("../src/Models/MitraAttendance");
const dayRow = (daysAgo) => ({ id: 1, user_id: 7, date: "2026-12-20", arrival_time: new Date(Date.now() - daysAgo * 86400e3 - 8 * 3600e3).toISOString(), departure_time: new Date(Date.now() - daysAgo * 86400e3).toISOString(), approved: false });
(async () => {
  row = dayRow(3); // 3 days after check-out: allowed
  const r = await MitraAttendance.approveAttendance(7, "2026-12-20", 1);
  assert.strictEqual(r.approved, true);
  row = dayRow(6.9); // just inside 7 days
  await MitraAttendance.approveAttendance(7, "2026-12-20", 1);
  row = dayRow(8); // 8 days: expired
  await assert.rejects(() => MitraAttendance.approveAttendance(7, "2026-12-20", 1), /expired \(7 days after check-out\)/);
  assert.strictEqual(updates.length, 2);
  console.log("approval window tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
