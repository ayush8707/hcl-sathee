const { getSupabase, assertNoError, selectAllRows } = require("../config/supabase");
const { uploadToStorage } = require("../config/storage");
const path = require("path");
const { toDate } = require("../Utils/firestoreHelpers");

const TABLE = "vishist_attendances";

const uploadPhoto = async (file, vishistUserId, date) => {
  const ext = path.extname(file.originalname || "").toLowerCase() || ".jpg";
  const safeExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext) ? ext : ".jpg";
  const storagePath = `vishist-attendance/${vishistUserId}/${date}/${Date.now()}${safeExt}`;
  return uploadToStorage(storagePath, file.buffer, { contentType: file.mimetype || "image/jpeg" });
};

const toApiRecord = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    vishistUserId: row.vishist_user_id ?? null,
    vishistName: row.vishist_name ?? null,
    vishistEmail: row.vishist_email ?? null,
    centre: row.centre ?? null,
    subject: row.subject ?? null,
    topicTaught: row.topic_taught ?? null,
    // Teaching diary (vishist_diary.sql).
    chapter: row.chapter ?? null,
    homework: row.homework ?? null,
    // "Did the students understand?" 1-5 + comment (vishist_feedback.sql).
    rating: row.rating ?? null,
    feedback: row.feedback ?? null,
    // Sent back by the admin to correct (vishist_review.sql); cleared on edit or approval.
    reviewNote: row.review_note ?? null,
    reviewedAt: toDate(row.reviewed_at),
    photoUrl: row.photo_url ?? null,
    photoPath: row.photo_path ?? null,
    markedByUserId: row.marked_by_user_id ?? null,
    markedByName: row.marked_by_name ?? null,
    date: row.date ?? null,
    created_at: toDate(row.created_at),
    status: row.status || "pending",
    approvedByUserId: row.approved_by_user_id ?? null,
    approvedAt: toDate(row.approved_at),
    // Set for a teacher marked per class from the timetable.
    timeSlot: row.time_slot ?? null,
    teacherName: row.teacher_name ?? null,
  };
};

const create = async ({
  vishistUserId,
  vishistName,
  vishistEmail,
  centre,
  subject,
  topicTaught,
  chapter = "",
  homework = "",
  rating = null,
  feedback = "",
  date,
  file,
  markedByUserId,
  markedByName,
  timeSlot,
  came = true,
}) => {
  if (!vishistUserId || !date) {
    throw new Error("vishistUserId and date are required");
  }

  // One answer per Vishist per day.
  const { data: existing, error: existingError } = await getSupabase()
    .from(TABLE)
    .select("id, status")
    .eq("vishist_user_id", Number(vishistUserId) || vishistUserId)
    .eq("date", date)
    .limit(1);
  assertNoError(existingError, "Failed to check vishist attendance");
  if (existing?.length) {
    const err = new Error("This visit has already been recorded");
    err.status = 409;
    throw err;
  }

  let photoUrl = null;
  let photoPath = null;
  if (came && file?.buffer?.length) {
    const uploaded = await uploadPhoto(file, vishistUserId, date);
    photoUrl = uploaded.url;
    photoPath = uploaded.storagePath;
  }

  const payload = {
    vishist_user_id: Number(vishistUserId) || vishistUserId,
    vishist_name: vishistName || null,
    vishist_email: vishistEmail || null,
    centre: centre || null,
    subject: subject || null,
    topic_taught: came ? topicTaught || null : null,
    photo_url: photoUrl,
    photo_path: photoPath,
    marked_by_user_id: markedByUserId ?? null,
    marked_by_name: markedByName || null,
    date,
    // "absent": the Vishist didn't come; nothing to approve.
    status: came ? "pending" : "absent",
  };
  if (timeSlot) payload.time_slot = timeSlot;
  if (came && chapter) payload.chapter = chapter;
  if (came && homework) payload.homework = homework;
  if (came && rating) payload.rating = rating;
  if (came && feedback) payload.feedback = feedback;

  const insert = (body) => getSupabase().from(TABLE).insert(body).select("*").single();
  let { data, error } = await insert(payload);
  if (error && /chapter|homework|rating|feedback/i.test(error.message || "")) {
    // vishist_diary.sql / vishist_feedback.sql not run yet: save the visit itself.
    delete payload.chapter;
    delete payload.homework;
    delete payload.rating;
    delete payload.feedback;
    ({ data, error } = await insert(payload));
  }
  if (error && payload.time_slot && /time_slot/i.test(error.message || "")) {
    // class_teachers.sql not run yet: save the visit without its time.
    delete payload.time_slot;
    ({ data, error } = await insert(payload));
  }
  assertNoError(error, "Failed to create vishist attendance");
  return toApiRecord(data);
};

const approve = async (recordId, approvedByUserId) => {
  const supabase = getSupabase();
  const { data: existing, error: fetchError } = await supabase
    .from(TABLE)
    .select("*")
    .eq("id", recordId)
    .maybeSingle();
  assertNoError(fetchError, "Failed to find vishist attendance record");

  if (!existing) {
    const err = new Error("Vishist attendance record not found");
    err.status = 404;
    throw err;
  }
  if (existing.status === "absent") {
    const err = new Error("The Vishist didn't come that day, so there is nothing to approve");
    err.status = 400;
    throw err;
  }
  if (existing.status === "approved") {
    const err = new Error("This attendance is already approved");
    err.status = 400;
    throw err;
  }
  // The teaching diary must be filled before a session is approved.
  if (!String(existing.topic_taught || "").trim()) {
    const err = new Error("Add what was taught in this session before approving it (Progress and Analytics -> SATHEE VISHIST -> Teaching diary)");
    err.status = 400;
    throw err;
  }

  const approved = { status: "approved", approved_by_user_id: approvedByUserId, approved_at: new Date().toISOString() };
  const save = (patch) => supabase.from(TABLE).update(patch).eq("id", recordId).select("*").single();
  let { data, error } = await save({ ...approved, review_note: null, reviewed_at: new Date().toISOString() });
  // vishist_review.sql not run yet: approve all the same.
  if (error && /review_note|reviewed_at/i.test(error.message || "")) ({ data, error } = await save(approved));
  assertNoError(error, "Failed to approve vishist attendance");
  return toApiRecord(data);
};

const findByDate = async (date, centre = null, status = null) => {
  let query = getSupabase().from(TABLE).select("*").eq("date", date).order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);

  const { data, error } = await query;
  assertNoError(error, "Failed to load vishist attendance");
  let rows = (data || []).map(toApiRecord);
  if (centre) {
    const { matchesCentre } = require("../Utils/centreMatch");
    rows = rows.filter((r) => matchesCentre(r.centre, centre));
  }
  return rows;
};

const findByDateRange = async (fromDate, toDateArg, centre = null, status = null) => {
  const data = await selectAllRows(() => {
    let query = getSupabase().from(TABLE).select("*").gte("date", fromDate).lte("date", toDateArg);
    if (status) query = query.eq("status", status);
    return query;
  }, "Failed to load vishist attendance");
  // Newest first, as before.
  let rows = data
    .map(toApiRecord)
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  if (centre) {
    const { matchesCentre } = require("../Utils/centreMatch");
    rows = rows.filter((r) => matchesCentre(r.centre, centre));
  }
  return rows;
};

const { getCanonicalCentreKey } = require("../Utils/centreMatch");
const { teacherKey } = require("../Utils/teacherNames");

/**
 * A visiting teacher marked for one class (date + time slot) from the class
 * card. One answer per teacher per class. `vishist` is the matched SATHEE
 * Vishist user, if any.
 */
const createClassVisit = async ({
  teacherName,
  vishist,
  centre,
  subject,
  date,
  timeSlot,
  came,
  markedByUserId,
  markedByName,
  topicTaught = "",
  chapter = "",
  homework = "",
  rating = null,
  feedback = "",
}) => {
  const sameDay = (await findByDate(date, centre)).filter((r) => r.timeSlot);
  const duplicate = sameDay.find(
    (r) =>
      String(r.timeSlot) === String(timeSlot) &&
      getCanonicalCentreKey(r.centre) === getCanonicalCentreKey(centre) &&
      teacherKey(r.teacherName || r.vishistName) === teacherKey(teacherName)
  );
  if (duplicate) {
    const err = new Error("This teacher has already been marked for this class");
    err.status = 409;
    err.record = duplicate;
    throw err;
  }

  const payload = {
    vishist_user_id: vishist ? Number(vishist.id) || vishist.id : null,
    vishist_name: vishist?.name || teacherName,
    vishist_email: vishist?.email || null,
    teacher_name: teacherName,
    time_slot: timeSlot,
    centre: centre || null,
    subject: subject || null,
    topic_taught: came ? topicTaught || null : null,
    marked_by_user_id: markedByUserId ?? null,
    marked_by_name: markedByName || null,
    date,
    status: came ? "pending" : "absent",
  };
  if (came && chapter) payload.chapter = chapter;
  if (came && homework) payload.homework = homework;
  if (came && rating) payload.rating = rating;
  if (came && feedback) payload.feedback = feedback;
  const insert = (body) => getSupabase().from(TABLE).insert(body).select("*").single();
  let { data, error } = await insert(payload);
  if (error && /chapter|homework|rating|feedback/i.test(error.message || "")) {
    delete payload.chapter;
    delete payload.homework;
    delete payload.rating;
    delete payload.feedback;
    ({ data, error } = await insert(payload));
  }
  if (error && /time_slot|teacher_name|vishist_user_id/i.test(error.message || "")) {
    const err = new Error(
      "Teacher attendance needs a one-time database update: run Server/supabase/class_teachers.sql in Supabase."
    );
    err.status = 400;
    throw err;
  }
  assertNoError(error, "Failed to save teacher attendance");
  return toApiRecord(data);
};

/** Records for these Vishists from `fromDate` on (for working out due visits). */
const findForVishists = async (vishistIds, fromDate) => {
  if (!vishistIds.length) return [];
  const rows = await selectAllRows(
    () =>
      getSupabase()
        .from(TABLE)
        .select("*")
        .in("vishist_user_id", vishistIds)
        .gte("date", fromDate),
    "Failed to load vishist attendance"
  );
  return rows.map(toApiRecord);
};

const findById = async (id) => {
  const { data, error } = await getSupabase().from(TABLE).select("*").eq("id", id).maybeSingle();
  assertNoError(error, "Failed to find vishist attendance record");
  return toApiRecord(data);
};

/** Fill in or correct what was taught in a session. */
const updateDiary = async (id, { topicTaught, chapter, homework, rating = null, feedback = "" }) => {
  const patch = {
    topic_taught: topicTaught || null,
    chapter: chapter || null,
    homework: homework || null,
    rating: rating || null,
    feedback: feedback || null,
  };
  const save = (body) => getSupabase().from(TABLE).update(body).eq("id", id).select("*").single();
  // Corrected: the admin's "send back" note is done with.
  let { data, error } = await save({ ...patch, review_note: null });
  if (error && /review_note/i.test(error.message || "")) ({ data, error } = await save(patch));
  if (error && /rating|feedback/i.test(error.message || "")) {
    const err = new Error("Session feedback needs a one-time database update: run Server/supabase/vishist_feedback.sql in Supabase.");
    err.status = 400;
    throw err;
  }
  if (error && /chapter|homework/i.test(error.message || "")) {
    const err = new Error("The teaching diary needs a one-time database update: run Server/supabase/vishist_diary.sql in Supabase.");
    err.status = 400;
    throw err;
  }
  assertNoError(error, "Failed to save the session details");
  return toApiRecord(data);
};

/** The admin sends a waiting session back to the SATHEE MITRA with what to correct. */
const sendBack = async (id, note) => {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .update({ review_note: note, reviewed_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  if (error && /review_note|reviewed_at/i.test(error.message || "")) {
    const err = new Error("Sending back needs a one-time database update: run Server/supabase/vishist_review.sql in Supabase.");
    err.status = 400;
    throw err;
  }
  assertNoError(error, "Failed to send the session back");
  return toApiRecord(data);
};

module.exports = { create, createClassVisit, findByDate, findByDateRange, findForVishists, findById, updateDiary, approve, sendBack };
