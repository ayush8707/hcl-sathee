const Student = require("../Models/Student");
const StudentFollowUp = require("../Models/StudentFollowUp");
const User = require("../Models/User");
const { fail, ok, wrap } = require("../Utils/httpResponse");
const { isAdminRole, matchesCentre } = require("../Utils/centreMatch");
const { toDateOnly } = require("../Utils/firestoreHelpers");
const { indiaDate } = require("../Utils/attendanceDates");
const { OUTCOMES, parseFollowUp } = require("../Utils/followUps");

const MAX_RANGE_DAYS = 186;

// A SATHEE MITRA may only act on students of their own centre.
const canActOn = (user, student) => isAdminRole(user?.role) || matchesCentre(student?.centre, user?.centre);

/** GET /api/student-followups?from&to[&centre] */
exports.getFollowUps = wrap(
  async (req, res) => {
    const from = toDateOnly(req.query.from);
    const to = toDateOnly(req.query.to) || from;
    if (!from || !to || from > to) return fail(res, 400, "from and to dates are required");
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_RANGE_DAYS) return fail(res, 400, "Choose at most six months");
    const isAdmin = isAdminRole(req.user?.role);
    const asked = String(req.query.centre || "").trim();
    const centre = isAdmin ? (asked && asked.toLowerCase() !== "all" ? asked : null) : req.user?.centre || null;
    if (!centre && !isAdmin) return ok(res, { followUps: [], outcomes: OUTCOMES });
    return ok(res, { followUps: await StudentFollowUp.findByRange(from, to, centre), outcomes: OUTCOMES });
  },
  { label: "Get Follow-ups Error", message: "Failed to load follow-ups" }
);

/** POST /api/student-followups { studentId, outcome, note, returnDate } */
exports.addFollowUp = wrap(
  async (req, res) => {
    const today = indiaDate();
    const parsed = parseFollowUp(req.body, today);
    if (parsed.error) return fail(res, 400, parsed.error);
    const student = await Student.findById(req.body?.studentId);
    if (!student) return fail(res, 404, "Student not found");
    if (!canActOn(req.user, student)) return fail(res, 403, "You can only follow up students of your own centre");

    const me = await User.findById(req.user?.id).catch(() => null);
    const followUp = await StudentFollowUp.create({
      studentId: student.id,
      centre: student.centre,
      date: today,
      ...parsed.value,
      createdBy: req.user?.id,
      createdByName: me?.name || req.user?.name || null,
    });

    // "Left the Kendra": take them off the class sheet and the register.
    let updated = student;
    if (parsed.value.outcome === "left") {
      updated = await Student.setStatus(student.id, { status: "left", reason: parsed.value.note, on: today });
    }
    return ok(res, { followUp, student: updated });
  },
  { label: "Add Follow-up Error", message: "Failed to save the follow-up", useErrorMessage: true }
);

/** PATCH /api/student-followups/status/:studentId { status: "left" | "active", reason } */
exports.setStudentStatus = wrap(
  async (req, res) => {
    const status = String(req.body?.status || "").trim();
    if (!["left", "active"].includes(status)) return fail(res, 400, "status must be left or active");
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    if (status === "left" && reason.length < 3) return fail(res, 400, "Write why the student left");
    const student = await Student.findById(req.params.studentId);
    if (!student) return fail(res, 404, "Student not found");
    if (!canActOn(req.user, student)) return fail(res, 403, "You can only change students of your own centre");
    const updated = await Student.setStatus(student.id, { status, reason, on: indiaDate() });
    return ok(res, { student: updated });
  },
  { label: "Student Status Error", message: "Failed to update student status", useErrorMessage: true }
);
