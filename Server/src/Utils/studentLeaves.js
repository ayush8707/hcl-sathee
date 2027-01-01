// Students gone to their hometown (or away) for some days.
const REASONS = {
  hometown: "Gone to hometown",
  festival: "Festival / wedding at home",
  illness: "Illness",
  exam: "Exam elsewhere",
  other: "Other",
};
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 60;
const BACKDATE_DAYS = 7;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** -> { value } or { error } for a POSTed leave. `today` "YYYY-MM-DD", India time. */
const parseLeave = (body = {}, today, { admin = false } = {}) => {
  const ids = [...new Set((Array.isArray(body.studentIds) ? body.studentIds : [body.studentId]).filter((x) => x != null && x !== "").map(String))];
  if (!ids.length) return { error: "Choose the student(s)" };
  if (ids.length > 200) return { error: "Choose at most 200 students at a time" };
  const from = String(body.from || "").trim();
  const to = String(body.to || "").trim();
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return { error: "Choose the dates: gone from, and coming back on" };
  if (to < from) return { error: "The return date must be on or after the date they left" };
  if (daysBetween(from, to) > MAX_DAYS) return { error: `Choose at most ${MAX_DAYS} days` };
  if (!admin && daysBetween(from, today) > BACKDATE_DAYS) return { error: `The leave can start at most ${BACKDATE_DAYS} days ago` };
  const reason = String(body.reason || "").trim();
  if (!REASONS[reason]) return { error: "Choose the reason" };
  const note = String(body.note || "").trim().slice(0, 200);
  if (reason === "other" && note.length < 3) return { error: "Write the reason" };
  return { value: { ids, from, to, reason, note: note || null } };
};

module.exports = { REASONS, parseLeave, MAX_DAYS, BACKDATE_DAYS };
