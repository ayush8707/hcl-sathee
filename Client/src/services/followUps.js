import api from "./apiClient";

/** Follow-up calls between two dates: { followUps, outcomes }. centre "all" for admins. */
export const fetchFollowUps = async ({ from, to, centre }) => {
  const response = await api.get("/api/student-followups", { params: { from, to, ...(centre ? { centre } : {}) } });
  return { followUps: response.data.followUps ?? [], outcomes: response.data.outcomes ?? {} };
};

/** Log a call to an absent student's family. Outcome "left" marks the student as left. */
export const addFollowUp = async ({ studentId, outcome, note, returnDate }) => {
  const response = await api.post("/api/student-followups", { studentId, outcome, note, returnDate });
  return response.data;
};

/** status "left" (with reason) or "active". */
export const setStudentStatus = async (studentId, status, reason = "") => {
  const response = await api.patch(`/api/student-followups/status/${studentId}`, { status, reason });
  return response.data.student;
};
