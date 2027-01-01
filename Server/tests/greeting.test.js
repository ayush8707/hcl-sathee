const assert = require("assert");
const path = require("path");
const G = require("../src/Utils/greetings");
// Built-in days.
let g = G.greetingFor("2027-01-01", null);
assert.deepStrictEqual([g.title, g.year, g.id], ["Happy New Year!", "2027", "new-year-2027"]);
assert.strictEqual(G.greetingFor("2027-01-26", null).title, "Happy Republic Day!");
assert.strictEqual(G.greetingFor("2027-03-10", null), null);
// The admin's festival wins on its dates; off or outside the dates it doesn't show.
const diwali = { title: "Happy Diwali!", subtitle: "Festival of lights", message: "Best wishes", from: "2027-10-28", to: "2027-10-30", enabled: true };
assert.strictEqual(G.greetingFor("2027-10-29", diwali).title, "Happy Diwali!");
assert.strictEqual(G.greetingFor("2027-10-31", diwali), null);
assert.strictEqual(G.greetingFor("2027-10-29", { ...diwali, enabled: false }), null);
assert.strictEqual(G.greetingFor("2027-01-01", diwali).title, "Happy New Year!");
// Validation.
assert.match(G.parseGreeting({ title: "", from: "2027-10-28" }).error, /title/);
assert.match(G.parseGreeting({ title: "Happy Holi!", from: "2027-03-22", to: "2027-03-20" }).error, /dates/);
assert.deepStrictEqual(G.parseGreeting({ title: "Happy Holi!", from: "2027-03-22" }).value.to, "2027-03-22");
assert.strictEqual(G.parseGreeting({ enabled: false }).value.enabled, false);

// Controller: everyone gets today's greeting; only the admin gets the saved festival.
const file = require.resolve(path.join(__dirname, "..", "src", "Models", "Greeting"));
let store = diwali;
require.cache[file] = { id: file, filename: file, loaded: true, exports: { get: async () => store, set: async (v) => (store = v) } };
const C = require("../src/Controllers/GreetingController");
const call = (handler, req) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
  Promise.resolve(handler({ query: {}, params: {}, body: {}, ...req }, res)).catch(reject);
});
(async () => {
  let r = await call(C.getGreeting, { user: { role: "SATHEE MITRA" } });
  assert.ok("greeting" in r.body); assert.strictEqual(r.body.custom, undefined);
  r = await call(C.getGreeting, { user: { role: "ADMIN" } });
  assert.strictEqual(r.body.custom.title, "Happy Diwali!"); assert.ok(r.body.builtIn.length >= 5);
  r = await call(C.saveGreeting, { user: { role: "ADMIN" }, body: { title: "Happy Holi!", from: "2027-03-22", to: "2027-03-22" } });
  assert.strictEqual(r.status, 200); assert.strictEqual(store.title, "Happy Holi!");
  assert.strictEqual((await call(C.saveGreeting, { user: { role: "ADMIN" }, body: { title: "x" } })).status, 400);
  console.log("greeting tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
