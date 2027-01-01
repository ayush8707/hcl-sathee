/**
 * Which one-time SQL updates (Server/supabase/*.sql) the live database is
 * still missing. A missing update makes one feature fail ("not working")
 * while everything else looks fine, so /api/health reports it.
 * Only names of SQL files are returned, never any data.
 */
const CHECKS = [
  { file: "schema.sql", table: "users", column: "last_login_at" },
  { file: "schema.sql", table: "student_id_counters", column: "kendra_id" },
  { file: "mitra_attendance_location.sql", table: "mitra_attendances", column: "departure_lat" },
  { file: "mitra_attendance_offline.sql", table: "mitra_attendances", column: "departure_sent_at" },
  { file: "mitra_attendance_late.sql", table: "mitra_attendances", column: "departure_late" },
  { file: "sathee_vishist.sql", table: "users", column: "subject" },
  { file: "class_teachers.sql", table: "timetables", column: "weeks" },
  { file: "class_teachers.sql", table: "vishist_attendances", column: "teacher_name" },
  { file: "vishist_visit_time.sql", table: "users", column: "visit_time" },
  { file: "kendra_timings.sql", table: "kendra_timings", column: "close_time" },
  { file: "kendra_timings.sql", table: "mitra_attendances", column: "early_leave_reason" },
  { file: "student_followups.sql", table: "student_followups", column: "outcome" },
  { file: "student_followups.sql", table: "students", column: "status" },
  { file: "vishist_diary.sql", table: "vishist_attendances", column: "homework" },
  { file: "vishist_feedback.sql", table: "vishist_attendances", column: "rating" },
  { file: "kendra_holidays.sql", table: "kendra_holidays", column: "centre_key" },
  { file: "vishist_review.sql", table: "vishist_attendances", column: "review_note" },
  { file: "attendance_edits.sql", table: "class_attendance_edits", column: "changes" },
  { file: "student_leaves.sql", table: "student_leaves", column: "to_date" },
];

const CACHE_MS = 10 * 60 * 1000;
let cached = null;

/** -> { missing: ["class_teachers.sql", ...] } ([] when all are run), cached 10 minutes. */
const missingDatabaseUpdates = async (supabase, { now = Date.now() } = {}) => {
  if (cached && now - cached.at < CACHE_MS) return cached.value;
  const results = await Promise.all(
    CHECKS.map(async (c) => {
      const { error } = await supabase.from(c.table).select(c.column).limit(1);
      return error ? c.file : null;
    })
  );
  const value = { missing: [...new Set(results.filter(Boolean))] };
  cached = { at: now, value };
  return value;
};

const resetDatabaseCheckCache = () => {
  cached = null;
};

module.exports = { CHECKS, missingDatabaseUpdates, resetDatabaseCheckCache };
