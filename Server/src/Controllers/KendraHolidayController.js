const KendraHoliday = require("../Models/KendraHoliday");
const { fail, ok, wrap } = require("../Utils/httpResponse");
const { getCanonicalCentreKey, isPortalCentre } = require("../Utils/centreMatch");
const { toDateOnly } = require("../Utils/firestoreHelpers");

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** GET /api/kendra-holidays?from&to: holidays in the range (every centre's and "all centres"). */
exports.getHolidays = wrap(
  async (req, res) => {
    const from = toDateOnly(req.query.from);
    const to = toDateOnly(req.query.to) || from;
    if (!from || !to || from > to) return fail(res, 400, "from and to dates are required");
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > 400) return fail(res, 400, "Choose at most a year");
    return ok(res, { holidays: await KendraHoliday.findByRange(from, to) });
  },
  { label: "Get Holidays Error", message: "Failed to load holidays" }
);

/** POST /api/kendra-holidays { centre | "all", date, name } (admin). */
exports.addHoliday = wrap(
  async (req, res) => {
    const date = String(req.body?.date || "").trim();
    const name = String(req.body?.name || "").trim().slice(0, 80);
    const centre = String(req.body?.centre || "").trim();
    if (!DATE_RE.test(date)) return fail(res, 400, "Choose the holiday date");
    if (name.length < 2) return fail(res, 400, "Write the holiday name, e.g. Diwali");
    const all = centre.toLowerCase() === "all";
    if (!all && !(centre && (await isPortalCentre(centre)))) return fail(res, 400, "Choose a valid centre");
    try {
      const holiday = await KendraHoliday.create({
        centreKey: all ? KendraHoliday.ALL : getCanonicalCentreKey(centre),
        centre: all ? null : centre,
        date,
        name,
        createdBy: req.user?.id,
      });
      return ok(res, { holiday });
    } catch (err) {
      if (err.status === 409) return fail(res, 409, err.message);
      throw err;
    }
  },
  { label: "Add Holiday Error", message: "Failed to save the holiday", useErrorMessage: true }
);

/** DELETE /api/kendra-holidays/:id (admin). */
exports.removeHoliday = wrap(
  async (req, res) => {
    const removed = await KendraHoliday.remove(req.params.id);
    if (!removed) return fail(res, 404, "Holiday not found");
    return ok(res, { message: "Holiday removed" });
  },
  { label: "Remove Holiday Error", message: "Failed to remove the holiday" }
);
