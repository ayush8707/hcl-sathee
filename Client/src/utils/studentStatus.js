// A student who has left the Kendra (marked on Student Register -> follow-up)
// is kept for history but not counted in today's strength or class sheets.
export const isActiveStudent = (student) => student?.status !== "left";
