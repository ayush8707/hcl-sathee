const jwt = require("jsonwebtoken");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const tooMany = (message) => (req, res) => {
  const { fail } = require("../Utils/httpResponse");
  return fail(res, 429, message);
};

// Many phones share one internet address: everyone on a Kendra's Wi-Fi, and
// mobile-data users behind the carrier's shared address. Limits are counted
// per account where we can tell who it is, so one Kendra logging in together
// doesn't lock itself out.
const ipKey = (req) => ipKeyGenerator(req.ip || "");

/** The logged-in user's id (verified token), else the internet address. */
const userOrIpKey = (req) => {
  const [scheme, token] = String(req.headers.authorization || "").split(" ");
  if (scheme === "Bearer" && token && process.env.JWT_SECRET) {
    try {
      const { id } = jwt.verify(token, process.env.JWT_SECRET);
      if (id != null) return `user:${id}`;
    } catch {
      // invalid or expired token: fall back to the address
    }
  }
  return `ip:${ipKey(req)}`;
};

/**
 * Login and password reset, per account: 8 tries a minute for one email
 * stops password guessing without blocking a whole Kendra.
 */
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKey(req)}|${String(req.body?.email || "").trim().toLowerCase()}`,
  handler: tooMany("Too many login attempts, please try again later"),
});

/** A ceiling per internet address, so one source can't try thousands of emails. */
const authIpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: ipKey,
  handler: tooMany("Too many login attempts from this network, please try again in a minute"),
});

/** Heavier attendance reports, per user. */
const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  handler: tooMany("Too many requests, please try again later"),
});

/** Every change (save, upload, delete), per user. */
const mutationRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  handler: tooMany("Too many requests, please try again later"),
});

module.exports = { authLimiter, authIpLimiter, apiRateLimiter, mutationRateLimiter, userOrIpKey };
