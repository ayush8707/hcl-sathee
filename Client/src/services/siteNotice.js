import api from "./apiClient";

// Public: the notice shown on the login page, or null.
export const fetchLoginNotice = async () => {
  const response = await api.get("/api/site-notice");
  return response.data?.notice ?? null;
};

// Admin only: an empty message removes the notice.
export const saveLoginNotice = async ({ message, level }) => {
  const response = await api.put("/api/site-notice", { message, level });
  return response.data?.notice ?? null;
};

/** Today's festival greeting ({ greeting, today }, plus { custom, builtIn } for the admin). */
export const fetchGreeting = async () => {
  const response = await api.get("/api/site-notice/greeting");
  return response.data ?? {};
};

/** Admin: the festival greeting with its dates; enabled false turns it off. */
export const saveGreeting = async ({ title, subtitle, message, from, to, enabled = true }) => {
  const response = await api.put("/api/site-notice/greeting", { title, subtitle, message, from, to, enabled });
  return response.data?.custom ?? null;
};
