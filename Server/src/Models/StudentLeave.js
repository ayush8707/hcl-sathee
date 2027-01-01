const { getSupabase, assertNoError, selectAllRows } = require("../config/supabase");
const { matchesCentre } = require("../Utils/centreMatch");

const TABLE = "student_leaves";

const toApi = (row) => ({
  id: row.id,
  studentId: String(row.student_id),
  centre: row.centre ?? null,
  from: row.from_date,
  to: row.to_date,
  reason: row.reason,
  note: row.note ?? null,
  status: row.status || "pending",
  reviewNote: row.review_note ?? null,
  createdBy: row.created_by ?? null,
  createdByName: row.created_by_name ?? null,
  approvedAt: row.approved_at ?? null,
  createdAt: row.created_at,
});

const missingTable = (error) =>
  error && /student_leaves/i.test(error.message || "")
    ? Object.assign(new Error("Student leave needs a one-time database update: run Server/supabase/student_leaves.sql in Supabase."), { status: 400 })
    : null;

/** One row per student. The id is made by the database: never sent. */
const createMany = async (rows) => {
  const { data, error } = await getSupabase().from(TABLE).insert(rows).select("*");
  const missing = missingTable(error);
  if (missing) throw missing;
  assertNoError(error, "Failed to save the leave");
  return (data || []).map(toApi);
};

/** Leaves overlapping [from, to] at a centre (or every centre when null). */
const findOverlapping = async (from, to, centre = null) => {
  let rows;
  try {
    rows = await selectAllRows(
      () => getSupabase().from(TABLE).select("*").lte("from_date", to).gte("to_date", from),
      "Failed to load student leaves"
    );
  } catch (error) {
    if (/student_leaves/i.test(error.message || "")) return []; // table not there yet
    throw error;
  }
  const list = rows.map(toApi);
  return centre ? list.filter((l) => matchesCentre(l.centre, centre)) : list;
};

const findById = async (id) => {
  const { data, error } = await getSupabase().from(TABLE).select("*").eq("id", id).maybeSingle();
  const missing = missingTable(error);
  if (missing) throw missing;
  assertNoError(error, "Failed to load the leave");
  return data ? toApi(data) : null;
};

const review = async (id, { status, reviewNote = null, approvedBy = null }) => {
  const patch = { status, review_note: reviewNote };
  if (status === "approved") Object.assign(patch, { approved_by: Number(approvedBy) || null, approved_at: new Date().toISOString() });
  const { data, error } = await getSupabase().from(TABLE).update(patch).eq("id", id).select("*").single();
  assertNoError(error, "Failed to update the leave");
  return toApi(data);
};

const remove = async (id) => {
  const { data, error } = await getSupabase().from(TABLE).delete().eq("id", id).select("id");
  assertNoError(error, "Failed to remove the leave");
  return Boolean(data?.length);
};

module.exports = { createMany, findOverlapping, findById, review, remove };
