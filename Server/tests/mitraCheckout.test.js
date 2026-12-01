const assert = require("assert");
const path = require("path");

const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};

// A tiny stand-in for the mitra_attendances table that behaves like
// Postgres: the id is made by the database and can't be sent.
const rows = [];
const calls = [];
const query = () => {
  const q = { filters: {}, op: "select", row: null };
  const run = () => {
    if (q.op === "upsert" || q.op === "update") {
      if ("id" in q.row) return { data: null, error: { code: "428C9", message: 'cannot insert a non-DEFAULT value into column "id"' } };
    }
    if (q.op === "upsert") {
      let row = rows.find((r) => r.user_id === q.row.user_id && r.date === q.row.date);
      if (row) Object.assign(row, q.row);
      else rows.push((row = { id: rows.length + 1, ...q.row }));
      return { data: row, error: null };
    }
    if (q.op === "update") {
      const row = rows.find((r) => r.id === q.filters.id);
      Object.assign(row, q.row);
      return { data: row, error: null };
    }
    const found = rows.filter((r) => Object.entries(q.filters).every(([k, v]) => r[k] === v));
    return { data: found[0] || null, error: null };
  };
  const api = {
    select: () => api,
    eq: (k, v) => ((q.filters[k] = v), api),
    upsert: (row) => ((q.op = "upsert"), (q.row = row), calls.push("upsert"), api),
    update: (row) => ((q.op = "update"), (q.row = row), calls.push("update"), api),
    single: async () => run(),
    maybeSingle: async () => run(),
  };
  return api;
};
stub("config/supabase", {
  getSupabase: () => ({ from: () => query() }),
  assertNoError: (error, msg) => {
    if (error) throw new Error(`${msg}: ${error.message}`);
  },
  selectAllRows: async () => [],
});
stub("config/storage", { uploadToStorage: async (p) => ({ url: `https://x/${p}`, storagePath: p }) });

const { upsertCheckIn } = require("../src/Models/MitraAttendance");
const file = { buffer: Buffer.from("x"), originalname: "selfie.jpg", mimetype: "image/jpeg" };

(async () => {
  const base = { userId: 7, name: "Asha", email: "a@x", centre: "HCL RAJASTHAN", date: "2026-12-01", file };
  const inRec = await upsertCheckIn({ ...base, type: "arrival", time: new Date("2026-12-01T03:11:00Z") });
  assert.ok(inRec.arrivalTime);
  // Check-out: the same day's row is changed, without sending its id.
  const outRec = await upsertCheckIn({ ...base, type: "departure", time: new Date("2026-12-01T10:30:00Z") });
  assert.ok(outRec.arrivalTime, "check-in time is kept");
  assert.ok(outRec.departureTime, "check-out saved");
  assert.strictEqual(rows.length, 1);
  assert.deepStrictEqual(calls, ["upsert", "update"]);
  console.log("mitra check-out tests passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
