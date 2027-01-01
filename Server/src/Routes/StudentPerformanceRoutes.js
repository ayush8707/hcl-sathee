const express = require("express");
const multer = require("multer");
const { uploadConcurrencyLimiter } = require("../Utils/uploadConcurrency");
const router = express.Router();
const {
  getStudentsWithPerformance,
  addSubjectPerformance,
  addSubjectAttendance,
  getDailySubjectAttendance,
  saveDailySubjectAttendance,
  getAttendanceSummary,
  getDailyPresence,
  getStudentDays,
  getAttendanceEdits,
  getAttendanceRange,
  getAttendanceDetail,
  getStudentAttendanceHistory,
} = require("../Controllers/StudentPerformanceController");
const {
  authenticate,
  requireAdminOrPartner,
  requireAdmin,
  requireAdminOrMitra,
} = require("../Middleware/auth");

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

router.get("/", authenticate, requireAdminOrPartner, getStudentsWithPerformance);
router.post("/performance", authenticate, requireAdmin, addSubjectPerformance);
router.post("/attendance", authenticate, requireAdmin, addSubjectAttendance);

router.get(
  "/daily-attendance",
  authenticate,
  requireAdminOrPartner,
  getDailySubjectAttendance
);
router.get("/attendance-range", authenticate, requireAdminOrPartner, getAttendanceRange);
// Raw per-student records (Kendra Report, low-attendance alert). Partners and
// Mitras only ever get their own centre's rows; see getAttendanceDetail.
router.get("/attendance-detail", authenticate, requireAdminOrPartner, getAttendanceDetail);
// One student's classes, present / absent (student details -> Attendance history).
router.get("/attendance-history/:studentId", authenticate, requireAdminOrPartner, getStudentAttendanceHistory);
router.get("/attendance-summary", authenticate, requireAdminOrPartner, getAttendanceSummary);
// Students present / absent per day, per centre (Progress and Analytics).
router.get("/daily-presence", authenticate, requireAdminOrPartner, getDailyPresence);
// Each student present / absent per day (Progress and Analytics -> Student Register).
router.get("/student-days", authenticate, requireAdminOrPartner, getStudentDays);
// Saved classes corrected afterwards: who changed which marks.
router.get("/attendance-edits", authenticate, requireAdminOrPartner, getAttendanceEdits);
router.post(
  "/daily-attendance",
  authenticate,
  requireAdminOrMitra,
  uploadConcurrencyLimiter,
  (req, res, next) => {
    upload.single("photo")(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          success: false,
          message: err.message || "Invalid photo upload",
        });
      }
      return saveDailySubjectAttendance(req, res, next);
    });
  }
);

module.exports = router;
