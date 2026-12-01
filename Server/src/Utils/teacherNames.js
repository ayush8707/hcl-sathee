/**
 * Matching a teacher named in the timetable ("SHYAM SIR", "KIRAN MAAM") to a
 * SATHEE Vishist added in Users & Roles ("Shyam Kumar"). Titles are ignored;
 * the remaining name must match the start of exactly one Vishist's name.
 */
const TITLES = new Set(["sir", "maam", "ma'am", "madam", "mam", "mr", "mrs", "ms", "miss", "dr", "prof", "ji"]);

const nameWords = (name = "") =>
  String(name || "")
    .toLowerCase()
    .replace(/[^a-z\s']/g, " ")
    .split(/\s+/)
    .filter((w) => w && !TITLES.has(w));

/** "SHYAM  SIR" -> "shyam" (for comparing and finding duplicates). */
const teacherKey = (name = "") => nameWords(name).join(" ");

/** The one Vishist whose name starts with the timetable's name, else null. */
const matchVishist = (teacherName, vishists = []) => {
  const words = nameWords(teacherName);
  if (!words.length) return null;
  const hits = vishists.filter((v) => {
    const theirs = nameWords(v.name);
    return words.every((w, i) => theirs[i] === w);
  });
  return hits.length === 1 ? hits[0] : null;
};

module.exports = { teacherKey, matchVishist };
