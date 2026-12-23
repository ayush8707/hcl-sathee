const express = require("express");
const router = express.Router();
const { getKendraTimings, saveKendraTiming } = require("../Controllers/KendraTimingController");
const { authenticate, requireAdmin } = require("../Middleware/auth");

// Every signed-in user: the check-in screen and Attendance Record use them.
router.get("/", authenticate, getKendraTimings);
router.put("/", authenticate, requireAdmin, saveKendraTiming);

module.exports = router;
