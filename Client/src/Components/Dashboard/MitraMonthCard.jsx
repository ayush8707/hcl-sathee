import { useEffect, useState } from "react";
import MyMonthCalendar from "../Attendance/MyMonthCalendar";
import { fetchCurrentUser } from "../../services/users";

/** SATHEE MITRA dashboard: their own month calendar (present, waiting, absent, leave). */
export function MitraMonthCard() {
  const [me, setMe] = useState(null);
  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((user) => active && setMe(user))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  if (!me?.id) return null;
  return <MyMonthCalendar userId={me.id} availableDays={me.availableDays} />;
}
