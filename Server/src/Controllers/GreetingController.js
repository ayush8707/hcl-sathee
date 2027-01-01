const Greeting = require("../Models/Greeting");
const { fail, ok, wrap } = require("../Utils/httpResponse");
const { isAdminRole } = require("../Utils/centreMatch");
const { indiaDate } = require("../Utils/attendanceDates");
const { BUILT_IN, greetingFor, parseGreeting } = require("../Utils/greetings");

/**
 * GET /api/site-notice/greeting: today's greeting (or null) for the welcome
 * screen. The admin also gets the saved festival and the built-in days.
 */
exports.getGreeting = wrap(
  async (req, res) => {
    let custom = null;
    try {
      custom = await Greeting.get();
    } catch (err) {
      // The portal must open even if this can't be read.
      console.warn("Greeting read failed:", err.message);
    }
    const today = indiaDate();
    const payload = { today, greeting: greetingFor(today, custom) };
    if (isAdminRole(req.user?.role)) {
      payload.custom = custom;
      payload.builtIn = BUILT_IN.map(({ md, title }) => ({ md, title }));
    }
    return ok(res, payload);
  },
  { label: "Greeting Error", message: "Failed to load the greeting" }
);

/** PUT /api/site-notice/greeting { title, subtitle, message, from, to, enabled } (admin). */
exports.saveGreeting = wrap(
  async (req, res) => {
    const parsed = parseGreeting(req.body);
    if (parsed.error) return fail(res, 400, parsed.error);
    return ok(res, { custom: await Greeting.set(parsed.value) });
  },
  { label: "Save Greeting Error", message: "Failed to save the greeting" }
);
