const express = require("express");
const router = express.Router();
const { getHolidays, addHoliday, removeHoliday } = require("../Controllers/KendraHolidayController");
const { authenticate, requireAdmin } = require("../Middleware/auth");

// Everyone signed in reads them (attendance % uses them); only the admin changes them.
router.get("/", authenticate, getHolidays);
router.post("/", authenticate, requireAdmin, addHoliday);
router.delete("/:id", authenticate, requireAdmin, removeHoliday);

module.exports = router;
