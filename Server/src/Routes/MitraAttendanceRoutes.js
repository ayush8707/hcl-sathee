const express = require("express");
const multer = require("multer");
const { uploadConcurrencyLimiter } = require("../Utils/uploadConcurrency");
const {
  getMitraAttendance,
  uploadMitraPhoto,
  approveMitraAttendance,
  getOpenCheckout,
} = require("../Controllers/MitraAttendanceController");
const {
  authenticate,
  requireAdminOrPartner,
  requireSatheeMitra,
  requireAdmin,
} = require("../Middleware/auth");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }, // 8 MB
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype?.startsWith("image/")) {
      return cb(new Error("Only image uploads are allowed"));
    }
    cb(null, true);
  },
});

router.get("/", authenticate, requireAdminOrPartner, getMitraAttendance);
router.get("/open-checkout", authenticate, requireSatheeMitra, getOpenCheckout);
router.patch("/:userId/approve", authenticate, requireAdmin, approveMitraAttendance);

router.post("/upload", authenticate, requireSatheeMitra, uploadConcurrencyLimiter, (req, res, next) => {
  upload.single("photo")(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || "Invalid photo upload",
      });
    }
    return uploadMitraPhoto(req, res, next);
  });
});

module.exports = router;
