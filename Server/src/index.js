const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
require("dotenv").config();

const { initSupabase } = require("./config/supabase");
const authRoutes = require("./Routes/AuthRoutes");
const centreRoutes = require("./Routes/CentreRoutes");
const userRoutes = require("./Routes/UserRoutes");
const studentRoutes = require("./Routes/StudentRoutes");
const studentPerformanceRoutes = require("./Routes/StudentPerformanceRoutes");
const announcementRoutes = require("./Routes/AnnouncementRoutes");
const mitraAttendanceRoutes = require("./Routes/MitraAttendanceRoutes");
const equipmentRoutes = require("./Routes/EquipmentRoutes");
const scheduleRoutes = require("./Routes/ScheduleRoutes");
const timetableRoutes = require("./Routes/TimetableRoutes");
const leaveRequestRoutes = require("./Routes/LeaveRequestRoutes");
const supportQueryRoutes = require("./Routes/SupportQueryRoutes");
const testMarksRoutes = require("./Routes/TestMarksRoutes");
const vishistAttendanceRoutes = require("./Routes/VishistAttendanceRoutes");
const siteNoticeRoutes = require("./Routes/SiteNoticeRoutes");
const kendraTimingRoutes = require("./Routes/KendraTimingRoutes");
const studentFollowUpRoutes = require("./Routes/StudentFollowUpRoutes");
const kendraHolidayRoutes = require("./Routes/KendraHolidayRoutes");
const studentLeaveRoutes = require("./Routes/StudentLeaveRoutes");
const publicRoutes = require("./Routes/PublicRoutes");

const app = express();

// Render terminates TLS in front of the app; trust its single proxy hop so
// req.ip (and therefore the rate limiters) sees the real client address.
app.set("trust proxy", 1);

// Limits count per logged-in user (see Middleware/rateLimits.js), not per
// internet address, which many phones at a Kendra share.
const { apiRateLimiter, mutationRateLimiter } = require("./Middleware/rateLimits");

app.use(helmet());
app.use(
  cors({
    origin: [
      "https://hcl-sathee.vercel.app",
      /\.vercel\.app$/,
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ],
    credentials: true,
  })
);
// 3mb limit for timetable and schedule PUT endpoints with large SVG dataUrls/rows
app.use(["/api/timetables", "/api/schedules"], express.json({ limit: "3mb" }));
// Default 1mb limit for all other routes
app.use(express.json({ limit: "1mb" }));

app.use("/api/students/performance/attendance-range", apiRateLimiter);
app.use("/api/students/performance/attendance-summary", apiRateLimiter);
app.use("/api/students/performance/attendance-detail", apiRateLimiter);
app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return mutationRateLimiter(req, res, next);
  }
  return next();
});

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "SATHEE Backend is running...",
  });
});

// Uptime monitoring: 200 only when the server can also reach the database.
// Answers with a fixed shape and no data, so it is safe to leave public.
// "version" is the deployed Git commit (Render sets RENDER_GIT_COMMIT), to
// check which code is live.
const VERSION = String(process.env.RENDER_GIT_COMMIT || "").slice(0, 7) || "unknown";
app.get("/api/health", async (_req, res) => {
  try {
    const { getSupabase } = require("./config/supabase");
    const { error } = await getSupabase().from("site_settings").select("key").limit(1);
    if (error) throw error;
    // One-time SQL updates not yet run in Supabase (file names only).
    let databaseUpdatesMissing = [];
    try {
      const { missingDatabaseUpdates } = require("./Utils/databaseCheck");
      databaseUpdatesMissing = (await missingDatabaseUpdates(getSupabase())).missing;
    } catch {
      databaseUpdatesMissing = ["unknown"];
    }
    return res.json({ ok: true, database: "ok", version: VERSION, databaseUpdatesMissing });
  } catch {
    return res.status(503).json({ ok: false, database: "unreachable", version: VERSION });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/centres", centreRoutes);
app.use("/api/users", userRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/students/performance", studentPerformanceRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/mitra-attendance", mitraAttendanceRoutes);
app.use("/api/vishist-attendance", vishistAttendanceRoutes);
app.use("/api/equipments", equipmentRoutes);
app.use("/api/schedules", scheduleRoutes);
app.use("/api/timetables", timetableRoutes);
app.use("/api/leave-requests", leaveRequestRoutes);
app.use("/api/support-queries", supportQueryRoutes);
app.use("/api/test-marks", testMarksRoutes);
app.use("/api/site-notice", siteNoticeRoutes);
app.use("/api/kendra-timings", kendraTimingRoutes);
app.use("/api/student-followups", studentFollowUpRoutes);
app.use("/api/kendra-holidays", kendraHolidayRoutes);
app.use("/api/student-leaves", studentLeaveRoutes);
// No login: the Kendra summary (names, places, partners, student totals only).
app.use("/api/public", publicRoutes);

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Rejection:", reason);
});

app.use((err, _req, res, _next) => {
  const isPayloadTooLarge = err?.type === "entity.too.large";
  const message =
    err instanceof require("multer").MulterError || isPayloadTooLarge
      ? err.message || "Request payload is too large"
      : err?.message || "Internal server error";
  const status = isPayloadTooLarge ? 413 : err?.status || err?.statusCode || 500;
  res.status(status).json({ success: false, message });
});

try {
  initSupabase();

  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });
} catch (err) {
  console.error("❌ Supabase Connection Failed");
  console.error(err.message);
  process.exit(1);
}
