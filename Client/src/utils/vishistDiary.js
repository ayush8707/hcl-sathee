// SATHEE VISHIST teaching diary: what was taught in a session.
export const EMPTY_DIARY = { topicTaught: "", chapter: "", homework: "", rating: null, feedback: "" };

// "Did the students understand?" 1-5.
export const RATING_LABELS = { 1: "Not at all", 2: "A little", 3: "Partly", 4: "Mostly", 5: "Very well" };

/** A session needs a topic of at least 3 letters (same rule as the server). */
export const diaryReady = (value) => String(value?.topicTaught || "").trim().length >= 3;
