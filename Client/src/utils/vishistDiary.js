// SATHEE VISHIST teaching diary: what was taught in a session.
export const EMPTY_DIARY = { topicTaught: "", chapter: "", homework: "" };

/** A session needs a topic of at least 3 letters (same rule as the server). */
export const diaryReady = (value) => String(value?.topicTaught || "").trim().length >= 3;
