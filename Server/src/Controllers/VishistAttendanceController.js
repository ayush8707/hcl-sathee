const VishistAttendance = require("../Models/VishistAttendance");
const User = require("../Models/User");
const { fail, ok, wrap } = require("../Utils/httpResponse");
const { isAdminRole, isVishistUser, matchesCentre } = require("../Utils/centreMatch");
const { MARK_WINDOW_DAYS, dueVisits, indiaDate, visitDateProblem } = require("../Utils/vishistVisits");
const { classDateProblem } = require("../Utils/attendanceDates");
const { matchVishist } = require("../Utils/teacherNames");
const { formatVisitTime } = require("../Utils/visitTime");
const DailySubjectAttendance = require("../Models/DailySubjectAttendance");
const { MIN_TOPIC, VAGUE_TOPIC, attachStudentsPresent, badRating, diaryFields, vagueTopic } = require("../Utils/vishistDiary");

const RATING_RANGE = "Rate the session from 1 to 5";
const { toDateOnly } = require("../Utils/firestoreHelpers");

const TOPIC_NEEDED = "Write the topic taught in this session (e.g. Laws of Motion – Newton's 2nd law)";

// Admins pick a Kendra; a SATHEE MITRA only ever works with their own.
const scopeCentre = (req, requested) =>
  isAdminRole(req.user?.role) ? requested || null : req.user?.centre || null;

exports.getVishistAttendance = wrap(
  async (req, res) => {
    const date = (req.query.date || "").trim();
    const from = (req.query.from || "").trim();
    const to = (req.query.to || "").trim();
    const centre = scopeCentre(req, req.query.centre);
    const status = req.query.status || null;

    let records;
    if (date) {
      records = await VishistAttendance.findByDate(date, centre, status);
    } else if (from && to) {
      records = await VishistAttendance.findByDateRange(from, to, centre, status);
    } else {
      return fail(res, 400, "Provide date=YYYY-MM-DD or from and to query params");
    }

    return ok(res, { records });
  },
  { label: "Get Vishist Attendance Error", message: "Failed to fetch Vishist attendance" }
);

/**
 * GET /api/vishist-attendance/due: the Vishist visits from the last
 * MARK_WINDOW_DAYS days that nobody has answered yet ("Did they come?").
 */
exports.getDueVisits = wrap(
  async (req, res) => {
    const centre = scopeCentre(req, req.query.centre);
    if (!centre) return ok(res, { visits: [] });

    const vishists = (await User.findVishists()).filter((v) => matchesCentre(v.centre, centre));
    const now = new Date();
    const records = await VishistAttendance.findForVishists(
      vishists.map((v) => v.id),
      indiaDate(now, MARK_WINDOW_DAYS - 1)
    );
    return ok(res, { visits: dueVisits({ vishists, records, now }) });
  },
  { label: "Due Vishist Visits Error", message: "Failed to load Vishist visits" }
);

/**
 * POST /api/vishist-attendance: the SATHEE MITRA answers for one visit day.
 * came=false records "didn't come"; otherwise topic and photo are optional.
 */
exports.markVishistAttendance = wrap(
  async (req, res) => {
    const vishistUserId = String(req.body.vishistUserId ?? "").trim();
    const date = String(req.body.date ?? "").trim();
    const came = !["false", "0", "no"].includes(String(req.body.came ?? "true").toLowerCase());
    if (!vishistUserId || !date) return fail(res, 400, "Choose the Vishist and the visit date");

    const dateProblem = visitDateProblem(date);
    if (dateProblem) return fail(res, 400, dateProblem);

    const vishistUser = await User.findById(vishistUserId);
    if (!vishistUser || !isVishistUser(vishistUser)) {
      return fail(res, 400, "Selected user is not a SATHEE Vishist");
    }
    if (!isAdminRole(req.user?.role) && !matchesCentre(vishistUser.centre, req.user?.centre)) {
      return fail(res, 403, "You can only record Vishists who visit your own Kendra");
    }
    // Teaching diary: a session that happened needs what was taught.
    const diary = diaryFields(req.body);
    if (came && diary.topicTaught.length < MIN_TOPIC) return fail(res, 400, TOPIC_NEEDED);
    if (came && vagueTopic({ ...diary, subject: String(req.body.subject ?? "").trim() || vishistUser.subject })) {
      return fail(res, 400, VAGUE_TOPIC);
    }
    if (badRating(req.body)) return fail(res, 400, RATING_RANGE);

    // The login token has no name, so look up who is recording this.
    const marker = req.user?.id ? await User.findById(req.user.id) : null;

    try {
      const record = await VishistAttendance.create({
        vishistUserId,
        vishistName: vishistUser.name,
        vishistEmail: vishistUser.email,
        centre: vishistUser.centre,
        subject: String(req.body.subject ?? "").trim() || vishistUser.subject || null,
        ...diary,
        date,
        came,
        file: req.file,
        markedByUserId: req.user?.id,
        markedByName: marker?.name || null,
        timeSlot: formatVisitTime(vishistUser.visitTime) || null,
      });
      return ok(res, {
        message: came ? "Vishist visit recorded" : "Recorded that the Vishist didn't come",
        record,
      });
    } catch (err) {
      if (err.status === 409) return fail(res, 409, err.message);
      throw err;
    }
  },
  { label: "Mark Vishist Attendance Error", message: "Failed to mark Vishist attendance" }
);

/**
 * POST /api/vishist-attendance/class { date, time, subject, teacher, came }
 * A visiting teacher named in the timetable, marked for one class from the
 * class card ("Shyam Sir · 3:00–4:00 PM · Came / Didn't come"). Same date
 * rule as class attendance (today, or up to 2 days late).
 */
exports.markClassTeacher = wrap(
  async (req, res) => {
    const teacher = String(req.body?.teacher ?? "").trim();
    const time = String(req.body?.time ?? "").trim();
    const date = String(req.body?.date ?? "").trim();
    const subject = String(req.body?.subject ?? "").trim() || null;
    const came = !["false", "0", "no"].includes(String(req.body?.came ?? "true").toLowerCase());
    if (!teacher || !time || !date) return fail(res, 400, "teacher, time and date are required");
    const diary = diaryFields(req.body);
    if (came && diary.topicTaught.length < MIN_TOPIC) return fail(res, 400, TOPIC_NEEDED);
    if (came && vagueTopic({ ...diary, subject })) return fail(res, 400, VAGUE_TOPIC);
    if (badRating(req.body)) return fail(res, 400, RATING_RANGE);

    const admin = isAdminRole(req.user?.role);
    const centre = admin ? String(req.body?.centre || "").trim() || null : req.user?.centre || null;
    if (!centre) return fail(res, 400, "centre is required");
    if (!admin) {
      const problem = classDateProblem(date);
      if (problem) return fail(res, 400, problem);
    }

    const vishists = (await User.findVishists()).filter((v) => matchesCentre(v.centre, centre));
    const marker = req.user?.id ? await User.findById(req.user.id) : null;
    try {
      const record = await VishistAttendance.createClassVisit({
        teacherName: teacher,
        vishist: matchVishist(teacher, vishists),
        centre,
        subject,
        date,
        timeSlot: time,
        came,
        markedByUserId: req.user?.id,
        markedByName: marker?.name || null,
        ...diary,
      });
      return ok(res, { message: came ? `${teacher} marked as came` : `${teacher} marked as didn't come`, record });
    } catch (err) {
      if (err.status === 409) return fail(res, 409, err.message, { record: err.record });
      if (err.status === 400) return fail(res, 400, err.message);
      throw err;
    }
  },
  { label: "Mark Class Teacher Error", message: "Failed to save teacher attendance" }
);

exports.approveVishistAttendance = wrap(
  async (req, res) => {
    try {
      const record = await VishistAttendance.approve(req.params.id, req.user?.id);
      return ok(res, { message: "Vishist attendance approved", record });
    } catch (err) {
      return fail(res, err.status || 400, err.message || "Unable to approve attendance");
    }
  },
  { label: "Approve Vishist Attendance Error", message: "Failed to approve Vishist attendance" }
);

/**
 * PATCH /api/vishist-attendance/:id/diary { topicTaught, chapter, homework }
 * Fill in or correct what was taught. A SATHEE MITRA: own Kendra, sessions
 * from the last MARK_WINDOW_DAYS days. The admin: any session.
 */
exports.updateVishistDiary = wrap(
  async (req, res) => {
    const record = await VishistAttendance.findById(req.params.id);
    if (!record) return fail(res, 404, "Session not found");
    if (record.status === "absent") return fail(res, 400, "The teacher didn't come that day, so there is nothing taught to record");
    const admin = isAdminRole(req.user?.role);
    if (!admin) {
      if (!matchesCentre(record.centre, req.user?.centre)) return fail(res, 403, "You can only change sessions at your own Kendra");
      if (record.status === "approved") return fail(res, 400, "This session is approved by the admin; ask the admin to change it");
      if (record.date < indiaDate(new Date(), MARK_WINDOW_DAYS - 1)) {
        return fail(res, 400, `Sessions can only be changed for ${MARK_WINDOW_DAYS} days; ask the admin to change older ones`);
      }
    }
    const diary = diaryFields(req.body);
    if (diary.topicTaught.length < MIN_TOPIC) return fail(res, 400, TOPIC_NEEDED);
    if (vagueTopic({ ...diary, subject: record.subject })) return fail(res, 400, VAGUE_TOPIC);
    if (badRating(req.body)) return fail(res, 400, RATING_RANGE);
    try {
      return ok(res, { record: await VishistAttendance.updateDiary(record.id, diary) });
    } catch (err) {
      if (err.status === 400) return fail(res, 400, err.message);
      throw err;
    }
  },
  { label: "Vishist Diary Error", message: "Failed to save the session details" }
);

const MAX_REGISTER_DAYS = 62;

/**
 * GET /api/vishist-attendance/register?from&to[&centre]
 * Everything the SATHEE VISHIST register and teaching diary need: the
 * Vishists (with their visit days) and their sessions, each with how many
 * students attended that subject's class. Admins may pass centre=all.
 */
exports.getVishistRegister = wrap(
  async (req, res) => {
    const from = toDateOnly(req.query.from);
    const to = toDateOnly(req.query.to) || from;
    if (!from || !to || from > to) return fail(res, 400, "from and to dates are required");
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_REGISTER_DAYS) return fail(res, 400, "Choose at most two months");
    const admin = isAdminRole(req.user?.role);
    const asked = String(req.query.centre || "").trim();
    const centre = admin ? (asked && asked.toLowerCase() !== "all" ? asked : null) : req.user?.centre || null;
    if (!centre && !admin) return ok(res, { from, to, vishists: [], sessions: [] });

    const [users, records, classRecords] = await Promise.all([
      User.findVishists(),
      VishistAttendance.findByDateRange(from, to, centre),
      DailySubjectAttendance.findByDateRange(from, to, centre),
    ]);
    const vishists = users
      .filter((v) => !centre || matchesCentre(v.centre, centre))
      .map((v) => ({
        id: v.id,
        name: v.name,
        centre: v.centre,
        subject: v.subject || null,
        availableDays: v.availableDays || [],
        visitTime: formatVisitTime(v.visitTime) || null,
        created_at: v.created_at,
      }));
    return ok(res, { from, to, vishists, sessions: attachStudentsPresent(records, classRecords) });
  },
  { label: "Vishist Register Error", message: "Failed to load the SATHEE VISHIST register" }
);

/**
 * PATCH /api/vishist-attendance/:id/send-back { note } (admin): a waiting
 * session goes back to the SATHEE MITRA to correct, with what to fix.
 */
exports.sendBackVishistSession = wrap(
  async (req, res) => {
    const note = String(req.body?.note || "").trim().slice(0, 300);
    if (note.length < 3) return fail(res, 400, "Write what the SATHEE MITRA should correct");
    const record = await VishistAttendance.findById(req.params.id);
    if (!record) return fail(res, 404, "Session not found");
    if (record.status !== "pending") {
      return fail(res, 400, record.status === "approved" ? "This session is already approved" : "The teacher didn't come that day");
    }
    try {
      return ok(res, { record: await VishistAttendance.sendBack(record.id, note) });
    } catch (err) {
      if (err.status === 400) return fail(res, 400, err.message);
      throw err;
    }
  },
  { label: "Send Back Session Error", message: "Failed to send the session back" }
);
