import api from "./apiClient";

export const fetchStudentPerformance = async () => {
  const response = await api.get("/api/students/performance");
  return response.data.students ?? [];
};

/** One student's classes, present / absent, between `from` and `to` ("YYYY-MM-DD"). */
export const fetchStudentAttendanceHistory = async (studentId, { from, to } = {}) => {
  const response = await api.get(`/api/students/performance/attendance-history/${studentId}`, {
    params: { ...(from ? { from } : {}), ...(to ? { to } : {}) },
  });
  return response.data.records ?? [];
};

/**
 * Students present / absent per day, per centre, between `from` and `to`.
 * `centre` "all" (admins only) compares every centre.
 */
export const fetchDailyPresence = async ({ from, to, centre }) => {
  const response = await api.get("/api/students/performance/daily-presence", {
    params: { from, to, ...(centre ? { centre } : {}) },
  });
  return response.data.days ?? [];
};

/** Each student's present / absent per day: [{ studentId, date, present }]. */
export const fetchStudentDays = async ({ from, to, centre }) => {
  const response = await api.get("/api/students/performance/student-days", {
    params: { from, to, ...(centre ? { centre } : {}) },
  });
  return response.data.days ?? [];
};

/** Saved classes that were corrected afterwards: [{ date, subject, time, editedByName, createdAt, changes: [{ name, from, to }] }]. */
export const fetchAttendanceEdits = async ({ from, to, centre }) => {
  const response = await api.get("/api/students/performance/attendance-edits", {
    params: { from, to, ...(centre ? { centre } : {}) },
  });
  return response.data.edits ?? [];
};
