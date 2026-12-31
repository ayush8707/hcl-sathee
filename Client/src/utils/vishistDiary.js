// SATHEE VISHIST teaching diary: what was taught in a session.
export const EMPTY_DIARY = { topicTaught: "", chapter: "", homework: "", rating: null, feedback: "" };

// "Did the students understand?" 1-5.
export const RATING_LABELS = { 1: "Not at all", 2: "A little", 3: "Partly", 4: "Mostly", 5: "Very well" };

const plain = (text) => String(text || "").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");

/**
 * The topic only repeats the chapter or subject name ("Sound" / "Sound",
 * "Physics"): it should say what exactly was taught (same rule as the server).
 */
export const vagueTopic = (value, subject = "") => {
  const topic = plain(value?.topicTaught);
  if (!topic) return false;
  return topic === plain(value?.chapter) || topic === plain(subject) || topic === plain(String(subject || "").replace(/^batch:\s*/i, ""));
};

/** A session needs a topic of at least 3 letters that says more than the chapter/subject name. */
export const diaryReady = (value, subject = "") =>
  String(value?.topicTaught || "").trim().length >= 3 && !vagueTopic(value, subject);
