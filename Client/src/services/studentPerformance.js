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
