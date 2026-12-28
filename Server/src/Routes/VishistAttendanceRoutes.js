const express = require("express");
const multer = require("multer");
const { uploadConcurrencyLimiter } = require("../Utils/uploadConcurrency");
const { authenticate, requireAdmin, requireAdminOrMitra, requireAdminOrPartner } = require("../Middleware/auth");
const {
  getVishistAttendance,
  getDueVisits,
  markClassTeacher,
  markVishistAttendance,
  approveVishistAttendance,
  updateVishistDiary,
  getVishistRegister,
  sendBackVishistSession,
} = require("../Controllers/VishistAttendanceController");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype?.startsWith("image/")) {
      return cb(new Error("Only image uploads are allowed"));
    }
    cb(null, true);
  },
});

router.get("/", authenticate, requireAdminOrMitra, getVishistAttendance);
router.get("/due", authenticate, requireAdminOrMitra, getDueVisits);
// Register + teaching diary (Progress and Analytics -> SATHEE VISHIST). Partners read too.
router.get("/register", authenticate, requireAdminOrPartner, getVishistRegister);
// Fill in / correct what was taught in a session.
router.patch("/:id/diary", authenticate, requireAdminOrMitra, updateVishistDiary);
// The admin sends a session back to the SATHEE MITRA to correct.
router.patch("/:id/send-back", authenticate, requireAdmin, sendBackVishistSession);
// A visiting teacher named in the timetable, marked per class.
router.post("/class", authenticate, requireAdminOrMitra, markClassTeacher);
router.post("/", authenticate, requireAdminOrMitra, uploadConcurrencyLimiter, upload.single("photo"), markVishistAttendance);
// Only admins approve, so nobody approves a visit they recorded themselves.
router.patch("/:id/approve", authenticate, requireAdmin, approveVishistAttendance);

module.exports = router;