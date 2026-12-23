const express = require("express");
const router = express.Router();
const { getFollowUps, addFollowUp, setStudentStatus } = require("../Controllers/StudentFollowUpController");
const { authenticate, requireAdminOrPartner, requireAdminOrMitra } = require("../Middleware/auth");

// Partners can read; the admin and SATHEE MITRA log calls and mark students left.
router.get("/", authenticate, requireAdminOrPartner, getFollowUps);
router.post("/", authenticate, requireAdminOrMitra, addFollowUp);
router.patch("/status/:studentId", authenticate, requireAdminOrMitra, setStudentStatus);

module.exports = router;
