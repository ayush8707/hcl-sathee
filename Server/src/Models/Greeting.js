const { getSupabase, assertNoError } = require("../config/supabase");

// Stored in the same small key/value table as the login notice.
const TABLE = "site_settings";
const KEY = "festival_greeting";

const get = async () => {
  const { data, error } = await getSupabase().from(TABLE).select("value").eq("key", KEY).maybeSingle();
  assertNoError(error, "Failed to load the greeting");
  return data?.value && Object.keys(data.value).length ? data.value : null;
};

const set = async (value) => {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .upsert({ key: KEY, value, updated_at: new Date().toISOString() }, { onConflict: "key" })
    .select("value")
    .single();
  assertNoError(error, "Failed to save the greeting");
  return data.value;
};

module.exports = { get, set };
