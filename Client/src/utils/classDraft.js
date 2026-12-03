/**
 * Marks for a class that isn't saved yet, kept on the phone. If the phone
 * closes the portal while the camera is open (low-memory Android phones do),
 * the SATHEE MITRA comes back to the same marks instead of starting again.
 * Drafts older than a day are ignored; saving the class removes the draft.
 */
const PREFIX = "sathee_class_draft:";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const classDraftKey = ({ centre, date, subject, time }) =>
  `${PREFIX}${[centre, date, subject, time].map((v) => String(v || "")).join("|")}`;

export const loadClassDraft = (key, now = Date.now()) => {
  try {
    const draft = JSON.parse(localStorage.getItem(key) || "null");
    if (!draft || now - Number(draft.at || 0) > MAX_AGE_MS) return null;
    return draft;
  } catch {
    return null;
  }
};

export const saveClassDraft = (key, { statusById, typedTopic }) => {
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), statusById, typedTopic }));
  } catch {
    // storage full or blocked: the draft is only a convenience
  }
};

export const clearClassDraft = (key) => {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
};
