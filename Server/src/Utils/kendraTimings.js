const { getCanonicalCentreKey } = require("./centreMatch");

/**
 * Kendra opening hours ("HH:MM", India time). Saved timings (kendra_timings
 * table, set by the admin) win; these are the starting values.
 */
const DEFAULT_TIMINGS = {
  HCLRAJASTHAN: { centre: "HCL RAJASTHAN", openTime: "10:00", closeTime: "17:30" },
  SATHEEBARMER: { centre: "SATHEE BARMER", openTime: "08:00", closeTime: "17:00" },
  HCLMADHYAPRADESH: { centre: "HCL MADHYA PRADESH", openTime: "11:30", closeTime: "18:00" },
};

// Minutes of leeway before arriving counts as late / leaving counts as early.
const GRACE_MINUTES = 10;
const IST_OFFSET_MINUTES = 330;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const toMinutes = (hhmm) => {
  const m = TIME_RE.exec(String(hhmm || "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const isValidTime = (hhmm) => toMinutes(hhmm) !== null;

/** Minutes since midnight, India time, of a Date / ISO string. */
const indiaMinutes = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return (date.getUTCHours() * 60 + date.getUTCMinutes() + IST_OFFSET_MINUTES) % 1440;
};

/** The timing for a centre from saved rows ([{centreKey, ...}]) or the defaults, or null. */
const timingFor = (centre, saved = []) => {
  const key = getCanonicalCentreKey(centre);
  if (!key) return null;
  const row = saved.find((t) => t.centreKey === key);
  if (row) return row;
  return DEFAULT_TIMINGS[key] ? { centreKey: key, ...DEFAULT_TIMINGS[key], isDefault: true } : null;
};

/** How many minutes before closing `time` is (0 if not early, within the grace). */
const minutesEarly = (time, timing) => {
  const close = toMinutes(timing?.closeTime);
  const at = indiaMinutes(time);
  if (close === null || at === null) return 0;
  const early = close - at;
  return early > GRACE_MINUTES ? early : 0;
};

/** How many minutes after opening `time` is (0 if not late, within the grace). */
const minutesLate = (time, timing) => {
  const open = toMinutes(timing?.openTime);
  const at = indiaMinutes(time);
  if (open === null || at === null) return 0;
  const late = at - open;
  return late > GRACE_MINUTES ? late : 0;
};

module.exports = { DEFAULT_TIMINGS, GRACE_MINUTES, isValidTime, toMinutes, indiaMinutes, timingFor, minutesEarly, minutesLate };
