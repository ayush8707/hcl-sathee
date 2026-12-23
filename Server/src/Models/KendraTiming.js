const { getSupabase, assertNoError } = require("../config/supabase");
const { getCanonicalCentreKey } = require("../Utils/centreMatch");
const { DEFAULT_TIMINGS } = require("../Utils/kendraTimings");

const TABLE = "kendra_timings";

const toApi = (row) => ({
  centreKey: row.centre_key,
  centre: row.centre,
  openTime: row.open_time,
  closeTime: row.close_time,
  updatedAt: row.updated_at ?? null,
});

/** Saved timings; [] when the table isn't there yet (kendra_timings.sql not run). */
// A problem reading timings must never stop a check-out: no timing, no rule.
const findSaved = async () => {
  try {
    const { data, error } = await getSupabase().from(TABLE).select("*");
    if (error) throw error;
    return (data || []).map(toApi);
  } catch (error) {
    console.warn("kendra_timings could not be read; run Server/supabase/kendra_timings.sql", error.message);
    return [];
  }
};

/** Saved timings plus the defaults for centres with none saved. */
const findAll = async () => {
  const saved = await findSaved();
  const keys = new Set(saved.map((t) => t.centreKey));
  const defaults = Object.entries(DEFAULT_TIMINGS)
    .filter(([key]) => !keys.has(key))
    .map(([centreKey, t]) => ({ centreKey, ...t, isDefault: true }));
  return [...saved, ...defaults];
};

const save = async ({ centre, openTime, closeTime, updatedBy = null }) => {
  const centreKey = getCanonicalCentreKey(centre);
  const { data, error } = await getSupabase()
    .from(TABLE)
    .upsert(
      {
        centre_key: centreKey,
        centre: String(centre).trim(),
        open_time: openTime,
        close_time: closeTime,
        updated_by: Number(updatedBy) || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "centre_key" }
    )
    .select("*")
    .single();
  assertNoError(error, "Failed to save Kendra timing. Has kendra_timings.sql been run in Supabase?");
  return toApi(data);
};

module.exports = { findSaved, findAll, save };
