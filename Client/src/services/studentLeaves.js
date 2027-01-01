import api from "./apiClient";

/** Leaves overlapping the dates: [{ id, studentId, from, to, reason, note, status, reviewNote, createdByName }]. */
export const fetchStudentLeaves = async ({ from, to, centre }) => {
  const response = await api.get("/api/student-leaves", { params: { from, to, ...(centre ? { centre } : {}) } });
  return response.data.leaves ?? [];
};

/** The SATHEE MITRA (waits for approval) or the admin (approved at once). */
export const addStudentLeave = async ({ studentIds, from, to, reason, note }) => {
  const response = await api.post("/api/student-leaves", { studentIds, from, to, reason, note });
  return response.data.leaves ?? [];
};

/** Admin: status "approved" or "rejected" (with a note). */
export const reviewStudentLeave = async (id, status, note = "") => {
  const response = await api.patch(`/api/student-leaves/${id}/review`, { status, note });
  return response.data.leave;
};

export const removeStudentLeave = async (id) => {
  await api.delete(`/api/student-leaves/${id}`);
};
