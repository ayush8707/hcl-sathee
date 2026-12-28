// Which days count for attendance %. Every working day counts: every day
// except Sundays and the Kendra's holidays, up to yesterday. A day the
// Kendra was open but nobody took attendance therefore still counts (as
// "not present") instead of disappearing. A day attendance WAS taken always
// counts, even a Sunday or holiday (an extra class), and so does today once
// attendance has been taken.
import { getCanonicalCentreKey } from "./portalMapping";

const pad = (n) => String(n).padStart(2, "0");
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isSunday = (iso) => new Date(`${iso}T00:00:00`).getDay() === 0;

/** Dates of the holidays that apply to a centre (its own + "all centres"). */
export const holidaySetFor = (centre, holidays = []) => {
  const key = getCanonicalCentreKey(centre);
  return new Set(holidays.filter((h) => h.centreKey === "ALL" || (key && h.centreKey === key)).map((h) => h.date));
};

/**
 * Class days from `from` to `to` (sorted): working days up to yesterday,
 * plus any day attendance was taken (`takenDates`), today included.
 */
export const classDays = ({ from, to, today = isoOf(new Date()), holidays = new Set(), takenDates = new Set() }) => {
  const last = to < today ? to : today;
  const out = [];
  for (let d = new Date(`${from}T00:00:00`); isoOf(d) <= last; d.setDate(d.getDate() + 1)) {
    const iso = isoOf(d);
    if (takenDates.has(iso)) out.push(iso);
    else if (iso < today && !isSunday(iso) && !holidays.has(iso)) out.push(iso);
  }
  return out;
};

/** A student's class days: from the day they joined. */
export const daysSinceJoined = (days, student) => {
  const joined = student?.created_at ? isoOf(new Date(student.created_at)) : "";
  return joined ? days.filter((d) => d >= joined) : days;
};
