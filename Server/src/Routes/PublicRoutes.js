const express = require("express");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { getPublicKendras } = require("../Controllers/PublicController");

const router = express.Router();

// Open to anyone, so limited per internet address.
const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip || ""),
  handler: (_req, res) => res.status(429).json({ success: false, message: "Too many requests, please try again later" }),
});

// No login: only totals per Kendra (name, place, partner, number of students).
router.get("/kendras", publicLimiter, getPublicKendras);

module.exports = router;
