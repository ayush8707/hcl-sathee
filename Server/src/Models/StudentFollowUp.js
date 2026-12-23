const { getSupabase, assertNoError, selectAllRows } = require("../config/supabase");
const { matchesCentre } = require("../Utils/centreMatch");

const TABLE = "student_followups";

const toApi = (row) => ({
  id: row.id,
  studentId: String(row.student_id),
  centre: row.centre ?? null,
  date: row.date,
  outcome: row.outcome,
  note: row.note ?? null,
  returnDate: row.return_date ?? null,
  createdBy: row.created_by ?? null,
  createdByName: row.created_by_name ?? null,
  createdAt: row.created_at,
});

const create = async ({ studentId, centre, date, outcome, note, returnDate, createdBy, createdByName }) => {
  // The id is made by the database: never send it.
  const { data, error } = await getSupabase()
    .from(TABLE)
    .insert({
      student_id: Number(studentId) || studentId,
      centre,
      date,
      outcome,
      note,
      return_date: returnDate,
      created_by: Number(createdBy) || null,
      created_by_name: createdByName || null,
    })
    .select("*")
    .single();
  assertNoError(error, "Failed to save the follow-up. Has student_followups.sql been run in Supabase?");
  return toApi(data);
};

/** Follow-ups between two dates, for one centre (or all when centre is null). */
const findByRange = async (from, to, centre = null) => {
  const rows = await selectAllRows(
    () => getSupabase().from(TABLE).select("*").gte("date", from).lte("date", to),
    "Failed to load follow-ups"
  );
  const list = rows.map(toApi);
  return centre ? list.filter((f) => matchesCentre(f.centre, centre)) : list;
};

module.exports = { create, findByRange };
