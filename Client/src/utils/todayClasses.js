import { WEEKDAYS } from "./availableDays";
import { getCourseSubjectConfig } from "./courseSubjects";
import { findWeek } from "./monthlyTimetable";
import { batchGroupOf } from "./combinedBatches";

const COURSE_HINTS = [
  "JEE",
  "NEET",
  "SSC",
  "CLAT",
  "IBPS",
  "RRB",
  "ICAR",
  "CUET",
  "FOUNDATION",
  "FOUNDATION COURSE",
  "CLASS 11",
  "CLASS 12",
  "CLASS XI",
  "CLASS XII",
  "11TH",
  "12TH",
];

const isBreakLabel = (value) =>
  /^(lunch(\s+break)?|break|recess|free|—|-|–|n\/?a)$/i.test(
    String(value || "").trim()
  );

const looksLikeCourse = (value = "") => {
  const upper = String(value).trim().toUpperCase();
  if (!upper) return false;
  return COURSE_HINTS.some(
    (course) =>
      upper === course ||
      upper.startsWith(`${course} `) ||
      upper.endsWith(` ${course}`) ||
      upper.includes(` ${course} `)
  );
};

const resolveCourseSubject = (left, right) => {
  const a = String(left || "").trim();
  const b = String(right || "").trim();
  const aIsCourse = looksLikeCourse(a);
  const bIsCourse = looksLikeCourse(b);

  if (aIsCourse && !bIsCourse) return { course: a, subject: b };
  if (bIsCourse && !aIsCourse) return { course: b, subject: a };
  if (aIsCourse && bIsCourse) return { course: a, subject: b };
  return { course: a, subject: b };
};

export const weekdayNameFromDate = (date = new Date()) => {
  const names = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  return names[date.getDay()] || "Monday";
};

const HOLIDAY = /^(holiday|christmas|diwali|holi|eid|dussehra|durga puja|chhath|republic day|independence day)\b/i;
// Slots that aren't a subject class (no class attendance): tests, doubt solving.
const NOT_A_CLASS = /\b(test ?paper|teast|weekly (test|paper)|doubt|dobut|revision|mock test)\b/i;

// Short subject names used in timetables -> the course subject names students have.
const SUBJECT_ALIASES = [
  [/quant|math/i, ["Quantitative Aptitude", "Mathematics", "Quantitative Techniques"]],
  [/reason/i, ["Reasoning Ability", "General Intelligence & Reasoning", "Logical Reasoning"]],
  // "G.S." / "GS" = General Studies: SSC's General Awareness, RRB's General Science.
  [/\bg\.?\s?s\b\.?|general stud/i, ["General Awareness", "General Science"]],
  // Also with common spelling slips ("knowedge") and GK topics (history, geography).
  [/\bgk\b|current affairs|general aw|knowl|knowed|knowd|history|geograph|polity/i, ["General Awareness", "Current Affairs & General Knowledge", "Current Affairs"]],
  [/english/i, ["English Language"]],
  [/scien|scince/i, ["General Science"]],
  [/computer/i, ["Computer Knowledge", "Computer Science"]],
];
const COURSE_CODES = ["SSC", "RRB", "IBPS", "JEE", "NEET", "CLAT", "ICAR", "CUET"];

const courseSubjects = (course) => {
  const config = getCourseSubjectConfig(course);
  return config ? [...config.compulsory, ...config.choice] : [];
};
const titleCase = (value) => value.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());

/**
 * The subject a cell names, as `courses`' own subject name, and the course
 * that has it. With several subjects in one cell ("Exercise of reasoning and
 * math") the first one mentioned counts. -> { course, subject }
 */
const resolveAliased = (courses, subjectText) => {
  const matches = SUBJECT_ALIASES.map(([re, names]) => ({ at: subjectText.search(re), names }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at);
  // No short name matched: look the subject up as written (Biology -> NEET).
  if (!matches.length) matches.push({ names: [subjectText] });
  for (const { names } of matches) {
    for (const c of courses) {
      const known = courseSubjects(c);
      const hit = names.find((a) => known.some((k) => k.toLowerCase() === a.toLowerCase()));
      if (hit) return { course: c, subject: known.find((k) => k.toLowerCase() === hit.toLowerCase()) };
    }
  }
  return { course: courses[0], subject: subjectText };
};

/**
 * Cells that start with the courses: "SSC/RRB-general math", "SSC/RRB--
 * Reasoning", "JEE+NEET: Physics" (the Barmer timetable). Returns null for
 * other styles.
 */
const COURSE_PREFIX = new RegExp(
  `^((?:${COURSE_CODES.join("|")})(?:\\s*[/+,&]\\s*(?:${COURSE_CODES.join("|")}))*)\\s*(?:[-–—:]+|\\s)\\s*(.+)$`,
  "i"
);
const parseCoursePrefixCell = (text) => {
  const m = text.match(COURSE_PREFIX);
  if (!m) return null;
  const courses = COURSE_CODES.filter((c) => new RegExp(`\\b${c}\\b`, "i").test(m[1]));
  const subjectText = m[2].trim();
  if (!courses.length || !subjectText) return null;
  const { course, subject } = resolveAliased(courses, subjectText);
  return { course, subject, teacher: null, online: false, label: text, isBreak: false };
};

/**
 * Cells like "Quant/Maths / (SSC+RRB) SHYAM SIR", "Biology (JEE+ NEET) KOMAL
 * MAAM" or "English / (SSC-only) ONLINE": subject, the courses in brackets,
 * then the teacher (or ONLINE). The class's course is the first listed
 * course that has the subject (Biology -> NEET, Gen. Science -> RRB), and
 * the subject gets that course's own name (Quant/Maths -> Quantitative
 * Aptitude). Returns null for other cell styles.
 */
const parseScheduleCell = (text) => {
  const m = text.match(/^(.*?)[\s/]*\(([^)]*)\)\s*(.*)$/);
  if (!m) return null;
  const courses = COURSE_CODES.filter((c) => new RegExp(`\\b${c}\\b`, "i").test(m[2]));
  if (!courses.length) return null;
  const subjectText = m[1].replace(/[\s/]+$/, "").trim();
  if (!subjectText) return null;

  const { course, subject } = resolveAliased(courses, subjectText);
  const after = m[3].trim();
  const online = /^online\b/i.test(after);
  return {
    course,
    subject,
    teacher: !online && after ? titleCase(after) : null,
    online,
    label: text,
    isBreak: false,
  };
};

// Everyday words for a course: "Medical Physics" = NEET, "Banking Reasoning" = IBPS.
const COURSE_WORDS = [
  // Typing slips seen in timetables: "ISSC/RRB", and a course glued to the
  // subject ("NEET/JEECHEMISTRY" -> "NEET/JEE CHEMISTRY").
  [/\bI(SSC)\b/gi, "$1"],
  [/\b(SSC|RRB|IBPS|JEE|NEET|ICAR|CLAT|CUET)(?=[A-Za-z]{3,})/gi, "$1 "],
  [/\b(medical|pcb)\b/gi, "NEET"],
  [/\b(engineering|pcm)\b/gi, "JEE"],
  [/\bbank(ing)?\b/gi, "IBPS"],
  [/\brail(way)?s?\b/gi, "RRB"],
];
// Courses that sit as one batch (SSC + RRB + IBPS, JEE + NEET + ICAR); used
// to work out the batch of a cell that names only a subject.
const BATCH_COURSES = ["SSC", "RRB", "IBPS", "JEE", "NEET", "ICAR"];
const COURSE_TOKEN = new RegExp(`\\b(${COURSE_CODES.join("|")})\\b`, "gi");
const coursesIn = (text) => COURSE_CODES.filter((c) => new RegExp(`\\b${c}\\b`, "i").test(text));
const isCourseSubject = (course, subject) =>
  courseSubjects(course).some((k) => k.toLowerCase() === String(subject || "").toLowerCase());

/**
 * Makes sure a class knows its batch:
 *  - courses named in the cell: the subject gets that course's own name,
 *    with course words removed ("NEET - JEE Physics" -> Physics);
 *  - no course, but the subject belongs to one batch only (Physics ->
 *    JEE + NEET, Reasoning -> SSC + RRB + IBPS): that batch;
 *  - a subject both batches have ("Maths" alone): marked ambiguousBatch with
 *    each course's own subject name, so the sheet can still list students
 *    (grouped by batch) and ask for the batch to be written.
 */
const settleBatch = (result, text) => {
  if (!result || result.isBreak || !result.subject) return result;
  // Weekly test paper / doubt session slots aren't a subject class.
  const resolvedCourse = result.course ? String(result.course).toUpperCase() : "";
  if (NOT_A_CLASS.test(text) && !(resolvedCourse && isCourseSubject(resolvedCourse, result.subject))) {
    return { course: null, subject: null, label: text, isBreak: true };
  }
  const subjectText = String(result.subject)
    .replace(COURSE_TOKEN, " ")
    .replace(/^[\s\-–—:/+&,]+|[\s\-–—:/+&,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!subjectText) return result;

  const mentioned = coursesIn(text);
  if (mentioned.length) {
    if (result.course && isCourseSubject(String(result.course).toUpperCase(), result.subject)) return result;
    const { course, subject } = resolveAliased(mentioned, subjectText);
    return { ...result, course, subject };
  }

  const candidates = BATCH_COURSES.map((c) => resolveAliased([c], subjectText)).filter((r) =>
    isCourseSubject(r.course, r.subject)
  );
  const groups = new Set(candidates.map((r) => batchGroupOf(r.course).key));
  if (groups.size === 1) return { ...result, course: candidates[0].course, subject: candidates[0].subject };
  if (groups.size > 1) {
    return {
      ...result,
      subject: subjectText,
      ambiguousBatch: true,
      subjectByCourse: Object.fromEntries(candidates.map((r) => [r.course, r.subject])),
    };
  }
  return result;
};

export const parseClassLabel = (raw = "") => {
  const original = String(raw || "").trim().replace(/\s+/g, " ");
  const parsed = parseClassText(COURSE_WORDS.reduce((t, [re, code]) => t.replace(re, code), original));
  return parsed.isBreak ? { ...parsed, label: original } : { ...settleBatch(parsed, parsed.label), label: original };
};

const parseClassText = (text) => {
  if (!text || isBreakLabel(text) || HOLIDAY.test(text)) {
    return { course: null, subject: null, label: text, isBreak: true };
  }

  const scheduled = parseScheduleCell(text);
  if (scheduled) return scheduled;
  const prefixed = parseCoursePrefixCell(text);
  if (prefixed) {
    const known = courseSubjects(prefixed.course).some((k) => k.toLowerCase() === String(prefixed.subject).toLowerCase());
    if (!known && NOT_A_CLASS.test(text)) return { course: null, subject: null, label: text, isBreak: true };
    return prefixed;
  }

  const paren = text.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (paren) {
    const resolved = resolveCourseSubject(paren[1], paren[2]);
    return { ...resolved, label: text, isBreak: false };
  }

  for (const sep of [" - ", " – ", " | ", " / ", ":"]) {
    if (text.includes(sep)) {
      const [a, ...rest] = text.split(sep);
      const b = rest.join(sep).trim();
      if (a.trim() && b) {
        const resolved = resolveCourseSubject(a, b);
        return { ...resolved, label: text, isBreak: false };
      }
    }
  }

  const upper = text.toUpperCase();
  for (const hint of COURSE_HINTS) {
    if (upper.startsWith(`${hint} `)) {
      return {
        course: text.slice(0, hint.length).trim(),
        subject: text.slice(hint.length).trim(),
        label: text,
        isBreak: false,
      };
    }
    if (upper.endsWith(` ${hint}`)) {
      return {
        course: hint,
        subject: text.slice(0, text.length - hint.length).trim(),
        label: text,
        isBreak: false,
      };
    }
  }

  return { course: null, subject: text, label: text, isBreak: false };
};

export const getClassesForDay = (timetable, dayName) => {
  const day = WEEKDAYS.includes(dayName) ? dayName : weekdayNameFromDate();
  if (!timetable || timetable.kind !== "grid") {
    return { day, classes: [], unsupported: timetable?.kind === "svg" };
  }

  const days = Array.isArray(timetable.days) ? timetable.days : [];
  const dayIndex = days.findIndex(
    (d) => String(d).toLowerCase() === day.toLowerCase()
  );
  if (dayIndex < 0) {
    return { day, classes: [] };
  }

  const classes = [];
  const slots = Array.isArray(timetable.slots) ? timetable.slots : [];
  for (const slot of slots) {
    const cell = slot?.cells?.[dayIndex];
    const parsed = parseClassLabel(cell);
    if (parsed.isBreak || !parsed.subject) continue;
    classes.push({
      time: slot.time || "",
      course: parsed.course,
      subject: parsed.subject,
      label: parsed.label,
      teacher: parsed.teacher || null,
      online: Boolean(parsed.online),
      ...(parsed.ambiguousBatch ? { ambiguousBatch: true, subjectByCourse: parsed.subjectByCourse } : {}),
    });
  }

  return { day, classes, unsupported: false };
};

export const getTodaysClasses = (timetable, date = new Date()) =>
  getClassesForDay(timetable, weekdayNameFromDate(date));

/**
 * Classes on a date ("YYYY-MM-DD"). A month timetable with dated weeks uses
 * that exact week (outOfRange when the date isn't in it); a plain weekly
 * timetable uses the weekday.
 */
export const getClassesForDate = (timetable, date) => {
  const weekday = weekdayNameFromDate(new Date(`${date}T00:00:00`));
  if (!timetable?.weeks?.length) return getClassesForDay(timetable, weekday);
  const found = findWeek(timetable, date);
  if (!found) return { day: weekday, classes: [], unsupported: false, outOfRange: true };
  return getClassesForDay(
    { kind: "grid", days: [weekday], slots: found.week.slots.map((s) => ({ time: s.time, cells: [s.cells[found.index]] })) },
    weekday
  );
};
