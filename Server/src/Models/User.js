const { getSupabase, assertNoError, UNIQUE_VIOLATION, paginateByCreatedAt, selectAllRows } = require("../config/supabase");
const { toDate } = require("../Utils/firestoreHelpers");
const { normalizeVisitTime } = require("../Utils/visitTime");

const TABLE = "users";

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const normalizeAvailableDays = (value) => {
  if (!Array.isArray(value)) return [];
  const allowed = new Set(WEEKDAYS.map((d) => d.toLowerCase()));
  const seen = new Set();
  const days = [];

  for (const entry of value) {
    const raw = String(entry || "").trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!allowed.has(key) || seen.has(key)) continue;
    seen.add(key);
    const match = WEEKDAYS.find((d) => d.toLowerCase() === key);
    if (match) days.push(match);
  }

  return WEEKDAYS.filter((day) => days.includes(day));
};

const isMitraRole = (role = "") =>
  String(role || "").trim().toUpperCase() === "SATHEE MITRA";

const isVishistRole = (role = "") =>
  String(role || "").trim().toUpperCase().replace(/\s+/g, " ") === "SATHEE VISHIST";

// Roles that have weekdays: a SATHEE MITRA's, or the days a Vishist visits.
const hasDays = (role) => isMitraRole(role) || isVishistRole(role);

// The subject and visit_time columns were added later (sathee_vishist.sql,
// vishist_visit_time.sql). Until they exist, users are still saved without them.
const LATE_COLUMNS = ["subject", "visit_time"];
const isMissingColumnError = (error) =>
  Boolean(error) &&
  (error.code === "PGRST204" || error.code === "42703" || /subject|visit_time/i.test(error.message || ""));
// A visit time is never silently dropped: the admin is told to update the database.
const visitTimeColumnError = () => {
  const err = new Error("Visit times need a one-time database update: run Server/supabase/vishist_visit_time.sql in Supabase.");
  err.code = "VISIT_TIME_COLUMN_MISSING";
  return err;
};
const dropLateColumns = (body) => {
  const dropped = LATE_COLUMNS.filter((c) => c in body);
  dropped.forEach((c) => delete body[c]);
  if (dropped.length) console.warn(`users is missing ${dropped.join(", ")}; run sathee_vishist.sql and vishist_visit_time.sql`);
  return dropped.length > 0;
};

const normalizeIsVishist = (role, value) => {
  if (!isMitraRole(role)) return null;
  return value === true || value === "true" || value === 1 || value === "1";
};

const toApiUser = (row) => {
  if (!row) return null;
  const user = {
    id: row.id,
    name: row.name,
    email: typeof row.email === "string" ? row.email.trim().toLowerCase() : row.email,
    password: row.password == null ? null : String(row.password),
    phone: row.phone ?? null,
    role: row.role,
    centre: row.centre ?? null,
    pushSubscriptions: Array.isArray(row.push_subscriptions) ? row.push_subscriptions : [],
    availableDays: normalizeAvailableDays(row.available_days),
    subject: row.subject ?? null,
    visitTime: row.visit_time || null,
    lastLoginAt: toDate(row.last_login_at),
    created_at: toDate(row.created_at),
    updated_at: toDate(row.updated_at),
  };

  if (isMitraRole(row.role)) {
    user.isVishist = Boolean(normalizeIsVishist(row.role, row.is_vishist));
  }
  if (isVishistRole(row.role)) user.isVishist = true;

  return user;
};

const findAll = async ({ limit = 200, cursor } = {}) => {
  const { rows, nextCursor } = await paginateByCreatedAt(TABLE, { limit, cursor });
  const users = rows.map(toApiUser);
  Object.defineProperty(users, "nextCursor", { value: nextCursor, enumerable: false });
  return users;
};

/**
 * Every SATHEE Vishist (all pages), including ones added before it was its
 * own role (a SATHEE MITRA with is_vishist set).
 */
const findVishists = async () => {
  const rows = await selectAllRows(
    () =>
      getSupabase()
        .from(TABLE)
        .select("*")
        .or("role.eq.SATHEE VISHIST,and(role.eq.SATHEE MITRA,is_vishist.eq.true)"),
    "Failed to load SATHEE Vishists"
  );
  return rows.map(toApiUser);
};

const findByEmail = async (email) => {
  const normalized = email.trim().toLowerCase();
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("email", normalized)
    .maybeSingle();
  assertNoError(error, "Failed to find user by email");
  return toApiUser(data);
};

const findById = async (id) => {
  const { data, error } = await getSupabase().from(TABLE).select("*").eq("id", id).maybeSingle();
  assertNoError(error, "Failed to find user");
  return toApiUser(data);
};

const findByPhone = async (phone) => {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("phone", phone.trim())
    .maybeSingle();
  assertNoError(error, "Failed to find user by phone");
  return toApiUser(data);
};

const duplicateErrorFor = (error) => {
  const msg = String(error?.message || "").toLowerCase();
  if (msg.includes("email")) {
    const e = new Error("Email already exists");
    e.code = "DUPLICATE_EMAIL";
    return e;
  }
  if (msg.includes("phone")) {
    const e = new Error("Phone number already exists");
    e.code = "DUPLICATE_PHONE";
    return e;
  }
  return null;
};

const create = async (data) => {
  const role = data.role;
  const payload = {
    name: data.name,
    email: data.email,
    phone: data.phone ?? null,
    password: data.password == null ? null : String(data.password),
    role,
    centre: data.centre ?? null,
    available_days: hasDays(role) ? normalizeAvailableDays(data.availableDays) : [],
  };

  if (isMitraRole(role)) {
    payload.is_vishist = Boolean(normalizeIsVishist(role, data.isVishist));
  }
  const subject = String(data.subject ?? "").trim();
  if (isVishistRole(role) && subject) payload.subject = subject;
  const visitTime = normalizeVisitTime(data.visitTime);
  if (isVishistRole(role) && visitTime) payload.visit_time = visitTime;

  const insert = (body) => getSupabase().from(TABLE).insert(body).select("*").single();
  let { data: row, error } = await insert(payload);
  if (error && isMissingColumnError(error) && payload.visit_time && /visit_time/i.test(error.message || "")) {
    throw visitTimeColumnError();
  }
  if (error && isMissingColumnError(error) && dropLateColumns(payload)) {
    ({ data: row, error } = await insert(payload));
  }
  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      const duplicate = duplicateErrorFor(error);
      if (duplicate) throw duplicate;
    }
    assertNoError(error, "Failed to create user");
  }

  return toApiUser(row);
};

/** Stamps the current time as the user's latest login. */
const recordLogin = async (id) => {
  const { error } = await getSupabase()
    .from(TABLE)
    .update({ last_login_at: new Date().toISOString() })
    .eq("id", id);
  assertNoError(error, "Failed to record login");
};

const update = async (id, data) => {
  const { data: existing, error: fetchError } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  assertNoError(fetchError, "Failed to load user");
  if (!existing) return null;

  const nextRole = data.role != null ? data.role : existing.role;
  const patch = {};
  if (data.name !== undefined) patch.name = data.name;
  if (data.email !== undefined) patch.email = data.email;
  if (data.phone !== undefined) patch.phone = data.phone;
  if (data.password !== undefined) patch.password = data.password == null ? null : String(data.password);
  if (data.role !== undefined) patch.role = data.role;
  if (data.centre !== undefined) patch.centre = data.centre;

  if (Object.prototype.hasOwnProperty.call(data, "availableDays")) {
    patch.available_days = hasDays(nextRole) ? normalizeAvailableDays(data.availableDays) : [];
  }
  if (data.subject !== undefined) patch.subject = String(data.subject ?? "").trim() || null;
  if (data.visitTime !== undefined) patch.visit_time = normalizeVisitTime(data.visitTime) || null;

  if (Object.prototype.hasOwnProperty.call(data, "isVishist") || data.role != null) {
    patch.is_vishist = isMitraRole(nextRole)
      ? Boolean(
          normalizeIsVishist(
            nextRole,
            Object.prototype.hasOwnProperty.call(data, "isVishist")
              ? data.isVishist
              : existing.is_vishist
          )
        )
      : null;
  }

  const save = (body) => getSupabase().from(TABLE).update(body).eq("id", id).select("*").single();
  let { data: row, error } = await save(patch);
  if (error && isMissingColumnError(error) && patch.visit_time && /visit_time/i.test(error.message || "")) {
    throw visitTimeColumnError();
  }
  if (error && isMissingColumnError(error) && dropLateColumns(patch)) {
    ({ data: row, error } = await save(patch));
  }
  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      const duplicate = duplicateErrorFor(error);
      if (duplicate) throw duplicate;
    }
    assertNoError(error, "Failed to update user");
  }

  return toApiUser(row);
};

const destroy = async (id) => {
  const { data, error } = await getSupabase().from(TABLE).delete().eq("id", id).select("id");
  assertNoError(error, "Failed to delete user");
  return data && data.length ? 1 : 0;
};

/**
 * Adds a Web Push subscription object ({ endpoint, keys: { p256dh, auth } }).
 * De-dupes by endpoint (a device re-subscribing gets a new keys pair, so a
 * plain append could otherwise accumulate stale duplicates for the same
 * device).
 */
const addPushSubscription = async (id, subscription) => {
  if (!subscription?.endpoint) return null;
  const { data: existing, error: fetchError } = await getSupabase()
    .from(TABLE)
    .select("push_subscriptions")
    .eq("id", id)
    .maybeSingle();
  assertNoError(fetchError, "Failed to load user");
  if (!existing) return null;

  const current = Array.isArray(existing.push_subscriptions) ? existing.push_subscriptions : [];
  const next = [...current.filter((s) => s.endpoint !== subscription.endpoint), subscription];

  const { data: row, error } = await getSupabase()
    .from(TABLE)
    .update({ push_subscriptions: next })
    .eq("id", id)
    .select("*")
    .single();
  assertNoError(error, "Failed to save device subscription");
  return toApiUser(row);
};

const removePushSubscription = async (id, endpoint) => {
  if (!endpoint) return null;
  const { data: existing, error: fetchError } = await getSupabase()
    .from(TABLE)
    .select("push_subscriptions")
    .eq("id", id)
    .maybeSingle();
  assertNoError(fetchError, "Failed to load user");
  if (!existing) return null;

  const current = Array.isArray(existing.push_subscriptions) ? existing.push_subscriptions : [];
  const next = current.filter((s) => s.endpoint !== endpoint);

  const { error } = await getSupabase().from(TABLE).update({ push_subscriptions: next }).eq("id", id);
  assertNoError(error, "Failed to remove device subscription");
};

/**
 * Set password reset OTP for a user. Resets attempts counter to 0.
 */
const setPasswordResetOtp = async (id, { otpHash, expiresAt }) => {
  const { error } = await getSupabase()
    .from(TABLE)
    .update({ otp_hash: otpHash || null, otp_expires_at: expiresAt || null, otp_attempts: 0 })
    .eq("id", id);
  assertNoError(error, "Failed to set password reset OTP");
};

/**
 * Get password reset OTP data for a user.
 */
const getPasswordResetOtp = async (id) => {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("otp_hash, otp_expires_at, otp_attempts")
    .eq("id", id)
    .maybeSingle();
  assertNoError(error, "Failed to load password reset OTP");
  if (!data) return null;
  return {
    otpHash: data.otp_hash || null,
    otpExpiresAt: data.otp_expires_at || null,
    otpAttempts: data.otp_attempts || 0,
  };
};

/**
 * Increment OTP attempt counter for a user.
 */
const incrementOtpAttempts = async (id) => {
  const { data: existing, error: fetchError } = await getSupabase()
    .from(TABLE)
    .select("otp_attempts")
    .eq("id", id)
    .maybeSingle();
  assertNoError(fetchError, "Failed to load user");
  if (!existing) return null;

  const newAttempts = (existing.otp_attempts || 0) + 1;
  const { error } = await getSupabase().from(TABLE).update({ otp_attempts: newAttempts }).eq("id", id);
  assertNoError(error, "Failed to update OTP attempts");
  return newAttempts;
};

/**
 * Clear password reset OTP data for a user. Call after successful reset or
 * when max attempts exceeded.
 */
const clearPasswordResetOtp = async (id) => {
  const { error } = await getSupabase()
    .from(TABLE)
    .update({ otp_hash: null, otp_expires_at: null, otp_attempts: 0 })
    .eq("id", id);
  assertNoError(error, "Failed to clear password reset OTP");
};

module.exports = {
  WEEKDAYS,
  normalizeAvailableDays,
  normalizeIsVishist,
  findAll,
  findVishists,
  findByEmail,
  findById,
  findByPhone,
  create,
  update,
  recordLogin,
  destroy,
  addPushSubscription,
  removePushSubscription,
  setPasswordResetOtp,
  getPasswordResetOtp,
  incrementOtpAttempts,
  clearPasswordResetOtp,
};
