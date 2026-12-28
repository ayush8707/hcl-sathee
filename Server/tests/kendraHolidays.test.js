const assert = require("assert");
const path = require("path");
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const created = [];
stub("Models/KendraHoliday", {
  ALL: "ALL",
  findByRange: async (from, to) => [{ id: 1, centreKey: "ALL", date: from, name: "Christmas" }],
  create: async (h) => {
    if (created.some((c) => c.centreKey === h.centreKey && c.date === h.date)) {
      const err = new Error("There is already a holiday on that date for this centre");
      err.status = 409;
      throw err;
    }
    created.push(h);
    return { id: created.length, ...h };
  },
  remove: async (id) => String(id) === "1",
});
const C = require("../src/Controllers/KendraHolidayController");
const call = (handler, req) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
  Promise.resolve(handler({ query: {}, params: {}, body: {}, user: { id: 1, role: "ADMIN" }, ...req }, res)).catch(reject);
});
(async () => {
  let r = await call(C.addHoliday, { body: { centre: "all", date: "2026-12-25", name: "Christmas" } });
  assert.strictEqual(r.status, 200); assert.strictEqual(created[0].centreKey, "ALL");
  r = await call(C.addHoliday, { body: { centre: "SATHEE BARMER", date: "2026-12-26", name: "Local fair" } });
  assert.strictEqual(r.status, 200); assert.strictEqual(created[1].centreKey, "SATHEEBARMER");
  assert.strictEqual((await call(C.addHoliday, { body: { centre: "all", date: "2026-12-25", name: "Again" } })).status, 409);
  assert.strictEqual((await call(C.addHoliday, { body: { centre: "all", date: "25-12-2026", name: "X mas" } })).status, 400);
  assert.strictEqual((await call(C.addHoliday, { body: { centre: "all", date: "2026-12-27", name: "" } })).status, 400);
  assert.strictEqual((await call(C.addHoliday, { body: { centre: "", date: "2026-12-27", name: "Fair" } })).status, 400);
  r = await call(C.getHolidays, { query: { from: "2026-12-01", to: "2026-12-31" } });
  assert.strictEqual(r.body.holidays[0].name, "Christmas");
  assert.strictEqual((await call(C.removeHoliday, { params: { id: "1" } })).status, 200);
  assert.strictEqual((await call(C.removeHoliday, { params: { id: "9" } })).status, 404);
  console.log("kendra holiday tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
