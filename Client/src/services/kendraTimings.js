import api from "./apiClient";

/** Every centre's opening and closing time: [{ centreKey, centre, openTime, closeTime }]. */
export const fetchKendraTimings = async () => {
  const response = await api.get("/api/kendra-timings");
  return response.data.timings ?? [];
};

/** Admin only. Times are "HH:MM" (24-hour, India time). */
export const saveKendraTiming = async ({ centre, openTime, closeTime }) => {
  const response = await api.put("/api/kendra-timings", { centre, openTime, closeTime });
  return response.data.timing;
};
