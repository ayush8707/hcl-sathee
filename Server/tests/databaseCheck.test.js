const assert = require("assert");
const { CHECKS, missingDatabaseUpdates, resetDatabaseCheckCache } = require("../src/Utils/databaseCheck");

// A database where class_teachers.sql and vishist_visit_time.sql were not run.
const missingCols = new Set(["timetables.weeks", "vishist_attendances.teacher_name", "users.visit_time"]);
let queries = 0;
const supabase = {
  from: (table) => ({
    select: (column) => ({
      limit: async () => {
        queries += 1;
        return missingCols.has(`${table}.${column}`) ? { error: { code: "42703", message: "column does not exist" } } : { error: null, data: [] };
      },
    }),
  }),
};
(async () => {
  const r = await missingDatabaseUpdates(supabase, { now: 0 });
  assert.deepStrictEqual(r.missing, ["class_teachers.sql", "vishist_visit_time.sql"]);
  assert.strictEqual(queries, CHECKS.length);
  await missingDatabaseUpdates(supabase, { now: 1000 }); // cached
  assert.strictEqual(queries, CHECKS.length);
  resetDatabaseCheckCache();
  missingCols.clear();
  assert.deepStrictEqual((await missingDatabaseUpdates(supabase, { now: 0 })).missing, []);
  console.log("database check tests passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
