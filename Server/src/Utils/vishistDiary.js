/**
 * SATHEE VISHIST teaching diary helpers: match a teacher's session to the
 * class attendance taken for it, to show how many students attended.
 */

const MAX_TEXT = 300;

/** "3:00 – 4:00 PM" / "15:00" / "10:30 AM" -> minutes after midnight of the start, or null. */
const startMinutes = (text) => {
  const s = String(text || "");
  const m = s.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (h > 23 || min > 59) return null;
  // "3:00 – 4:00 PM": the AM/PM at the end applies to the start too.
  const ampm = (m[3] || (s.match(/(am|pm)\s*$/i) || [])[1] || "").toLowerCase();
  if (ampm === "pm" && h < 12) h += 12;
  else if (ampm === "am" && h === 12) h = 0;
  else if (!ampm && h >= 1 && h <= 6) h += 12; // classes at 1-6 o'clock are in the afternoon
  return h * 60 + min;
};

/** "Batch: Physics" / "SSC/RRB-Maths" / "physics " -> "physics" / "maths". */
const subjectKey = (subject) =>
  String(subject || "")
    .toLowerCase()
    .replace(/^batch:\s*/, "")
    .replace(/^[a-z/+ ]{2,12}-\s*/, "")
    .replace(/[^a-z]/g, "");

const sameSubject = (a, b) => {
  const x = subjectKey(a);
  const y = subjectKey(b);
  return Boolean(x && y) && (x === y || x.includes(y) || y.includes(x));
};

/**
 * Adds studentsPresent to each session: students marked present that day in
 * a class of the same subject (at the same start time when both are known).
 * null when no class attendance was taken for it.
 */
const attachStudentsPresent = (sessions, classRecords) => {
  const byDate = new Map();
  for (const r of classRecords) {
    if (!byDate.has(r.date)) byDate.set(r.date, []);
    byDate.get(r.date).push(r);
  }
  return sessions.map((s) => {
    if (s.status === "absent" || !s.subject) return { ...s, studentsPresent: null };
    const sameDaySubject = (byDate.get(s.date) || []).filter((r) => sameSubject(r.subject, s.subject));
    const start = startMinutes(s.timeSlot);
    const atTime = start == null ? [] : sameDaySubject.filter((r) => startMinutes(r.time) === start);
    const rows = atTime.length ? atTime : sameDaySubject;
    if (!rows.length) return { ...s, studentsPresent: null };
    const present = new Set(rows.filter((r) => r.status === "present").map((r) => String(r.studentId)));
    return { ...s, studentsPresent: present.size };
  });
};

/** 1-5 ("Did the students understand?"), or null when not given / not valid. */
const parseRating = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};

/** Trimmed fields for a session's diary entry, with the optional feedback. */
const diaryFields = (body = {}) => ({
  topicTaught: String(body.topicTaught ?? "").trim().slice(0, MAX_TEXT),
  chapter: String(body.chapter ?? "").trim().slice(0, MAX_TEXT),
  homework: String(body.homework ?? "").trim().slice(0, MAX_TEXT),
  rating: parseRating(body.rating),
  feedback: String(body.feedback ?? "").trim().slice(0, MAX_TEXT),
});

/** A rating was sent but isn't 1-5. */
const badRating = (body = {}) =>
  body.rating != null && String(body.rating).trim() !== "" && parseRating(body.rating) === null;

const MIN_TOPIC = 3;

// "Laws of Motion" / "laws-of-motion " -> "lawsofmotion"
const plain = (text) => String(text || "").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");

/**
 * The topic says nothing beyond the chapter or subject name ("Sound" /
 * "Sound", "Physics"): the diary should say what exactly was taught.
 */
const vagueTopic = ({ topicTaught, chapter, subject }) => {
  const topic = plain(topicTaught);
  if (!topic) return false;
  return topic === plain(chapter) || topic === plain(subject) || topic === plain(String(subject || "").replace(/^batch:\s*/i, ""));
};

const VAGUE_TOPIC =
  "Write what exactly was taught, not just the chapter or subject name (e.g. Sound – echo and speed of sound, numericals 1–10)";

module.exports = { startMinutes, subjectKey, sameSubject, attachStudentsPresent, diaryFields, badRating, parseRating, vagueTopic, VAGUE_TOPIC, MIN_TOPIC };
