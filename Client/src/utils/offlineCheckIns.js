import { uploadMitraAttendancePhoto } from "../services/mitraAttendance";

/**
 * SATHEE MITRA check-ins taken with no internet are kept on the phone
 * (IndexedDB) and sent when the network is back: when the app opens, when the
 * phone comes online, and every minute while any are waiting. The server
 * keeps the time the selfie was taken (capturedAt) and notes it was sent later.
 *
 * Events on window: "sathee-checkin-sent" (detail: { item, record }) and
 * "sathee-checkin-failed" (detail: { item, message }) when the server refused
 * it (e.g. too far from the Kendra); a refused one is removed.
 */
const DB = "sathee-offline";
const STORE = "checkins";

const open = () =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("This browser can't save check-ins offline."));
      return;
    }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const tx = async (mode, run) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const result = run(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(result?.result ?? result);
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
};

/** Keeps one check-in on the phone (a retake of the same day/type replaces it). */
export const queueCheckIn = ({ userId, date, type, file, position, capturedAt, profile, earlyReason = "" }) =>
  tx("readwrite", (store) =>
    store.put({
      key: `${userId}|${date}|${type}`,
      userId: String(userId),
      date,
      type,
      blob: file,
      fileName: file.name || `${type}.jpg`,
      position: position || null,
      capturedAt,
      profile,
      earlyReason,
    })
  );

const allQueued = () =>
  tx("readonly", (store) => store.getAll()).then((rows) => rows || []);

/** Check-ins of this user still waiting on the phone. */
export const queuedCheckIns = async (userId) => {
  try {
    return (await allQueued()).filter((row) => row.userId === String(userId));
  } catch {
    return [];
  }
};

const removeQueued = (key) => tx("readwrite", (store) => store.delete(key));

let flushing = null;

/** Tries to send everything waiting. Safe to call often. */
export const flushCheckIns = () => {
  if (flushing) return flushing;
  flushing = (async () => {
    let rows;
    try {
      rows = await allQueued();
    } catch {
      return;
    }
    // Arrival before departure, oldest first.
    rows.sort((a, b) => (a.type === b.type ? a.capturedAt.localeCompare(b.capturedAt) : a.type === "arrival" ? -1 : 1));
    for (const item of rows) {
      try {
        const record = await uploadMitraAttendancePhoto({
          userId: item.userId,
          name: item.profile?.name,
          email: item.profile?.email,
          centre: item.profile?.centre,
          centreId: item.profile?.centre,
          date: item.date,
          type: item.type,
          file: new File([item.blob], item.fileName, { type: item.blob.type || "image/jpeg" }),
          position: item.position,
          capturedAt: item.capturedAt,
          earlyReason: item.earlyReason || "",
        });
        await removeQueued(item.key);
        window.dispatchEvent(new CustomEvent("sathee-checkin-sent", { detail: { item, record } }));
      } catch (err) {
        const status = err?.response?.status;
        // Refused by the server (too far, too old...): sending again won't help.
        if (status && status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429) {
          await removeQueued(item.key);
          window.dispatchEvent(
            new CustomEvent("sathee-checkin-failed", {
              detail: { item, message: err?.response?.data?.message || "The saved check-in was not accepted." },
            })
          );
          continue;
        }
        // Still no network (or logged out / server busy): stop, try later.
        break;
      }
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
};

let started = false;

/** Starts sending saved check-ins in the background (once per app load). */
export const startCheckInSync = () => {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", () => flushCheckIns());
  setInterval(() => {
    if (navigator.onLine !== false) flushCheckIns();
  }, 60000);
  flushCheckIns();
};
