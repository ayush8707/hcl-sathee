const assert = require("assert");
const path = require("path");
const { teacherKey, matchVishist } = require("../src/Utils/teacherNames");

// Matching timetable names to Vishists.
assert.strictEqual(teacherKey("SHYAM  SIR"), "shyam");
assert.strictEqual(teacherKey("Kiran Ma'am"), "kiran");
const vishists = [
  { id: 1, name: "Shyam Kumar" },
  { id: 2, name: "Kiran Devi" },
  { id: 3, name: "Komal Singh" },
  { id: 4, name: "Komal Rani" },
];
assert.strictEqual(matchVishist("SHYAM SIR", vishists).id, 1);
assert.strictEqual(matchVishist("KIRAN MAAM", vishists).id, 2);
assert.strictEqual(matchVishist("Komal Maam", vishists), null); // two Komals: don't guess
assert.strictEqual(matchVishist("Komal Rani", vishists).id, 4);
assert.strictEqual(matchVishist("Ravi Sir", vishists), null);
assert.strictEqual(matchVishist("SIR", vishists), null);

// The endpoint, with the database replaced.
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const inserted = [];
stub("config/supabase", {
  getSupabase: () => ({
    from: () => ({
      insert: (row) => ({ select: () => ({ single: async () => (inserted.push(row), { data: { id: inserted.length, ...row }, error: null }) }) }),
      select: () => ({ eq: () => ({ order: async () => ({ data: inserted.map((r, i) => ({ id: i + 1, ...r })), error: null }) }) }),
    }),
  }),
  assertNoError: (e) => { if (e) throw e; },
  selectAllRows: async () => [],
});
stub("config/storage", { uploadToStorage: async () => ({}) });
stub("Models/User", {
  findVishists: async () => [{ id: 1, name: "Shyam Kumar", email: "s@x", centre: "HCL JHARKHAND" }, { id: 9, name: "Shyam Lal", centre: "HCL RAJASTHAN" }],
  findById: async () => ({ id: 5, name: "Chanderpal" }),
});
const { markClassTeacher } = require("../src/Controllers/VishistAttendanceController");
const { indiaDate } = require("../src/Utils/attendanceDates");
const call = (body, user = { id: 5, role: "SATHEE MITRA", centre: "HCL JHARKHAND" }) =>
  new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    Promise.resolve(markClassTeacher({ body, user }, res, reject)).catch(reject);
  });

(async () => {
  const today = indiaDate();
  // Just the chapter name again: too vague.
  let v = await call({ date: indiaDate(), time: "3:00 – 4:00 PM", subject: "Quantitative Aptitude", teacher: "Shyam Sir", came: true, topicTaught: "Percentages", chapter: "percentages" });
  assert.strictEqual(v.status, 400);
  assert.match(v.body.message, /what exactly was taught/);
  // "Came" needs the topic taught.
  let r = await call({ date: today, time: "3:00 – 4:00 PM", subject: "Quantitative Aptitude", teacher: "Shyam Sir", came: true });
  assert.strictEqual(r.status, 400);
  assert.match(r.body.message, /topic taught/);
  assert.strictEqual(inserted.length, 0);
  r = await call({ date: today, time: "3:00 – 4:00 PM", subject: "Quantitative Aptitude", teacher: "Shyam Sir", came: true, topicTaught: "Percentages", chapter: "Arithmetic", rating: 3, feedback: "Half the class struggled" });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(
    [inserted[0].vishist_user_id, inserted[0].vishist_name, inserted[0].teacher_name, inserted[0].time_slot, inserted[0].status, inserted[0].marked_by_name],
    [1, "Shyam Kumar", "Shyam Sir", "3:00 – 4:00 PM", "pending", "Chanderpal"]
  ); // linked to the Jharkhand Shyam, not Rajasthan's
  assert.deepStrictEqual([inserted[0].topic_taught, inserted[0].chapter, inserted[0].rating, inserted[0].feedback], ["Percentages", "Arithmetic", 3, "Half the class struggled"]);
  // Same teacher, same class again: refused. Next slot: fine.
  r = await call({ date: today, time: "3:00 – 4:00 PM", teacher: "SHYAM SIR", came: false });
  assert.strictEqual(r.status, 409);
  r = await call({ date: today, time: "4:00 – 5:00 PM", subject: "Reasoning Ability", teacher: "Shyam Sir", came: "false" });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(inserted[1].status, "absent");
  // Not added as a Vishist yet: still recorded under the timetable name.
  r = await call({ date: today, time: "3:00 – 5:00 PM", subject: "Biology", teacher: "Komal Maam", came: true, topicTaught: "Cell division" });
  assert.strictEqual(inserted[2].vishist_user_id, null);
  assert.strictEqual(inserted[2].vishist_name, "Komal Maam");
  // Date rule: 3 days late refused for a SATHEE MITRA.
  r = await call({ date: indiaDate(new Date(), 3), time: "3:00 – 4:00 PM", teacher: "Shyam Sir", topicTaught: "Ratios" });
  assert.strictEqual(r.status, 400);
  console.log("class teacher tests passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
