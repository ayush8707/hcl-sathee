const { getSupabase, assertNoError } = require("../config/supabase");

const TABLE = "kendra_holidays";
const ALL = "ALL";

const toApi = (row) => ({
  id: row.id,
  centreKey: row.centre_key,
  centre: row.centre_key === ALL ? "All centres" : row.centre ?? row.centre_key,
  date: row.date,
  name: row.name,
});

/** Holidays between two dates (every centre's; callers pick theirs). [] if the table isn't there yet. */
const findByRange = async (from, to) => {
  try {
    const { data, error } = await getSupabase().from(TABLE).select("*").gte("date", from).lte("date", to).order("date");
    if (error) throw error;
    return (data || []).map(toApi);
  } catch (error) {
    console.warn("kendra_holidays could not be read; run Server/supabase/kendra_holidays.sql", error.message);
    return [];
  }
};

const create = async ({ centreKey, centre, date, name, createdBy }) => {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .insert({ centre_key: centreKey, centre: centre || null, date, name, created_by: Number(createdBy) || null })
    .select("*")
    .single();
  if (error?.code === "23505") {
    const err = new Error("There is already a holiday on that date for this centre");
    err.status = 409;
    throw err;
  }
  assertNoError(error, "Failed to save the holiday. Has kendra_holidays.sql been run in Supabase?");
  return toApi(data);
};

const remove = async (id) => {
  const { data, error } = await getSupabase().from(TABLE).delete().eq("id", id).select("id");
  assertNoError(error, "Failed to remove the holiday");
  return Boolean(data?.length);
};

module.exports = { ALL, findByRange, create, remove };
