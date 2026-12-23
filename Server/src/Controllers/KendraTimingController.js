const KendraTiming = require("../Models/KendraTiming");
const { fail, ok, wrap } = require("../Utils/httpResponse");
const { isValidTime, toMinutes } = require("../Utils/kendraTimings");
const { isAdminRole, isPortalCentre } = require("../Utils/centreMatch");

/** GET /api/kendra-timings: every centre's opening and closing time. */
exports.getKendraTimings = wrap(async (req, res) => ok(res, { timings: await KendraTiming.findAll() }), {
  label: "Kendra Timings Error",
  message: "Failed to load Kendra timings",
});

/** PUT /api/kendra-timings { centre, openTime, closeTime } (admin only). */
exports.saveKendraTiming = wrap(
  async (req, res) => {
    if (!isAdminRole(req.user?.role)) return fail(res, 403, "Only the admin can change Kendra timings");
    const centre = String(req.body?.centre || "").trim();
    const openTime = String(req.body?.openTime || "").trim();
    const closeTime = String(req.body?.closeTime || "").trim();
    if (!centre || !(await isPortalCentre(centre))) return fail(res, 400, "Choose a valid centre");
    if (!isValidTime(openTime) || !isValidTime(closeTime)) return fail(res, 400, "Times must look like 10:00 or 17:30");
    if (toMinutes(closeTime) <= toMinutes(openTime)) return fail(res, 400, "Closing time must be after opening time");
    const timing = await KendraTiming.save({ centre, openTime, closeTime, updatedBy: req.user?.id });
    return ok(res, { timing });
  },
  { label: "Save Kendra Timing Error", message: "Failed to save Kendra timing", useErrorMessage: true }
);
