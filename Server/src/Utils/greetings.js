/**
 * Festival greeting shown once a day when someone opens the portal.
 * Fixed-date days are built in; the admin adds festivals whose date changes
 * (Holi, Diwali, Eid...) with their own dates.
 */
const BUILT_IN = [
  { id: "new-year", md: "01-01", title: "Happy New Year!", subtitle: "Celebrating new beginnings", message: "May this New Year bring happiness, success and prosperity to every student and teacher.", showYear: true },
  { id: "republic-day", md: "01-26", title: "Happy Republic Day!", subtitle: "Jai Hind", message: "Let us honour our Constitution and build a brighter future through learning." },
  { id: "independence-day", md: "08-15", title: "Happy Independence Day!", subtitle: "Jai Hind", message: "Freedom to learn, freedom to dream. Best wishes to the whole SATHEE family." },
  { id: "teachers-day", md: "09-05", title: "Happy Teachers' Day!", subtitle: "Thank you, teachers", message: "Thank you to every SATHEE MITRA and SATHEE VISHIST who guides our students every day." },
  { id: "gandhi-jayanti", md: "10-02", title: "Gandhi Jayanti", subtitle: "Truth · Non-violence · Simplicity", message: "Remembering Mahatma Gandhi: be the change you wish to see." },
  { id: "childrens-day", md: "11-14", title: "Happy Children's Day!", subtitle: "Every child can shine", message: "Best wishes to all our students. Keep learning, keep dreaming." },
];

const MAX = { title: 60, subtitle: 60, message: 240 };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Admin's greeting if today is in its dates, else a built-in day's, else null. */
const greetingFor = (today, custom) => {
  if (custom && custom.enabled !== false && custom.from && custom.to && today >= custom.from && today <= custom.to) {
    return { id: `custom-${custom.from}-${custom.title}`, title: custom.title, subtitle: custom.subtitle || "", message: custom.message || "", year: null };
  }
  const found = BUILT_IN.find((g) => g.md === today.slice(5));
  if (!found) return null;
  return { id: `${found.id}-${today.slice(0, 4)}`, title: found.title, subtitle: found.subtitle, message: found.message, year: found.showYear ? today.slice(0, 4) : null };
};

/** -> { value } or { error } for the admin's greeting. */
const parseGreeting = (body = {}) => {
  const title = String(body.title || "").trim().slice(0, MAX.title);
  const subtitle = String(body.subtitle || "").trim().slice(0, MAX.subtitle);
  const message = String(body.message || "").trim().slice(0, MAX.message);
  const from = String(body.from || "").trim();
  const to = String(body.to || "").trim() || from;
  const enabled = body.enabled !== false;
  if (!enabled) return { value: { title, subtitle, message, from, to, enabled: false } };
  if (title.length < 3) return { error: "Write the greeting title, e.g. Happy Diwali!" };
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || to < from) return { error: "Choose the dates to show it (from and to)" };
  return { value: { title, subtitle, message, from, to, enabled: true } };
};

module.exports = { BUILT_IN, MAX, greetingFor, parseGreeting };
