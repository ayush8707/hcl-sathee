import { normalizeCourseCode } from "./courseSubjects";

/**
 * Courses taught together, so one class lists everyone in the room and the
 * SATHEE MITRA marks it with one Save. Each student's mark is still saved
 * under their own course and subject.
 *
 *  - IBPS and RRB have few students and the same content as SSC, so they
 *    sit the SSC classes (one way: an IBPS class doesn't pull in SSC).
 *  - JEE, NEET and ICAR share Physics and Chemistry (and Mathematics or
 *    Biology with ICAR), so a class for any of them lists all three.
 *
 * A course only joins when that day's timetable has no class of its own for
 * the subject (otherwise its students would show up in both); if classes of
 * different courses could take it, only the first course's classes do.
 */
const JOINS = {
  SSC: ["IBPS", "RRB"],
  JEE: ["NEET", "ICAR"],
  NEET: ["JEE", "ICAR"],
  ICAR: ["JEE", "NEET"],
};

// Where a course names the same subject differently from the class it joins.
// Keys are the class's subject (lower case); values are that course's name.
const SUBJECT_EQUIVALENTS = {
  // A "Mathematics" class of the SSC + RRB + IBPS batch is Quant for SSC / IBPS.
  SSC: { mathematics: "Quantitative Aptitude" },
  IBPS: { mathematics: "Quantitative Aptitude" },
  RRB: {
    "quantitative aptitude": "Mathematics",
    "reasoning ability": "General Intelligence & Reasoning",
    // SSC's G.S. / GK class is RRB's General Science paper.
    "general awareness": "General Science",
  },
};

/**
 * Batches that sit together, for listing students in a class sheet:
 * SSC + RRB (+ IBPS) first, then JEE + NEET (+ ICAR), then any other course.
 */
const BATCH_GROUPS = [
  { courses: ["SSC", "RRB", "IBPS"], label: "SSC + RRB + IBPS" },
  { courses: ["JEE", "NEET", "ICAR"], label: "JEE + NEET + ICAR" },
];

/** { order, key, label } of the batch group a course belongs to. */
export const batchGroupOf = (course) => {
  const code = normalizeCourseCode(course);
  const index = BATCH_GROUPS.findIndex((g) => g.courses.includes(code));
  if (index >= 0) return { order: index, key: `group-${index}`, courses: BATCH_GROUPS[index].courses };
  return { order: BATCH_GROUPS.length, key: code || "other", courses: code ? [code] : [] };
};

/** Students ordered by batch group, then by name. */
export const sortByBatchGroup = (students = []) =>
  [...students].sort(
    (a, b) =>
      batchGroupOf(a.course).order - batchGroupOf(b.course).order ||
      String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" })
  );

/** The heading for a group, naming only the courses actually present, e.g. "SSC + RRB". */
export const batchGroupLabel = (group, students = []) => {
  const present = new Set(students.map((s) => normalizeCourseCode(s.course)));
  const names = group.courses.filter((c) => present.has(c));
  return names.length ? names.join(" + ") : "Other";
};

const norm = (value = "") => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");

const studentSubjects = (student) =>
  Array.isArray(student?.subjects) && student.subjects.length
    ? student.subjects
    : Object.keys(student?.attendance || {});

/** The student's own name for `subject`, or null if they don't study it. */
const ownSubject = (student, subject) =>
  studentSubjects(student).find((s) => norm(s) === norm(subject)) || null;

/** `course`'s name for a class subject, e.g. RRB for "Quantitative Aptitude". */
const subjectNameFor = (course, subject) => SUBJECT_EQUIVALENTS[course]?.[norm(subject)] || subject;

/**
 * Whether a student belongs in a timetable class, and under which of their
 * own subjects their attendance is saved. Returns the subject name (e.g.
 * "Mathematics" for an RRB student in SSC "Quantitative Aptitude"), or null.
 * `dayClasses` is every class on the timetable that day.
 */
const subjectMatchFor = (student, classItem, dayClasses = []) => {
  if (!norm(classItem?.subject)) return null;
  // "Maths" with no batch written: each course has its own name for it.
  if (classItem.subjectByCourse) {
    const name = classItem.subjectByCourse[normalizeCourseCode(student?.course)];
    return name ? ownSubject(student, name) : null;
  }

  const classCourse = normalizeCourseCode(classItem.course);
  const studentCourse = normalizeCourseCode(student?.course);
  if (!classCourse || classCourse === studentCourse) return ownSubject(student, classItem.subject);

  if (!(JOINS[classCourse] || []).includes(studentCourse)) return null;
  const theirName = subjectNameFor(studentCourse, classItem.subject);

  // Their course has its own class for this subject today: they go there.
  const hasOwnClass = dayClasses.some(
    (other) => normalizeCourseCode(other.course) === studentCourse && norm(other.subject) === norm(theirName)
  );
  if (hasOwnClass) return null;

  // Different courses' classes could take them (JEE Physics and NEET Physics
  // both today, ICAR has none): they sit the first course's class, so they
  // aren't listed in both. The same course teaching it twice in a day (SSC
  // Quant at 10 and at 3) takes them every time.
  const firstHost = dayClasses.find(
    (other) =>
      (JOINS[normalizeCourseCode(other.course)] || []).includes(studentCourse) &&
      norm(subjectNameFor(studentCourse, other.subject)) === norm(theirName)
  );
  if (firstHost && normalizeCourseCode(firstHost.course) !== classCourse) return null;

  return ownSubject(student, theirName);
};

/**
 * Subject saved for a student sitting a whole-batch class that isn't one of
 * their subjects, e.g. "Batch: Biology" for a JEE student in
 * "Biology (JEE+NEET)". It records the attendance without changing their own
 * subjects' %. Same text as the server's BATCH_PREFIX.
 */
export const BATCH_PREFIX = "Batch: ";
export const isBatchSubject = (subject) => String(subject || "").startsWith(BATCH_PREFIX);

/**
 * Whether a student belongs in a timetable class, and under which subject
 * their attendance is saved (their own name for the subject, see
 * subjectMatchFor), or null.
 *
 * The whole batch sits together (SSC + RRB + IBPS, JEE + NEET + ICAR), so a
 * student of the class's batch who doesn't study the subject is listed too,
 * saved under "Batch: <subject>", unless another class at the same time is
 * one of their own subjects (then they are in that room instead).
 */
export const classSubjectFor = (student, classItem, dayClasses = []) => {
  const own = subjectMatchFor(student, classItem, dayClasses);
  if (own) return own;
  if (!norm(classItem?.subject)) return null;

  const classGroup = batchGroupOf(classItem.course);
  const studentGroup = batchGroupOf(student?.course);
  if (!classItem.course || classGroup.order >= BATCH_GROUPS.length || classGroup.key !== studentGroup.key) return null;

  const busyElsewhere = dayClasses.some(
    (other) =>
      other !== classItem &&
      String(other.time || "") === String(classItem.time || "") &&
      subjectMatchFor(student, other, dayClasses)
  );
  if (busyElsewhere) return null;
  // They study it under their own name (SSC "Reasoning Ability" in a Banking
  // reasoning class): count it under that subject, not as a batch class.
  const studentCourse = normalizeCourseCode(student?.course);
  return ownSubject(student, subjectNameFor(studentCourse, classItem.subject)) || `${BATCH_PREFIX}${classItem.subject}`;
};

