import api from "./apiClient";

/** Holidays between two dates: [{ id, centreKey ("ALL" = every centre), centre, date, name }]. */
export const fetchHolidays = async ({ from, to }) => {
  const response = await api.get("/api/kendra-holidays", { params: { from, to } });
  return response.data.holidays ?? [];
};

/** Admin: centre is a centre name or "all". */
export const addHoliday = async ({ centre, date, name }) => {
  const response = await api.post("/api/kendra-holidays", { centre, date, name });
  return response.data.holiday;
};

export const removeHoliday = async (id) => {
  await api.delete(`/api/kendra-holidays/${id}`);
};
