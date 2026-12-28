import api from "./apiClient";

export const fetchVishistAttendance = async (date, centre, status) => {
  const response = await api.get("/api/vishist-attendance", {
    params: { date, ...(centre ? { centre } : {}), ...(status ? { status } : {}) },
  });
  return response.data.records ?? [];
};

export const fetchVishistAttendanceRange = async (from, to, centre) => {
  const response = await api.get("/api/vishist-attendance", {
    params: { from, to, ...(centre ? { centre } : {}) },
  });
  return response.data.records ?? [];
};

export const markVishistAttendance = async ({ vishistUserId, subject, topicTaught, date, photoFile }) => {
  const formData = new FormData();
  formData.append("vishistUserId", vishistUserId);
  formData.append("subject", subject);
  formData.append("topicTaught", topicTaught);
  formData.append("date", date);
  if (photoFile) formData.append("photo", photoFile);
  const response = await api.post("/api/vishist-attendance", formData);
  return response.data.record;
};

export const approveVishistAttendance = async (id) => {
  const response = await api.patch(`/api/vishist-attendance/${id}/approve`);
  return response.data.record;
};
/** Vishist visit days from the last week that nobody has answered yet. */
export const fetchDueVisits = async (centre) => {
  const response = await api.get("/api/vishist-attendance/due", {
    params: centre ? { centre } : {},
  });
  return response.data.visits ?? [];
};

/** Answers "Did they come?" for one visit day. */
export const recordVishistVisit = async ({ vishistUserId, date, came, topicTaught = "", chapter = "", homework = "", rating = null, feedback = "", photoFile = null }) => {
  const formData = new FormData();
  formData.append("vishistUserId", vishistUserId);
  formData.append("date", date);
  formData.append("came", came ? "true" : "false");
  if (came && topicTaught.trim()) formData.append("topicTaught", topicTaught.trim());
  if (came && chapter.trim()) formData.append("chapter", chapter.trim());
  if (came && homework.trim()) formData.append("homework", homework.trim());
  if (came && rating) formData.append("rating", String(rating));
  if (came && feedback.trim()) formData.append("feedback", feedback.trim());
  if (came && photoFile) formData.append("photo", photoFile);
  const response = await api.post("/api/vishist-attendance", formData);
  return response.data.record;
};

/** A visiting teacher named in the timetable, marked for one class. */
export const markClassTeacher = async ({ date, time, subject, teacher, came, centre, topicTaught = "", chapter = "", homework = "", rating = null, feedback = "" }) => {
  const response = await api.post("/api/vishist-attendance/class", { date, time, subject, teacher, came, centre, topicTaught, chapter, homework, rating, feedback });
  return response.data.record;
};

/** Register + teaching diary: { vishists, sessions } between two dates. centre "all" for admins. */
export const fetchVishistRegister = async ({ from, to, centre }) => {
  const response = await api.get("/api/vishist-attendance/register", { params: { from, to, ...(centre ? { centre } : {}) } });
  return { vishists: response.data.vishists ?? [], sessions: response.data.sessions ?? [] };
};

/** Fill in or correct what was taught in a session. */
export const updateVishistDiary = async (id, { topicTaught, chapter = "", homework = "", rating = null, feedback = "" }) => {
  const response = await api.patch(`/api/vishist-attendance/${id}/diary`, { topicTaught, chapter, homework, rating, feedback });
  return response.data.record;
};

/** Admin: send a waiting session back to the SATHEE MITRA with what to correct. */
export const sendBackVishistSession = async (id, note) => {
  const response = await api.patch(`/api/vishist-attendance/${id}/send-back`, { note });
  return response.data.record;
};
