/**
 * Date rules for attendance, in India time.
 *
 *  - Class attendance: a SATHEE MITRA can mark today or up to
 *    LATE_CLASS_DAYS days back (a forgotten class); admins any day.
 *  - SATHEE MITRA check-in: normally the time the photo reaches the server.
 *    A check-in saved on the phone while offline carries the time the selfie
 *    was taken (capturedAt); it is accepted within OFFLINE_WINDOW_HOURS and
 *    the arrival time is kept too, so the admin sees it was sent later.
 */
const LATE_CLASS_DAYS = 2;
// A forgotten check-out can be uploaded up to this many days later, and
// until it is, the SATHEE MITRA can't check in again.
const OPEN_CHECKOUT_DAYS = 7;
const OFFLINE_WINDOW_HOURS = 24;
const CLOCK_SKEW_MS = 5 * 60 * 1000; // phones' clocks are often a few minutes off
const SENT_LATE_AFTER_MS = 5 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" in India time for `when` (a Date), `daysAgo` days earlier. */
const indiaDate = (when = new Date(), daysAgo = 0) =>
  new Date(when.getTime() + IST_OFFSET_MS - daysAgo * 86400000).toISOString().slice(0, 10);

/** Null if a SATHEE MITRA may mark class attendance for `date`, else why not. */
const classDateProblem = (date, now = new Date()) => {
  if (!DATE_RE.test(String(date || ""))) return "Choose a valid date";
  if (date > indiaDate(now)) return "Attendance can't be marked for a future date";
  if (date < indiaDate(now, LATE_CLASS_DAYS)) {
    return `Attendance can only be marked for today or the last ${LATE_CLASS_DAYS} days`;
  }
  return null;
};

/**
 * The time to record for a SATHEE MITRA check-in photo of `date`.
 * Returns { time, sentAt } (sentAt only when it arrived noticeably later
 * than it was taken) or { error }.
 */
const checkInTimeFor = ({ date, capturedAt, now = new Date() }) => {
  if (!DATE_RE.test(String(date || ""))) return { error: "Invalid date" };
  if (!capturedAt) {
    if (date !== indiaDate(now)) {
      return { error: "Check-in only works for today. Open the app again and check in now." };
    }
    return { time: now };
  }
  const taken = new Date(capturedAt);
  if (Number.isNaN(taken.getTime())) return { error: "Invalid photo time" };
  if (taken.getTime() > now.getTime() + CLOCK_SKEW_MS) {
    return { error: "Your phone's clock is ahead. Set the correct time on your phone and try again." };
  }
  if (now.getTime() - taken.getTime() > OFFLINE_WINDOW_HOURS * 3600 * 1000) {
    return {
      error: `This check-in was saved on the phone more than ${OFFLINE_WINDOW_HOURS} hours ago and can't be sent now. Please tell your admin.`,
    };
  }
  if (indiaDate(taken) !== date) return { error: "The photo's date doesn't match the check-in date" };
  const time = taken.getTime() > now.getTime() ? now : taken;
  return now.getTime() - time.getTime() > SENT_LATE_AFTER_MS ? { time, sentAt: now } : { time };
};

module.exports = { LATE_CLASS_DAYS, OPEN_CHECKOUT_DAYS, OFFLINE_WINDOW_HOURS, indiaDate, classDateProblem, checkInTimeFor };
