import { getCanonicalCentreKey } from "./portalMapping";

// Same rules as the server (Server/src/Utils/kendraTimings.js): 10 minutes of
// leeway before arriving counts as late / leaving counts as early.
export const GRACE_MINUTES = 10;
const IST_OFFSET_MINUTES = 330;

export const toMinutes = (hhmm) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Minutes since midnight, India time. */
export const indiaMinutes = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  return (date.getUTCHours() * 60 + date.getUTCMinutes() + IST_OFFSET_MINUTES) % 1440;
};

export const timingFor = (centre, timings = []) => {
  const key = getCanonicalCentreKey(centre);
  return key ? timings.find((t) => t.centreKey === key) || null : null;
};

export const minutesLate = (time, timing) => {
  const open = toMinutes(timing?.openTime);
  const at = indiaMinutes(time);
  if (open === null || at === null) return 0;
  return at - open > GRACE_MINUTES ? at - open : 0;
};

export const minutesEarly = (time, timing) => {
  const close = toMinutes(timing?.closeTime);
  const at = indiaMinutes(time);
  if (close === null || at === null) return 0;
  return close - at > GRACE_MINUTES ? close - at : 0;
};

/** "17:30" -> "5:30 PM" */
export const twelveHour = (hhmm) => {
  const minutes = toMinutes(hhmm);
  if (minutes === null) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** 75 -> "1h 15m", 40 -> "40m" */
export const duration = (minutes) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
};

/** Late arrival / early departure of one SATHEE MITRA day. */
export const dayFlags = (record, timing) => {
  if (!record || !timing) return { lateBy: 0, earlyBy: 0 };
  return {
    lateBy: record.arrivalTime ? minutesLate(record.arrivalTime, timing) : 0,
    // A forgotten check-out sent the next day has its own "Late check-out" tag.
    earlyBy: record.departureTime && !record.departureLate ? minutesEarly(record.departureTime, timing) : 0,
  };
};
