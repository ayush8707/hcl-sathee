const express = require("express");
const router = express.Router();
const { getLeaves, addLeave, reviewLeave, removeLeave } = require("../Controllers/StudentLeaveController");
const { authenticate, requireAdmin, requireAdminOrMitra, requireAdminOrPartner } = require("../Middleware/auth");

// Students gone to their hometown: the SATHEE MITRA marks, the admin approves; partners read.
router.get("/", authenticate, requireAdminOrPartner, getLeaves);
router.post("/", authenticate, requireAdminOrMitra, addLeave);
router.patch("/:id/review", authenticate, requireAdmin, reviewLeave);
router.delete("/:id", authenticate, requireAdminOrMitra, removeLeave);

module.exports = router;
