// What the family said when an absent student was called.
const OUTCOMES = {
  will_come: "Spoke to family: will come back",
  ill: "Ill / family reason: will come later",
  not_reachable: "Phone not answered / switched off",
  wrong_number: "Wrong number / no number",
  left: "Left the Kendra",
  other: "Other",
};

const MAX_NOTE = 300;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** -> { value } or { error } for a POSTed follow-up. */
const parseFollowUp = (body = {}, today) => {
  const outcome = String(body.outcome || "").trim();
  if (!OUTCOMES[outcome]) return { error: "Choose what the family said" };
  const note = String(body.note || "").trim().slice(0, MAX_NOTE);
  if ((outcome === "left" || outcome === "other") && note.length < 3) {
    return { error: outcome === "left" ? "Write why the student left (job, moved, studying elsewhere…)" : "Write a short note" };
  }
  const returnDate = String(body.returnDate || "").trim();
  if (returnDate && (!DATE_RE.test(returnDate) || returnDate < today)) {
    return { error: "The return date must be today or later" };
  }
  return { value: { outcome, note: note || null, returnDate: returnDate || null } };
};

module.exports = { OUTCOMES, parseFollowUp };
