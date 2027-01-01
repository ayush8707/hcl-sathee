const path = require("path");
const Student = require("../Models/Student");
const SubjectPerformance = require("../Models/SubjectPerformance");
const SubjectAttendance = require("../Models/SubjectAttendance");
const DailySubjectAttendance = require("../Models/DailySubjectAttendance");
const TestSubjectMark = require("../Models/TestSubjectMark");
const { fail, ok, wrap } = require("../Utils/httpResponse");
const {
  filterByUserCentre,
  isAdminRole,
  matchesCentre,
} = require("../Utils/centreMatch");
const { toDateOnly } = require("../Utils/firestoreHelpers");
const { recomputeSubjectAttendance } = require("../Utils/recomputeSubjectAttendance");

// Prefix of the subject saved for a student sitting a whole-batch class that
// isn't one of their subjects (same text as Client/src/utils/combinedBatches.js).
const BATCH_PREFIX = "Batch: ";
const { normalizeCourseCode, resolveEnrolledSubjects } = require("../Utils/courseSubjects");
const { classDateProblem } = require("../Utils/attendanceDates");
const { summariseDailyPresence, summariseStudentDays } = require("../Utils/dailyPresence");
const AttendanceEdit = require("../Models/AttendanceEdit");
const User = require("../Models/User");
const { uploadToStorage } = require("../config/storage");

const subjectPct = (row) => {
  if (!row) return 0;
  if (row.percentage != null && Number.isFinite(Number(row.percentage))) {
    return Number(row.percentage);
  }
  if (row.totalClasses > 0) {
    return Math.round((Number(row.classesAttended || 0) / row.totalClasses) * 1000) / 10;
  }
  return (
    Number(row.monthlyAttendancePercentage ?? row.weeklyAttendancePercentage ?? row.dailyAttendancePercentage ?? 0) ||
    0
  );
};

const enrichWithSubjectMaps = (student, performances = [], attendances = [], testMarks = []) => {
  const listedSubjects =
    Array.isArray(student.subjects) && student.subjects.length
      ? student.subjects
      : [
          ...new Set([
            ...Object.keys(student.marks || {}),
            ...Object.keys(student.attendance || {}),
            ...performances.map((row) => row.subject),
            ...attendances.map((row) => row.subject),
            ...testMarks.map((row) => row.subject),
          ]),
        ].filter(Boolean);

  const subjects = resolveEnrolledSubjects(student.course, listedSubjects);
  const marks = {};
  const attendance = {};

  for (const subject of subjects) {
    marks[subject] = Number(student.marks?.[subject]) || 0;
    attendance[subject] = Number(student.attendance?.[subject]) || 0;
  }

  for (const perf of performances) {
    if (Object.prototype.hasOwnProperty.call(marks, perf.subject)) {
      marks[perf.subject] = Number(perf.marks) || 0;
    }
  }

  // Integrate test marks with calculated percentages
  const subjectPercentages = {};
  for (const testMark of testMarks) {
    if (testMark.subject && testMark.subjectPercentage != null) {
      subjectPercentages[testMark.subject] = Number(testMark.subjectPercentage);
    }
  }

  for (const att of attendances) {
    if (Object.prototype.hasOwnProperty.call(attendance, att.subject)) {
      attendance[att.subject] = subjectPct(att);
    }
  }

  // Calculate overall percentage as average of subject percentages from test marks
  const percentageValues = Object.values(subjectPercentages);
  const overallPercentage =
    percentageValues.length > 0
      ? Math.round((percentageValues.reduce((a, b) => a + b, 0) / percentageValues.length) * 10) / 10
      : null;

  return {
    ...student,
    course: normalizeCourseCode(student.course) || student.course,
    subjects,
    marks,
    attendance,
    performances,
    attendances,
    testMarks,
    subjectPercentages,
    overallPercentage,
  };
};

const requireStudent = async (res, studentId) => {
  const student = await Student.findById(studentId);
  if (!student) {
    fail(res, 404, "Student not found");
    return null;
  }
  return student;
};

const assertCentreAccess = (req, centre) => {
  if (isAdminRole(req.user?.role)) return true;
  if (!req.user?.centre) return false;
  return matchesCentre(centre, req.user.centre);
};

exports.getStudentsWithPerformance = wrap(
  async (req, res) => {
    const students = filterByUserCentre(await Student.findAll(), req.user);
    const studentIds = students.map((student) => Number(student.id) || student.id);

    const [performancesByStudent, attendancesByStudent, testMarksByStudent] = await Promise.all([
      SubjectPerformance.findByStudentIds(studentIds),
      SubjectAttendance.findByStudentIds(studentIds),
      TestSubjectMark.findByStudentIds(studentIds),
    ]);

    const enriched = students.map((student) => {
      const studentKey = String(Number(student.id) || student.id);
      return enrichWithSubjectMaps(
        student,
        performancesByStudent.get(studentKey) || [],
        attendancesByStudent.get(studentKey) || [],
        testMarksByStudent.get(studentKey) || []
      );
    });

    return ok(res, { students: enriched });
  },
  { label: "Get Students with Performance Error", message: "Failed to fetch performance details" }
);

exports.addSubjectPerformance = wrap(
  async (req, res) => {
    const { studentId, subject, marks, maxMarks, grade, remarks } = req.body;

    if (!studentId || !subject || marks === undefined) {
      return fail(res, 400, "Student ID, subject, and marks are required");
    }

    const student = await requireStudent(res, studentId);
    if (!student) return;

    const performance = await SubjectPerformance.create({
      studentId: student.id,
      subject,
      marks,
      maxMarks: maxMarks || 100,
      grade: grade || null,
      remarks: remarks || null,
    });

    return ok(res, 201, { performance });
  },
  { label: "Add Subject Performance Error", message: "Failed to add performance record" }
);

exports.addSubjectAttendance = wrap(
  async (req, res) => {
    const {
      studentId,
      subject,
      dailyAttendancePercentage,
      weeklyAttendancePercentage,
      monthlyAttendancePercentage,
      attendancePercentage,
      totalClasses,
      classesAttended,
    } = req.body;

    if (!studentId || !subject) {
      return fail(res, 400, "Student ID and subject are required");
    }

    const student = await requireStudent(res, studentId);
    if (!student) return;

    const daily = dailyAttendancePercentage ?? attendancePercentage ?? 0;
    const weekly = weeklyAttendancePercentage ?? attendancePercentage ?? 0;
    const monthly = monthlyAttendancePercentage ?? attendancePercentage ?? 0;

    const attendance = await SubjectAttendance.upsertTotals({
      studentId: student.id,
      subject,
      totalClasses: totalClasses || 0,
      classesAttended: classesAttended || 0,
      percentage:
        attendancePercentage ??
        monthlyAttendancePercentage ??
        weeklyAttendancePercentage ??
        dailyAttendancePercentage ??
        undefined,
    });

    if (
      dailyAttendancePercentage != null ||
      weeklyAttendancePercentage != null ||
      monthlyAttendancePercentage != null
    ) {
      const found = await SubjectAttendance.findByStudentAndSubject(
        student.id,
        subject
      );
      if (found) {
        const updated = await SubjectAttendance.updatePercentages(student.id, subject, {
          daily,
          weekly,
          monthly,
        });
        return ok(res, 201, { attendance: updated });
      }
    }

    return ok(res, 201, { attendance });
  },
  { label: "Add Subject Attendance Error", message: "Failed to add attendance record" }
);

exports.getDailySubjectAttendance = wrap(
  async (req, res) => {
    const date = toDateOnly(req.query.date);
    const subject = String(req.query.subject || "").trim();
    const time = String(req.query.time || "").trim();
    const centreQuery = String(req.query.centre || "").trim() || null;

    if (!date || !subject) {
      return fail(res, 400, "date (YYYY-MM-DD) and subject are required");
    }

    const centreFilter = isAdminRole(req.user?.role)
      ? centreQuery
      : req.user?.centre || null;

    if (!isAdminRole(req.user?.role) && !centreFilter) {
      return fail(res, 403, "Centre is required for this role");
    }

    const records = await DailySubjectAttendance.findByDateSubjectTime({
      date,
      subject,
      time,
      centre: centreFilter,
    });

    return ok(res, { records, date, subject, time });
  },
  {
    label: "Get Daily Subject Attendance Error",
    message: "Failed to fetch daily subject attendance",
  }
);

const uploadClassPhoto = async (file, date, subject, time) => {
  if (!file?.buffer?.length) {
    throw new Error("Photo file is required");
  }

  const originalName = String(file.originalname || "photo").trim();
  const ext = path.extname(originalName).toLowerCase() || ".jpg";
  const safeExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext) ? ext : ".jpg";
  const storagePath = `class-attendance/${date}/${subject.replace(/[^a-zA-Z0-9]+/g, "-")}/${String(time || "notime").replace(/[^a-zA-Z0-9]+/g, "-")}-${Date.now()}${safeExt}`;

  const uploadResult = await uploadToStorage(storagePath, file.buffer, {
    contentType: file.mimetype || "image/jpeg",
  });

  return {
    photoUrl: uploadResult.url,
    photoPath: uploadResult.storagePath,
  };
};

exports.saveDailySubjectAttendance = wrap(
  async (req, res) => {
    const {
      date,
      subject,
      time = "",
      course = null,
      centre = null,
      topic = null,
      records,
    } = req.body || {};

    const dateOnly = toDateOnly(date);
    const subjectName = String(subject || "").trim();
    const timeKey = String(time || "").trim();
    const topicText = String(topic || "").trim() || null;

    if (!dateOnly || !subjectName) {
      return fail(res, 400, "date and subject are required");
    }
    // A SATHEE MITRA can mark today, or a forgotten class up to 2 days late.
    if (!isAdminRole(req.user?.role)) {
      const problem = classDateProblem(dateOnly);
      if (problem) return fail(res, 400, problem);
    }

    let attendanceRecords = records;
    if (!Array.isArray(attendanceRecords)) {
      try {
        attendanceRecords = JSON.parse(String(records || "[]"));
      } catch (err) {
        attendanceRecords = [];
      }
    }

    if (!Array.isArray(attendanceRecords) || attendanceRecords.length === 0) {
      return fail(res, 400, "records array is required");
    }

    let photoFields = {};
    if (req.file) {
      photoFields = await uploadClassPhoto(req.file, dateOnly, subjectName, timeKey);
    }

    const saved = [];
    const errors = [];
    const touchedPairs = new Map();
    const studentIds = [
      ...new Set(
        attendanceRecords
          .map((row) => row?.studentId)
          .filter((studentId) => studentId != null && studentId !== "")
          .map((studentId) => String(studentId))
      ),
    ];
    const studentsById = new Map(
      (await Promise.all(
        Array.from({ length: Math.ceil(studentIds.length / 30) }, (_, index) =>
          studentIds.slice(index * 30, index * 30 + 30)
        ).filter((chunk) => chunk.length)
          .map((chunk) => Student.findByIds(chunk)))
      )
        .flat()
        .map((student) => [String(student.id), student])
    );

    // Already saved? Then this is a correction: note every mark that changes.
    const classKey = (id, subject) => `${id}|${String(subject).trim().toLowerCase()}`;
    let beforeRows = [];
    try {
      beforeRows = await DailySubjectAttendance.findByDateRange(dateOnly, dateOnly, null);
    } catch (error) {
      // Only the change record depends on this; the save goes ahead.
      console.warn("Could not read the class's saved marks:", error.message);
    }
    const before = new Map(
      beforeRows
        .filter((r) => String(r.time || "").trim() === timeKey)
        .map((r) => [classKey(r.studentId, r.subject), r.status])
    );
    const changes = [];
    let editCentre = centre || null;

    for (const row of attendanceRecords) {
      const studentId = row?.studentId;
      if (studentId == null || studentId === "") {
        errors.push({ studentId, message: "studentId is required" });
        continue;
      }

      const student = studentsById.get(String(studentId));
      if (!student) {
        errors.push({ studentId, message: "Student not found" });
        continue;
      }

      if (!assertCentreAccess(req, student.centre)) {
        errors.push({ studentId, message: "Centre access denied for this student" });
        continue;
      }

      // In a combined batch (IBPS / RRB students sitting the SSC class) a row
      // names the student's own subject, e.g. RRB "Mathematics" for SSC
      // "Quantitative Aptitude", so their reports stay under their subjects.
      const rowSubject = String(row.subject || "").trim() || subjectName;

      const enrolled =
        Array.isArray(student.subjects) && student.subjects.length
          ? student.subjects.map((s) => String(s).trim().toLowerCase())
          : Object.keys(student.attendance || {}).map((s) => s.toLowerCase());

      // A whole-batch class: a student who sits it without studying the
      // subject (a JEE student in "Biology (JEE+NEET)") is saved as
      // "Batch: Biology". It shows they were present but is kept out of their
      // own subjects' attendance %.
      const isBatchRow = rowSubject.toLowerCase() === `${BATCH_PREFIX}${subjectName}`.toLowerCase();

      if (
        !isBatchRow &&
        enrolled.length > 0 &&
        !enrolled.includes(rowSubject.toLowerCase())
      ) {
        errors.push({
          studentId,
          message: `Student is not enrolled in subject ${rowSubject}`,
        });
        continue;
      }

      const previous = before.get(classKey(student.id, rowSubject));
      if (previous && previous !== row.status) {
        changes.push({ studentId: String(student.id), name: student.name, subject: rowSubject, from: previous, to: row.status });
        editCentre = editCentre || student.centre;
      }

      try {
        const log = await DailySubjectAttendance.upsert({
          studentId: student.id,
          name: row.name || student.name,
          centre: centre || student.centre,
          // A student from another course sitting this class keeps their own course.
          course:
            course && normalizeCourseCode(course) !== normalizeCourseCode(student.course)
              ? student.course || course
              : course || student.course,
          subject: rowSubject,
          topic: topicText,
          date: dateOnly,
          time: timeKey,
          status: row.status,
          ...photoFields,
        });
        saved.push(log);
        if (!isBatchRow) touchedPairs.set(`${student.id}::${rowSubject}`, {
          studentId: student.id,
          subject: rowSubject,
        });
      } catch (error) {
        errors.push({
          studentId,
          message: error.message || "Failed to save attendance",
        });
      }
    }

    const aggregates = [];
    for (const pair of touchedPairs.values()) {
      aggregates.push(await recomputeSubjectAttendance(pair.studentId, pair.subject));
    }

    // A saved class corrected: keep who changed what, for the admin.
    let edit = null;
    if (changes.length) {
      let me = null;
      try {
        me = await User.findById(req.user?.id);
      } catch {
        me = null;
      }
      edit = await AttendanceEdit.create({
        centre: editCentre,
        date: dateOnly,
        subject: subjectName,
        time: timeKey,
        editedBy: req.user?.id,
        editedByName: me?.name || null,
        changes,
      });
    }

    return ok(res, {
      message: "Daily subject attendance saved",
      date: dateOnly,
      subject: subjectName,
      time: timeKey,
      topic: topicText,
      savedCount: saved.length,
      records: saved,
      aggregates,
      errors,
      changed: changes.length,
      edit,
    });
  },
  {
    label: "Save Daily Subject Attendance Error",
    message: "Failed to save daily subject attendance",
    useErrorMessage: true,
  }
);

const getDateRangeForPeriod = (period, anchorDate) => {
  const anchor = new Date(`${anchorDate}T00:00:00`);
  if (Number.isNaN(anchor.getTime())) return { from: anchorDate, to: anchorDate };

  if (period === "weekly") {
    const day = anchor.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const monday = new Date(anchor);
    monday.setDate(anchor.getDate() + mondayOffset);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { from: toDateOnly(monday), to: toDateOnly(sunday) };
  }

  if (period === "monthly") {
    const from = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const to = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    return { from: toDateOnly(from), to: toDateOnly(to) };
  }

  return { from: anchorDate, to: anchorDate };
};

const enumerateDates = (from, to) => {
  const dates = [];
  const cursor = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  while (cursor <= end) {
    dates.push(toDateOnly(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

exports.getAttendanceSummary = wrap(
  async (req, res) => {
    const period = ["daily", "weekly", "monthly"].includes(req.query.period)
      ? req.query.period
      : "daily";
    const centre = req.query.centre || null;
    const anchorDate = toDateOnly(req.query.date) || toDateOnly(new Date());

    const { from, to } = getDateRangeForPeriod(period, anchorDate);
    const records =
      period === "daily"
        ? await DailySubjectAttendance.findByDate(anchorDate, centre)
        : await DailySubjectAttendance.findByDateRange(from, to, centre);

    const allStudents = await Student.findAll();
    const centreStudents = centre
      ? allStudents.filter((s) => matchesCentre(s.centre, centre))
      : allStudents;
    const totalStudents = centreStudents.length;

    if (period === "daily") {
      const presentIds = new Set(
        records.filter((r) => r.status === "present").map((r) => String(r.studentId))
      );
      const presentCount = presentIds.size;
      const absentCount = Math.max(totalStudents - presentCount, 0);
      const percentage = totalStudents > 0 ? Math.round((presentCount / totalStudents) * 100) : 0;

      return ok(res, { period, from, to, totalStudents, presentCount, absentCount, percentage });
    }

    // Weekly/monthly: average each individual day's attendance % across the
    // FULL fixed period length (always 7 for week, real day-count for month).
    // A day with no records counts as 0% — never skipped, never excluded.
    const recordsByDate = {};
    for (const r of records) {
      if (!recordsByDate[r.date]) recordsByDate[r.date] = [];
      recordsByDate[r.date].push(r);
    }

    const allDates = enumerateDates(from, to);
    const dailyPercentages = allDates.map((date) => {
      const dayRecords = recordsByDate[date] || [];
      const presentIdsForDay = new Set(
        dayRecords.filter((r) => r.status === "present").map((r) => String(r.studentId))
      );
      return totalStudents > 0 ? (presentIdsForDay.size / totalStudents) * 100 : 0;
    });

    const percentage =
      dailyPercentages.length > 0
        ? Math.round(dailyPercentages.reduce((sum, p) => sum + p, 0) / dailyPercentages.length)
        : 0;

    const presentCount = Math.round((percentage / 100) * totalStudents);
    const absentCount = Math.max(totalStudents - presentCount, 0);

    return ok(res, { period, from, to, totalStudents, presentCount, absentCount, percentage });
  },
  { label: "Attendance Summary Error", message: "Failed to load attendance summary" }
);

exports.getAttendanceRange = wrap(
  async (req, res) => {
    const from = toDateOnly(req.query.from || req.query.date) || null;
    const to = toDateOnly(req.query.to || req.query.date) || from;
    const centre = req.query.centre || null;

    if (!from || !to) {
      return fail(res, 400, "from and to dates are required");
    }

    const allStudents = await Student.findAll();
    const centreStudents = centre
      ? allStudents.filter((s) => matchesCentre(s.centre, centre))
      : allStudents;
    const totalStudents = centreStudents.length;

    const records = await DailySubjectAttendance.findByDateRange(from, to, centre);
    const recordsByDate = new Map();
    for (const row of records) {
      const dateKey = row.date;
      if (!recordsByDate.has(dateKey)) recordsByDate.set(dateKey, []);
      recordsByDate.get(dateKey).push(row);
    }

    const days = enumerateDates(from, to).map((date) => {
      const dayRecords = recordsByDate.get(date) || [];
      const presentIds = new Set(
        dayRecords.filter((r) => r.status === "present").map((r) => String(r.studentId))
      );
      const presentCount = presentIds.size;
      const percentage = totalStudents > 0 ? Math.round((presentCount / totalStudents) * 100) : 0;
      return { date, presentCount, totalStudents, percentage };
    });

    return ok(res, { days });
  },
  { label: "Attendance Range Error", message: "Failed to load attendance range" }
);

/**
 * Raw per-record daily attendance for a date range — used by the Centre
 * Report to compute per-student, per-course attendance %. Unlike
 * getAttendanceRange (which only returns centre-wide daily totals), this
 * hands back the individual student rows so the client can group them.
 */
/**
 * GET /api/students/performance/attendance-history/:studentId?from&to
 * One student's class attendance, class by class (date, time, subject,
 * present/absent, topic). Non-admins only for students of their own centre.
 */
exports.getStudentAttendanceHistory = wrap(
  async (req, res) => {
    const studentId = String(req.params.studentId || "").trim();
    if (!studentId) return fail(res, 400, "studentId is required");
    const [student] = await Student.findByIds([studentId]);
    if (!student) return fail(res, 404, "Student not found");
    if (!assertCentreAccess(req, student.centre)) return fail(res, 403, "Access denied for this student");

    const from = toDateOnly(req.query.from) || "0000-01-01";
    const to = toDateOnly(req.query.to) || "9999-12-31";
    const records = (await DailySubjectAttendance.findByStudentId(student.id))
      .filter((r) => r.date >= from && r.date <= to)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.time).localeCompare(String(b.time)))
      .map(({ id, date, time, subject, status, topic, course }) => ({ id, date, time, subject, status, topic, course }));
    return ok(res, { student: { id: student.id, name: student.name, course: student.course, centre: student.centre }, from, to, records });
  },
  { label: "Student Attendance History Error", message: "Failed to load the student's attendance" }
);

exports.getAttendanceDetail = wrap(
  async (req, res) => {
    const from = toDateOnly(req.query.from);
    const to = toDateOnly(req.query.to) || from;
    // Admins may ask for any centre; everyone else only sees their own.
    const centre = isAdminRole(req.user?.role) ? req.query.centre || null : req.user?.centre || null;

    if (!from || !to) {
      return fail(res, 400, "from and to dates are required");
    }
    if (!centre && !isAdminRole(req.user?.role)) {
      return ok(res, { from, to, records: [] });
    }

    const records = await DailySubjectAttendance.findByDateRange(from, to, centre);
    return ok(res, { from, to, records });
  },
  { label: "Attendance Detail Error", message: "Failed to load attendance detail" }
);

/**
 * Students present / absent per day for a date range (Progress and Analytics
 * -> Daily Attendance). Admins may pass centre=all to compare every centre;
 * everyone else only gets their own centre.
 */
const MAX_DAILY_RANGE_DAYS = 186;

/** from/to/centre for the daily views, or { error }. Admins may ask for "all". */
const dailyQuery = (req) => {
  const from = toDateOnly(req.query.from);
  const to = toDateOnly(req.query.to) || from;
  if (!from || !to || from > to) return { error: "from and to dates are required" };
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
  if (days > MAX_DAILY_RANGE_DAYS) return { error: "Choose at most six months" };
  const isAdmin = isAdminRole(req.user?.role);
  const asked = String(req.query.centre || "").trim();
  const centre = isAdmin ? (asked && asked.toLowerCase() !== "all" ? asked : null) : req.user?.centre || null;
  return { from, to, centre, empty: !centre && !isAdmin };
};

exports.getDailyPresence = wrap(
  async (req, res) => {
    const q = dailyQuery(req);
    if (q.error) return fail(res, 400, q.error);
    if (q.empty) return ok(res, { from: q.from, to: q.to, days: [] });
    const records = await DailySubjectAttendance.findByDateRange(q.from, q.to, q.centre);
    return ok(res, { from: q.from, to: q.to, days: summariseDailyPresence(records) });
  },
  { label: "Daily Presence Error", message: "Failed to load daily attendance" }
);

/**
 * Each student's present / absent per day (Progress and Analytics -> Student
 * Register). Same access as daily-presence.
 */
exports.getStudentDays = wrap(
  async (req, res) => {
    const q = dailyQuery(req);
    if (q.error) return fail(res, 400, q.error);
    if (q.empty) return ok(res, { from: q.from, to: q.to, days: [] });
    const records = await DailySubjectAttendance.findByDateRange(q.from, q.to, q.centre);
    return ok(res, { from: q.from, to: q.to, days: summariseStudentDays(records) });
  },
  { label: "Student Days Error", message: "Failed to load student attendance" }
);

/** GET /api/students/performance/attendance-edits?from&to[&centre]: saved classes that were corrected. */
exports.getAttendanceEdits = wrap(
  async (req, res) => {
    const q = dailyQuery(req);
    if (q.error) return fail(res, 400, q.error);
    if (q.empty) return ok(res, { edits: [] });
    return ok(res, { edits: await AttendanceEdit.findByRange(q.from, q.to, q.centre) });
  },
  { label: "Attendance Edits Error", message: "Failed to load attendance changes" }
);
