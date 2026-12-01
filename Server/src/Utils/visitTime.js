/**
 * A SATHEE Vishist's visit time, stored as "HH:MM-HH:MM" (24-hour, India
 * time), e.g. "16:45-17:45". Optional: without it a Vishist is asked about
 * for the whole visit day, as before.
 */
const VISIT_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

const pad = (n) => String(n).padStart(2, "0");

/** Accepts "16:45-17:45", "16:45 - 17:45", "4:45 PM - 5:45 PM" … → "16:45-17:45", "" for none, null if invalid. */
const normalizeVisitTime = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const parts = raw.split(/\s*(?:-|–|—|to)\s*/i).filter(Boolean);
  if (parts.length !== 2) return null;
  const toMinutes = (part, fallbackAmPm) => {
    const m = part.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    const ap = (m[3] || fallbackAmPm || "").toLowerCase();
    if (min > 59) return null;
    if (ap) {
      if (h < 1 || h > 12) return null;
      if (ap === "pm" && h !== 12) h += 12;
      if (ap === "am" && h === 12) h = 0;
    } else if (h > 23) return null;
    return h * 60 + min;
  };
  const endAmPm = (parts[1].match(/(am|pm)\s*$/i) || [])[1];
  const from = toMinutes(parts[0], /(am|pm)\s*$/i.test(parts[0]) ? null : endAmPm);
  const to = toMinutes(parts[1]);
  if (from == null || to == null || to <= from) return null;
  return `${pad(Math.floor(from / 60))}:${pad(from % 60)}-${pad(Math.floor(to / 60))}:${pad(to % 60)}`;
};

const clock = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return { text: `${h % 12 || 12}:${pad(m)}`, ap: h < 12 ? "AM" : "PM" };
};

/** "16:45-17:45" → "4:45 – 5:45 PM" (same style as the timetable). */
const formatVisitTime = (value) => {
  if (!VISIT_TIME_RE.test(String(value || ""))) return "";
  const [a, b] = value.split("-").map(clock);
  return a.ap === b.ap ? `${a.text} – ${b.text} ${b.ap}` : `${a.text} ${a.ap} – ${b.text} ${b.ap}`;
};

/** Start of the visit in minutes after midnight, or null. */
const visitStartMinutes = (value) => {
  const m = String(value || "").match(VISIT_TIME_RE);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

module.exports = { VISIT_TIME_RE, normalizeVisitTime, formatVisitTime, visitStartMinutes };
