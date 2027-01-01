// Students gone to their hometown (or away) for some days. Those days still
// count as absent; the leave only explains why ("H" in the register) and
// flags students not back by their return date.

export const LEAVE_REASONS = {
  hometown: "Gone to hometown",
  festival: "Festival / wedding at home",
  illness: "Illness",
  exam: "Exam elsewhere",
  other: "Other",
};

const covers = (leave, date) => leave.from <= date && date <= leave.to;

/** Approved leave of this student on this date, or null. */
export const approvedLeaveOn = (leaves, studentId, date) =>
  leaves.find((l) => l.status === "approved" && l.studentId === String(studentId) && covers(l, date)) || null;

/** The student's leave to show now: away today, waiting for approval, or overdue. */
export const leaveStatus = (leaves, studentId, today, presentDates = []) => {
  const mine = leaves.filter((l) => l.studentId === String(studentId) && l.status !== "rejected");
  const away = mine.find((l) => l.status === "approved" && covers(l, today));
  if (away) return { kind: "away", leave: away };
  const waiting = mine.find((l) => l.status === "pending");
  if (waiting) return { kind: "waiting", leave: waiting };
  // Back by the return date? Not present on any class day after it: overdue.
  const ended = mine
    .filter((l) => l.status === "approved" && l.to < today)
    .sort((a, b) => b.to.localeCompare(a.to))[0];
  if (ended && !presentDates.some((d) => d > ended.to)) return { kind: "overdue", leave: ended };
  return null;
};
