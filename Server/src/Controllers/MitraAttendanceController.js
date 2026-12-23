const MitraAttendance = require("../Models/MitraAttendance");
const User = require("../Models/User");
const { fail, ok, wrap } = require("../Utils/httpResponse");
const { filterByUserCentre } = require("../Utils/centreMatch");
const { checkGeofence, parsePosition } = require("../Utils/kendraLocations");
const { OPEN_CHECKOUT_DAYS, checkInTimeFor, indiaDate } = require("../Utils/attendanceDates");
const KendraTiming = require("../Models/KendraTiming");
const { minutesEarly, timingFor } = require("../Utils/kendraTimings");

const MIN_REASON_LENGTH = 5;
const MAX_REASON_LENGTH = 300;
const twelveHour = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

const niceDay = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });

/** The day this SATHEE MITRA checked in but forgot to check out (last 7 days), or null. */
const openCheckoutFor = (userId, now = new Date()) =>
  MitraAttendance.findOpenCheckout(userId, indiaDate(now, OPEN_CHECKOUT_DAYS), indiaDate(now));

/**
 * GET /api/mitra-attendance/open-checkout: the SATHEE MITRA's own forgotten
 * check-out, which must be uploaded before they can check in again.
 */
exports.getOpenCheckout = wrap(
  async (req, res) => ok(res, { openCheckout: (await openCheckoutFor(req.user?.id)) || null }),
  { label: "Open Checkout Error", message: "Failed to check for a missing check-out" }
);

const VALID_TYPES = new Set(["arrival", "departure"]);

// A location only guessed from the internet connection or Wi-Fi (laptops,
// computers, phones with GPS off) says it may be off by hundreds of metres.
const ROUGH_ACCURACY_M = 150;
const roughLocation = (position) => Number(position?.accuracy) > ROUGH_ACCURACY_M;

exports.getMitraAttendance = wrap(
  async (req, res) => {
    const date = (req.query.date || "").trim();
    const from = (req.query.from || "").trim();
    const to = (req.query.to || "").trim();

    let records = [];
    if (date) {
      records = await MitraAttendance.findByDate(date);
    } else if (from && to) {
      records = await MitraAttendance.findByDateRange(from, to);
    } else {
      return fail(res, 400, "Provide date=YYYY-MM-DD or from and to query params");
    }

    return ok(res, { records: filterByUserCentre(records, req.user) });
  },
  { label: "Get Mitra Attendance Error", message: "Failed to fetch Sathee Mitra attendance" }
);

exports.uploadMitraPhoto = wrap(
  async (req, res) => {
    const {
      name,
      email,
      centre,
      centreId,
      date,
      type,
      dailyAttendancePercentage,
      weeklyAttendancePercentage,
      monthlyAttendancePercentage,
    } = req.body;
    const userId = req.user?.id;

    if (!userId || !date || !type) {
      return fail(res, 400, "date and type are required");
    }
    if (!VALID_TYPES.has(type)) {
      return fail(res, 400, "type must be arrival or departure");
    }
    if (!req.file) {
      return fail(res, 400, "Photo file is required");
    }

    // Forgot to check out? That day's check-out is uploaded the next day
    // (marked late, time = now), and must come before a new check-in.
    const now = new Date();
    const lateCheckout = type === "departure" && date < indiaDate(now);
    let when;
    if (lateCheckout) {
      const open = await openCheckoutFor(userId, now);
      if (!open || open.date !== date) {
        return fail(res, 400, "There is no missing check-out for that day. Check out for today instead.");
      }
      when = { time: now };
    } else {
      // A check-in saved on the phone while offline carries when the selfie was
      // taken; otherwise it is now. Also stops check-ins for other days.
      when = checkInTimeFor({ date, capturedAt: req.body.capturedAt || null, now });
      if (when.error) return fail(res, 400, when.error);
      if (type === "arrival") {
        const open = await openCheckoutFor(userId, now);
        if (open) {
          return fail(
            res,
            409,
            `You didn't check out on ${niceDay(open.date)}. Upload your check-out photo for that day first, then check in for today.`,
            { openCheckout: open }
          );
        }
      }
    }

    const dbUser = await User.findById(userId);
    const userCentre = dbUser?.centre || centre || req.user?.centre || null;

    // Checking out before the Kendra's closing time needs a reason, which the
    // admin sees before approving. (A forgotten check-out sent the next day is
    // already marked late and needs none.)
    let earlyLeaveReason = null;
    if (type === "departure" && !lateCheckout) {
      const timing = timingFor(userCentre, await KendraTiming.findSaved());
      const early = timing ? minutesEarly(when.time, timing) : 0;
      if (early) {
        earlyLeaveReason = String(req.body.earlyReason || "").trim().slice(0, MAX_REASON_LENGTH);
        if (earlyLeaveReason.length < MIN_REASON_LENGTH) {
          return fail(
            res,
            400,
            `The Kendra closes at ${twelveHour(timing.closeTime)}. To check out early, please write the reason.`,
            { code: "earlyReason", closeTime: timing.closeTime, minutesEarly: early }
          );
        }
      }
    }

    // Location is checked here, not in the browser, so it can't be bypassed.
    const position = parsePosition(req.body);
    const fence = checkGeofence(userCentre, position);
    if (!fence.allowed) {
      return fail(
        res,
        400,
        fence.reason === "no-location"
          ? "Your location is needed to check in. Turn on Location (GPS) on your phone, allow it for this website, then tap Try again."
          : roughLocation(position)
            ? `This device could only guess your location roughly (about ${fence.distanceM} m from the Kendra, give or take ${position.accuracy} m). Laptops and computers have no GPS, so please check in from your phone with Location turned on.`
            : `You seem to be about ${fence.distanceM} m from the Kendra (check-in works within ${fence.radiusM} m). If you are at the Kendra, step outside or near a window for a few seconds so GPS can find you, then tap Try again.`
      );
    }

    const record = await MitraAttendance.upsertCheckIn({
      userId,
      name: dbUser?.name || name || null,
      email: dbUser?.email || req.user?.email || email || null,
      centre: userCentre,
      centreId: centreId || null,
      date,
      type,
      file: req.file,
      time: when.time,
      sentAt: when.sentAt || null,
      late: lateCheckout,
      earlyLeaveReason,
      position: position ? { ...position, distanceM: fence.distanceM } : null,
      dailyAttendancePercentage,
      weeklyAttendancePercentage,
      monthlyAttendancePercentage,
    });

    return ok(res, {
      message: `${type} photo uploaded successfully`,
      record,
    });
  },
  {
    label: "Upload Mitra Photo Error",
    message: "Failed to upload photo",
    useErrorMessage: true,
  }
);

exports.approveMitraAttendance = wrap(
  async (req, res) => {
    const { userId } = req.params;
    const date = (req.body?.date || "").trim();
    if (!userId || !date) {
      return fail(res, 400, "userId and date are required");
    }

    try {
      const record = await MitraAttendance.approveAttendance(userId, date, req.user?.id);
      return ok(res, { message: "Attendance approved", record });
    } catch (err) {
      return fail(res, err.status || 400, err.message || "Unable to approve attendance");
    }
  },
  { label: "Approve Mitra Attendance Error", message: "Failed to approve attendance" }
);