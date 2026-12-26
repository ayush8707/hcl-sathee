/**
 * SATHEE MITRA attendance rule, used by every screen that shows it.
 *
 * A day is PRESENT only when the SATHEE MITRA checked in, checked out and the
 * admin approved it. A forgotten check-out uploaded the next day ("late") counts
 * the same once approved.
 *
 *   present      in + out + approved
 *   pending      in + out, waiting for approval (still inside the 7 days)
 *   notApproved  in + out, never approved in time       -> counts as absent
 *   noCheckout   checked in, never checked out (past day) -> counts as absent
 *   inProgress   checked in today, not out yet           -> not counted yet
 *   leave        approved leave on a working day         -> not counted
 *   off          not a working day                        -> not counted
 *   future       today (nothing yet) or later             -> not counted
 *   absent       a past working day with nothing
 *
 * Working days are the SATHEE MITRA's own days, or Monday to Saturday.
 * Attendance % = present days ÷ (counted working days − days still pending).
 */
import { WEEKDAYS } from "./availableDays";

// The admin can approve a day up to 7 days after check-out (server rule).
export const APPROVAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, "0");
export const isoOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const dateOf = (iso) => {
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};
const weekdayOf = (iso) => WEEKDAYS[(dateOf(iso).getDay() + 6) % 7];

export const isWorkdayFor = (iso, availableDays) =>
  Array.isArray(availableDays) && availableDays.length ? availableDays.includes(weekdayOf(iso)) : weekdayOf(iso) !== "Sunday";

const onLeaveOn = (iso, leaves = []) =>
  leaves.some((l) => l.fromDate && l.toDate && iso >= String(l.fromDate).slice(0, 10) && iso <= String(l.toDate).slice(0, 10));

/** One day's state (see the list above). */
export const mitraDayState = ({ record, iso, today, availableDays, leaves = [], now = Date.now() }) => {
  if (record?.arrivalTime && record?.departureTime) {
    if (record.approved) return "present";
    return now - new Date(record.departureTime).getTime() < APPROVAL_WINDOW_MS ? "pending" : "notApproved";
  }
  if (record?.arrivalTime) return iso >= today ? "inProgress" : "noCheckout";
  if (!isWorkdayFor(iso, availableDays)) return "off";
  if (onLeaveOn(iso, leaves)) return "leave";
  if (iso >= today) return "future";
  return "absent";
};

export const COUNTS_AS_ABSENT = new Set(["absent", "noCheckout", "notApproved"]);

/**
 * Totals for one SATHEE MITRA between `from` and `to` ("YYYY-MM-DD").
 * Days before `joinedOn` (when they were added) don't count.
 */
export const summarizeMitra = ({ records = [], from, to, availableDays, leaves = [], joinedOn = "", now = Date.now() }) => {
  const today = isoOf(new Date(now));
  const byDate = new Map(records.map((r) => [String(r.date).slice(0, 10), r]));
  const totals = { present: 0, pending: 0, absent: 0, leave: 0, late: 0, noCheckout: 0, notApproved: 0, working: 0, percent: null };
  for (let d = dateOf(from); isoOf(d) <= to; d.setDate(d.getDate() + 1)) {
    const iso = isoOf(d);
    if (joinedOn && iso < joinedOn) continue;
    const record = byDate.get(iso);
    const state = mitraDayState({ record, iso, today, availableDays, leaves, now });
    if (state === "present") {
      totals.present += 1;
      if (record?.departureLate) totals.late += 1;
    }
    if (state === "pending") totals.pending += 1;
    if (state === "leave") totals.leave += 1;
    if (COUNTS_AS_ABSENT.has(state)) totals.absent += 1;
    if (state === "noCheckout") totals.noCheckout += 1;
    if (state === "notApproved") totals.notApproved += 1;
    if (state === "present" || COUNTS_AS_ABSENT.has(state)) totals.working += 1;
  }
  totals.percent = totals.working ? Math.round((totals.present / totals.working) * 100) : null;
  return totals;
};

export const DAY_STATE_LABELS = {
  present: "Present",
  pending: "Waiting for approval",
  notApproved: "Not approved",
  noCheckout: "No check-out",
  inProgress: "Checked in",
  leave: "Leave",
  off: "Day off",
  future: "",
  absent: "Absent",
};
