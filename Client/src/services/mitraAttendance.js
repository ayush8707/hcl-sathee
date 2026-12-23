import api from "./apiClient";

export const fetchMitraAttendance = async (date) => {
  const response = await api.get("/api/mitra-attendance", {
    params: { date },
  });
  return response.data.records ?? [];
};

export const fetchMitraAttendanceRange = async (from, to) => {
  if (!from || !to) {
    return [];
  }
  const response = await api.get("/api/mitra-attendance", {
    params: { from, to },
  });
  return response.data.records ?? [];
};

/** The SATHEE MITRA's own forgotten check-out (to upload before checking in), or null. */
export const fetchOpenCheckout = async () => {
  const response = await api.get("/api/mitra-attendance/open-checkout");
  return response.data.openCheckout || null;
};

export const approveMitraAttendance = async (userId, date) => {
  const response = await api.patch(`/api/mitra-attendance/${userId}/approve`, { date });
  return response.data.record;
};

export const uploadMitraAttendancePhoto = async ({
  userId,
  name,
  email,
  centre,
  centreId,
  date,
  type,
  file,
  position = null,
  capturedAt = null,
  earlyReason = "",
}) => {
  const formData = new FormData();
  formData.append("photo", file);
  formData.append("userId", String(userId));
  formData.append("name", name || "");
  formData.append("email", email || "");
  formData.append("centre", centre || "");
  if (centreId) formData.append("centreId", centreId);
  formData.append("date", date);
  formData.append("type", type);
  // When the selfie was taken; the server uses it (within limits) so a
  // check-in sent later from an offline phone keeps its real time.
  if (capturedAt) formData.append("capturedAt", capturedAt);
  // Why they are checking out before the Kendra's closing time.
  if (earlyReason) formData.append("earlyReason", earlyReason);
  if (position) {
    formData.append("latitude", String(position.latitude));
    formData.append("longitude", String(position.longitude));
    if (position.accuracy != null) formData.append("accuracy", String(position.accuracy));
  }

  const response = await api.post("/api/mitra-attendance/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

  return response.data.record;
};
