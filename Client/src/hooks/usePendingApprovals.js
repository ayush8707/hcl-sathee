import { useCallback, useEffect, useState } from "react";
import { fetchMitraAttendanceRange } from "../services/mitraAttendance";
import { fetchVishistAttendanceRange } from "../services/vishistAttendance";
import { getCentreValueFromPortal, matchesPortalCentre } from "../utils/portalMapping";
import { APPROVAL_WINDOW_MS } from "../utils/mitraAttendancePolicy";

// A SATHEE MITRA day can be approved up to 7 days after check-out (server rule).
export { APPROVAL_WINDOW_MS };
const APPROVAL_WINDOW_DAYS = Math.ceil(APPROVAL_WINDOW_MS / 86400000);
const VISHIST_DAYS = 30;
const REFRESH_MS = 5 * 60 * 1000;
// Fired after an approval so the menu badge and the dashboard card agree.
export const APPROVALS_CHANGED = "sathee-approvals-changed";

const isoDate = (date) => {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDate(d);
};

/**
 * What the admin still has to approve at this portal's centre:
 *  ready     SATHEE MITRA days checked in and out, not approved, still inside
 *            the 7-day window (most urgent first)
 *  waiting   checked in today, not checked out yet (approve after check-out)
 *  vishist   SATHEE Vishist visits recorded as "came", not approved yet
 * `count` = ready + vishist (what the admin can act on now).
 */
export function usePendingApprovals(portalName, enabled = true) {
  const [state, setState] = useState({ ready: [], waiting: [], vishist: [], count: 0, loaded: false });

  const load = useCallback(async () => {
    if (!enabled || !portalName) return;
    const centre = getCentreValueFromPortal(portalName) || "";
    const [mitra, vishist] = await Promise.all([
      fetchMitraAttendanceRange(daysAgo(APPROVAL_WINDOW_DAYS + 1), daysAgo(0)).catch(() => []),
      fetchVishistAttendanceRange(daysAgo(VISHIST_DAYS - 1), daysAgo(0), centre).catch(() => []),
    ]);
    const now = Date.now();
    const mine = mitra.filter((r) => matchesPortalCentre(r.centre, portalName) && !r.approved && r.arrivalTime);
    const ready = mine
      .filter((r) => r.departureTime)
      .map((r) => ({ ...r, msLeft: APPROVAL_WINDOW_MS - (now - new Date(r.departureTime).getTime()) }))
      .filter((r) => r.msLeft > 0)
      .sort((a, b) => a.msLeft - b.msLeft);
    const today = daysAgo(0);
    const waiting = mine.filter((r) => !r.departureTime && r.date === today);
    const pendingVisits = vishist
      .filter((v) => (v.status || "pending") === "pending")
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    setState({ ready, waiting, vishist: pendingVisits, count: ready.length + pendingVisits.length, loaded: true });
  }, [portalName, enabled]);

  useEffect(() => {
    if (!enabled || !portalName) return undefined;
    let timer = null;
    const run = () => {
      load();
    };
    timer = setInterval(run, REFRESH_MS);
    window.addEventListener(APPROVALS_CHANGED, run);
    Promise.resolve().then(run);
    return () => {
      clearInterval(timer);
      window.removeEventListener(APPROVALS_CHANGED, run);
    };
  }, [load, enabled, portalName]);

  return { ...state, reload: load };
}
