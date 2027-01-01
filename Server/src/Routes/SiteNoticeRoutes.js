const express = require("express");
const router = express.Router();
const { getLoginNotice, saveLoginNotice } = require("../Controllers/SiteNoticeController");
const { getGreeting, saveGreeting } = require("../Controllers/GreetingController");
const { authenticate, requireAdmin } = require("../Middleware/auth");

// Public: shown on the login page before anyone signs in.
router.get("/", getLoginNotice);
router.put("/", authenticate, requireAdmin, saveLoginNotice);
// Festival greeting (welcome screen once a day): everyone signed in reads it, the admin sets festivals.
router.get("/greeting", authenticate, getGreeting);
router.put("/greeting", authenticate, requireAdmin, saveGreeting);

module.exports = router;
