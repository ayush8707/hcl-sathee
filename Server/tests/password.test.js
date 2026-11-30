const assert = require("assert");
const bcrypt = require("bcryptjs");
const { hashPassword, verifyPassword } = require("../src/Utils/password");
const { authLimiter, authIpLimiter, userOrIpKey } = require("../src/Middleware/rateLimits");
const jwt = require("jsonwebtoken");

(async () => {
  // Old cost-12 passwords still work, and are flagged to be upgraded.
  const old = bcrypt.hashSync("Passw0rd!", 12);
  assert.deepStrictEqual(await verifyPassword("Passw0rd!", old), { valid: true, needsRehash: true });
  assert.deepStrictEqual(await verifyPassword("wrong", old), { valid: false, needsRehash: false });
  // New hashes use cost 10 and need nothing more.
  const fresh = await hashPassword("Passw0rd!");
  assert.match(fresh, /^\$2[aby]\$10\$/);
  assert.deepStrictEqual(await verifyPassword("Passw0rd!", fresh), { valid: true, needsRehash: false });
  assert.deepStrictEqual(await verifyPassword("x", null), { valid: false, needsRehash: false });
  // Many at once all come back right (worker pool).
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => verifyPassword(i % 2 ? "Passw0rd!" : "no", fresh)));
  assert.deepStrictEqual(many.map((r) => r.valid), Array.from({ length: 12 }, (_, i) => i % 2 === 1));

  // Limits: logged-in users are counted by account, others by address.
  process.env.JWT_SECRET = "test-only-secret";
  const token = jwt.sign({ id: 42 }, process.env.JWT_SECRET);
  assert.strictEqual(userOrIpKey({ headers: { authorization: `Bearer ${token}` }, ip: "1.2.3.4" }), "user:42");
  assert.strictEqual(userOrIpKey({ headers: { authorization: "Bearer forged.token.x" }, ip: "1.2.3.4" }), "ip:1.2.3.4");
  assert.strictEqual(userOrIpKey({ headers: {}, ip: "1.2.3.4" }), "ip:1.2.3.4");
  assert.ok(authLimiter && authIpLimiter);

  console.log("password and rate limit tests passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
