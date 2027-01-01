const { getSupabase, assertNoError, selectAllRows } = require("../config/supabase");
const { matchesCentre } = require("../Utils/centreMatch");

const TABLE = "class_attendance_edits";

const toApi = (row) => ({
  id: row.id,
  centre: row.centre ?? null,
  date: row.date,
  subject: row.subject ?? null,
  time: row.time ?? "",
  editedBy: row.edited_by ?? null,
  editedByName: row.edited_by_name ?? null,
  changes: Array.isArray(row.changes) ? row.changes : [],
  toAbsent: row.to_absent ?? 0,
  toPresent: row.to_present ?? 0,
  createdAt: row.created_at,
});

/** Keep a record of a saved class being changed. Never stops the save itself. */
const create = async ({ centre, date, subject, time, editedBy, editedByName, changes }) => {
  try {
    const { data, error } = await getSupabase()
      .from(TABLE)
      .insert({
        centre,
        date,
        subject,
        time,
        edited_by: Number(editedBy) || null,
        edited_by_name: editedByName || null,
        changes,
        to_absent: changes.filter((c) => c.to === "absent").length,
        to_present: changes.filter((c) => c.to === "present").length,
      })
      .select("*")
      .single();
    if (error) throw error;
    return toApi(data);
  } catch (error) {
    console.warn("Could not record the attendance change; run Server/supabase/attendance_edits.sql", error.message);
    return null;
  }
};

const findByRange = async (from, to, centre = null) => {
  const rows = await selectAllRows(
    () => getSupabase().from(TABLE).select("*").gte("date", from).lte("date", to),
    "Failed to load attendance changes"
  );
  const list = rows.map(toApi).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return centre ? list.filter((e) => matchesCentre(e.centre, centre)) : list;
};

module.exports = { create, findByRange };
