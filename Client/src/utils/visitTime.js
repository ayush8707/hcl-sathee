/**
 * A SATHEE Vishist's visit time, kept as "HH:MM-HH:MM" (24-hour), e.g.
 * "16:45-17:45". Empty means any time on the visit day.
 */
const RE = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

const clock = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return { text: `${h % 12 || 12}:${String(m).padStart(2, "0")}`, ap: h < 12 ? "AM" : "PM" };
};

/** "16:45-17:45" → "4:45 – 5:45 PM"; "" when not set. */
export const formatVisitTime = (value) => {
  if (!RE.test(String(value || ""))) return "";
  const [a, b] = value.split("-").map(clock);
  return a.ap === b.ap ? `${a.text} – ${b.text} ${b.ap}` : `${a.text} ${a.ap} – ${b.text} ${b.ap}`;
};

/** "16:45-17:45" → { from: "16:45", to: "17:45" } for two time boxes. */
export const splitVisitTime = (value) => {
  if (!RE.test(String(value || ""))) return { from: "", to: "" };
  const [from, to] = value.split("-");
  return { from, to };
};

/** Two time boxes → { value, error }. Both empty is fine (any time). */
export const joinVisitTime = (from, to) => {
  if (!from && !to) return { value: "", error: "" };
  if (!from || !to) return { value: "", error: "Fill in both the start and end of the visit time, or leave both empty" };
  if (to <= from) return { value: "", error: "The visit should end after it starts" };
  return { value: `${from}-${to}`, error: "" };
};
