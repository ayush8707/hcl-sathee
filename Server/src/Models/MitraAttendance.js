const { getSupabase, assertNoError, selectAllRows } = require("../config/supabase");
const { uploadToStorage } = require("../config/storage");
const path = require("path");
const { toDate } = require("../Utils/firestoreHelpers");

const TABLE = "mitra_attendances";
const MAX_INLINE_BYTES = 700 * 1024;

const resolvePercentage = (value, fallback = 0) => {
  if (value != null && value !== "" && Number.isFinite(Number(value))) {
    return Math.max(0, Math.min(100, Number(value)));
  }
  return fallback;
};

const resolveAttendancePercentages = (data = {}, fallback = {}) => {
  const dailyFallback = resolvePercentage(fallback.dailyAttendancePercentage, 100);
  const weeklyFallback = resolvePercentage(fallback.weeklyAttendancePercentage, dailyFallback);
  const monthlyFallback = resolvePercentage(fallback.monthlyAttendancePercentage, weeklyFallback);

  return {
    dailyAttendancePercentage: resolvePercentage(data.dailyAttendancePercentage, dailyFallback),
    weeklyAttendancePercentage: resolvePercentage(data.weeklyAttendancePercentage, weeklyFallback),
    monthlyAttendancePercentage: resolvePercentage(data.monthlyAttendancePercentage, monthlyFallback),
  };
};

// Location columns are optional: databases that haven't run
// mitra_attendance_location.sql simply have no location.
const toLocation = (row, type) => {
  const lat = row[`${type}_lat`];
  const lng = row[`${type}_lng`];
  if (lat == null || lng == null) return null;
  return {
    lat: Number(lat),
    lng: Number(lng),
    accuracyM: row[`${type}_accuracy_m`] ?? null,
    distanceM: row[`${type}_distance_m`] ?? null,
  };
};

// PostgREST reports an unknown column as PGRST204; Postgres itself as 42703.
const isMissingColumnError = (error) =>
  Boolean(error) && (error.code === "PGRST204" || error.code === "42703" || /column/i.test(error.message || ""));

const toApiRecord = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name ?? null,
    email: row.email ?? null,
    centre: row.centre ?? null,
    centreId: row.centre_id ?? null,
    date: row.date,
    arrivalPhotoUrl: row.arrival_photo_url ?? null,
    arrivalTime: toDate(row.arrival_time),
    departurePhotoUrl: row.departure_photo_url ?? null,
    departureTime: toDate(row.departure_time),
    approved: Boolean(row.approved),
    approvedBy: row.approved_by ?? null,
    approvedAt: toDate(row.approved_at),
    arrivalLocation: toLocation(row, "arrival"),
    departureLocation: toLocation(row, "departure"),
    // Set when a selfie saved on the phone offline reached the server later.
    arrivalSentAt: toDate(row.arrival_sent_at),
    departureSentAt: toDate(row.departure_sent_at),
    // Check-out uploaded the next day because they forgot (see openCheckout).
    departureLate: Boolean(row.departure_late),
    // Why they checked out before the Kendra's closing time (asked at check-out).
    earlyLeaveReason: row.early_leave_reason ?? null,
    dailyAttendancePercentage: row.daily_attendance_percentage ?? 100,
    weeklyAttendancePercentage: row.weekly_attendance_percentage ?? 100,
    monthlyAttendancePercentage: row.monthly_attendance_percentage ?? 100,
    created_at: toDate(row.created_at),
    updated_at: toDate(row.updated_at),
  };
};

// The admin can approve a SATHEE MITRA day up to 7 days after check-out.
const APPROVAL_WINDOW_HOURS = 7 * 24;

const approveAttendance = async (userId, date, approvedBy) => {
  const supabase = getSupabase();
  const normalizedUserId = Number(userId) || userId;

  const { data: existing, error: fetchError } = await supabase
    .from(TABLE)
    .select("*")
    .eq("user_id", normalizedUserId)
    .eq("date", date)
    .maybeSingle();
  assertNoError(fetchError, "Failed to load attendance record");

  if (!existing) {
    const err = new Error("Attendance record not found");
    err.status = 404;
    throw err;
  }
  if (!existing.arrival_time) {
    const err = new Error("Cannot approve attendance with no arrival record");
    err.status = 400;
    throw err;
  }
  // A full day is only proven once both the arrival and departure photos exist.
  if (!existing.departure_time) {
    const err = new Error("Waiting for the departure photo. Attendance can be approved after check-out.");
    err.status = 400;
    throw err;
  }
  if (existing.approved) {
    const err = new Error("This attendance is already approved");
    err.status = 400;
    throw err;
  }

  // The 7-day approval window starts at check-out.
  const hoursSince = (Date.now() - toDate(existing.departure_time).getTime()) / (1000 * 60 * 60);
  if (hoursSince > APPROVAL_WINDOW_HOURS) {
    const err = new Error("Approval window has expired (7 days after check-out)");
    err.status = 400;
    throw err;
  }

  const { data, error } = await supabase
    .from(TABLE)
    .update({ approved: true, approved_by: approvedBy, approved_at: new Date().toISOString() })
    .eq("id", existing.id)
    .select("*")
    .single();
  assertNoError(error, "Failed to approve attendance");
  return toApiRecord(data);
};

const findByDate = async (date) => {
  const { data, error } = await getSupabase().from(TABLE).select("*").eq("date", date);
  assertNoError(error, "Failed to load attendance");
  return (data || []).map(toApiRecord);
};

const findByDateRange = async (fromDate, toDateArg) => {
  const data = await selectAllRows(
    () => getSupabase().from(TABLE).select("*").gte("date", fromDate).lte("date", toDateArg),
    "Failed to load attendance"
  );
  return data.map(toApiRecord);
};

const findByUserAndDate = async (userId, date) => {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("user_id", Number(userId) || userId)
    .eq("date", date)
    .maybeSingle();
  assertNoError(error, "Failed to load attendance");
  return toApiRecord(data);
};

const toInlinePhoto = (file) => {
  if (!file?.buffer?.length) {
    throw new Error("Photo file is missing or empty");
  }
  if (file.buffer.length > MAX_INLINE_BYTES) {
    throw new Error("Photo is too large for fallback storage (max ~700 KB). Use a smaller image.");
  }
  const contentType = file.mimetype || "image/jpeg";
  return {
    url: `data:${contentType};base64,${file.buffer.toString("base64")}`,
    storagePath: null,
  };
};

const uploadPhoto = async (file, userId, date, type) => {
  if (!file?.buffer?.length) {
    throw new Error("Photo file is missing or empty");
  }

  try {
    const ext = path.extname(file.originalname || "").toLowerCase() || ".jpg";
    const safeExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext) ? ext : ".jpg";
    const storagePath = `mitra-attendance/${userId}/${date}/${type}-${Date.now()}${safeExt}`;
    return await uploadToStorage(storagePath, file.buffer, {
      contentType: file.mimetype || "image/jpeg",
    });
  } catch (storageErr) {
    console.error("Supabase Storage upload failed, using inline fallback:", storageErr?.message || storageErr);
    try {
      return toInlinePhoto(file);
    } catch (inlineErr) {
      throw new Error(`Photo upload failed: ${storageErr.message || "storage error"}. ${inlineErr.message}`);
    }
  }
};

const upsertCheckIn = async ({
  userId,
  name,
  email = null,
  centre,
  centreId = null,
  date,
  type,
  file,
  dailyAttendancePercentage = null,
  weeklyAttendancePercentage = null,
  monthlyAttendancePercentage = null,
  position = null,
  time = new Date(),
  sentAt = null,
  late = false,
  earlyLeaveReason = null,
}) => {
  const supabase = getSupabase();
  const normalizedUserId = Number(userId) || userId;

  const { data: existing, error: fetchError } = await supabase
    .from(TABLE)
    .select("*")
    .eq("user_id", normalizedUserId)
    .eq("date", date)
    .maybeSingle();
  assertNoError(fetchError, "Failed to load attendance record");

  const { url, storagePath } = await uploadPhoto(file, userId, date, type);

  const percentages = resolveAttendancePercentages(
    { dailyAttendancePercentage, weeklyAttendancePercentage, monthlyAttendancePercentage },
    {
      dailyAttendancePercentage: existing?.daily_attendance_percentage,
      weeklyAttendancePercentage: existing?.weekly_attendance_percentage,
      monthlyAttendancePercentage: existing?.monthly_attendance_percentage,
    }
  );

  const typePatch =
    type === "arrival"
      ? {
          arrival_photo_url: url,
          arrival_photo_path: storagePath,
          arrival_time: time.toISOString(),
        }
      : {
          departure_photo_url: url,
          departure_photo_path: storagePath,
          departure_time: time.toISOString(),
        };

  const payload = {
    user_id: normalizedUserId,
    name: name || existing?.name || null,
    email: email || existing?.email || null,
    centre: centre || existing?.centre || null,
    centre_id: centreId || existing?.centre_id || null,
    date,
    ...typePatch,
    daily_attendance_percentage: percentages.dailyAttendancePercentage,
    weekly_attendance_percentage: percentages.weeklyAttendancePercentage,
    monthly_attendance_percentage: percentages.monthlyAttendancePercentage,
  };

  const locationPatch = position
    ? {
        [`${type}_lat`]: position.lat,
        [`${type}_lng`]: position.lng,
        [`${type}_accuracy_m`]: position.accuracy,
        [`${type}_distance_m`]: position.distanceM,
      }
    : {};

  // Check-out (or a retake) changes the day's existing row; the id is made
  // by the database and must never be sent ("cannot insert a non-DEFAULT
  // value into column id").
  const save = (row) =>
    existing
      ? supabase.from(TABLE).update(row).eq("id", existing.id).select("*").single()
      : supabase.from(TABLE).upsert(row, { onConflict: "user_id,date" }).select("*").single();

  // Always written (null when sent straight away) so a retake clears it.
  const sentPatch = { [`${type}_sent_at`]: sentAt ? sentAt.toISOString() : null };
  if (type === "departure") {
    sentPatch.departure_late = Boolean(late);
    sentPatch.early_leave_reason = earlyLeaveReason || null;
  }

  let { data, error } = await save({ ...payload, ...locationPatch, ...sentPatch });
  if (error && isMissingColumnError(error)) {
    // Newer columns not added yet: still save the attendance itself.
    console.warn("mitra_attendances is missing newer columns; run mitra_attendance_location.sql and mitra_attendance_offline.sql");
    ({ data, error } = await save({ ...payload, ...locationPatch }));
    if (error && position && isMissingColumnError(error)) ({ data, error } = await save(payload));
  }
  assertNoError(error, "Failed to save attendance record");
  return toApiRecord(data);
};

/**
 * The most recent earlier day (from `sinceDate`, before `today`) on which
 * this SATHEE MITRA checked in but never checked out, or null.
 */
const findOpenCheckout = async (userId, sinceDate, today) => {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("user_id", Number(userId) || userId)
    .gte("date", sinceDate)
    .lt("date", today)
    .not("arrival_time", "is", null)
    .is("departure_time", null)
    .order("date", { ascending: false })
    .limit(1);
  assertNoError(error, "Failed to check for a missing check-out");
  return data?.[0] ? toApiRecord(data[0]) : null;
};

module.exports = {
  findOpenCheckout,
  findByDate,
  findByDateRange,
  findByUserAndDate,
  upsertCheckIn,
  resolvePercentage,
  resolveAttendancePercentages,
  approveAttendance,
};
