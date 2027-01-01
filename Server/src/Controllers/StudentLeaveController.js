const Student = require("../Models/Student");
const StudentLeave = require("../Models/StudentLeave");
const User = require("../Models/User");
const { fail, ok, wrap } = require("../Utils/httpResponse");
const { isAdminRole, matchesCentre } = require("../Utils/centreMatch");
const { toDateOnly } = require("../Utils/firestoreHelpers");
const { indiaDate } = require("../Utils/attendanceDates");
const { REASONS, parseLeave } = require("../Utils/studentLeaves");

const rethrow400 = (res, err) => {
  if (err.status === 400) return fail(res, 400, err.message);
  throw err;
};

/** GET /api/student-leaves?from&to[&centre]: leaves overlapping the dates (own centre unless admin). */
exports.getLeaves = wrap(
  async (req, res) => {
    const from = toDateOnly(req.query.from);
    const to = toDateOnly(req.query.to) || from;
    if (!from || !to || from > to) return fail(res, 400, "from and to dates are required");
    const admin = isAdminRole(req.user?.role);
    const asked = String(req.query.centre || "").trim();
    const centre = admin ? (asked && asked.toLowerCase() !== "all" ? asked : null) : req.user?.centre || null;
    if (!centre && !admin) return ok(res, { leaves: [], reasons: REASONS });
    return ok(res, { leaves: await StudentLeave.findOverlapping(from, to, centre), reasons: REASONS });
  },
  { label: "Get Student Leaves Error", message: "Failed to load student leaves" }
);

/**
 * POST /api/student-leaves { studentIds, from, to, reason, note }
 * The SATHEE MITRA: own centre's students, waits for the admin. The admin:
 * approved straight away.
 */
exports.addLeave = wrap(
  async (req, res) => {
    const admin = isAdminRole(req.user?.role);
    const parsed = parseLeave(req.body, indiaDate(), { admin });
    if (parsed.error) return fail(res, 400, parsed.error);
    const students = (await Student.findByIds(parsed.value.ids)).filter(Boolean);
    if (students.length !== parsed.value.ids.length) return fail(res, 404, "Student not found");
    if (!admin && students.some((s) => !matchesCentre(s.centre, req.user?.centre))) {
      return fail(res, 403, "You can only mark students of your own centre");
    }
    let me = null;
    try {
      me = await User.findById(req.user?.id);
    } catch {
      me = null;
    }
    const now = new Date().toISOString();
    try {
      const leaves = await StudentLeave.createMany(
        students.map((s) => ({
          student_id: Number(s.id) || s.id,
          centre: s.centre,
          from_date: parsed.value.from,
          to_date: parsed.value.to,
          reason: parsed.value.reason,
          note: parsed.value.note,
          status: admin ? "approved" : "pending",
          created_by: Number(req.user?.id) || null,
          created_by_name: me?.name || null,
          ...(admin ? { approved_by: Number(req.user?.id) || null, approved_at: now } : {}),
        }))
      );
      return ok(res, { leaves });
    } catch (err) {
      return rethrow400(res, err);
    }
  },
  { label: "Add Student Leave Error", message: "Failed to save the leave" }
);

/** PATCH /api/student-leaves/:id/review { status: "approved" | "rejected", note } (admin). */
exports.reviewLeave = wrap(
  async (req, res) => {
    const status = String(req.body?.status || "").trim();
    if (!["approved", "rejected"].includes(status)) return fail(res, 400, "status must be approved or rejected");
    const note = String(req.body?.note || "").trim().slice(0, 200);
    if (status === "rejected" && note.length < 3) return fail(res, 400, "Write why it is rejected");
    try {
      const leave = await StudentLeave.findById(req.params.id);
      if (!leave) return fail(res, 404, "Leave not found");
      return ok(res, { leave: await StudentLeave.review(leave.id, { status, reviewNote: note || null, approvedBy: req.user?.id }) });
    } catch (err) {
      return rethrow400(res, err);
    }
  },
  { label: "Review Student Leave Error", message: "Failed to update the leave" }
);

/** DELETE /api/student-leaves/:id: the SATHEE MITRA removes their own centre's waiting one; the admin any. */
exports.removeLeave = wrap(
  async (req, res) => {
    try {
      const leave = await StudentLeave.findById(req.params.id);
      if (!leave) return fail(res, 404, "Leave not found");
      if (!isAdminRole(req.user?.role)) {
        if (!matchesCentre(leave.centre, req.user?.centre)) return fail(res, 403, "You can only change your own centre's students");
        if (leave.status === "approved") return fail(res, 400, "This leave is approved; ask the admin to remove it");
      }
      await StudentLeave.remove(leave.id);
      return ok(res, { message: "Leave removed" });
    } catch (err) {
      return rethrow400(res, err);
    }
  },
  { label: "Remove Student Leave Error", message: "Failed to remove the leave" }
);
