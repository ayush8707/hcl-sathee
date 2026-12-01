const Centre = require("../Models/Centre");
const { getSupabase, selectAllRows } = require("../config/supabase");
const { ok, wrap } = require("../Utils/httpResponse");
const { buildPublicKendras } = require("../Utils/publicKendras");

// The summary changes slowly; answer from memory for a few minutes so callers
// never put load on the database.
const CACHE_MS = 10 * 60 * 1000;
let cached = null;

/**
 * GET /api/public/kendras — no login. Every Kendra with its name, district,
 * state, CSR partner and number of students. Reads only the `centre` column of
 * students: no names, contact details or any other personal data leave here.
 */
exports.getPublicKendras = wrap(
  async (_req, res) => {
    if (!cached || Date.now() - cached.at > CACHE_MS) {
      const supabase = getSupabase();
      const [centres, students] = await Promise.all([
        Centre.findAll(),
        selectAllRows(() => supabase.from("students").select("id, centre"), "Failed to load student counts"),
      ]);
      const kendras = buildPublicKendras(centres, students.map((s) => s.centre));
      cached = { at: Date.now(), body: { updated: new Date().toISOString(), kendras } };
    }
    res.set("Cache-Control", "public, max-age=600");
    return ok(res, cached.body);
  },
  { label: "Public Kendras Error", message: "Failed to load the Kendra summary" }
);

/** For tests. */
exports._clearCache = () => {
  cached = null;
};
