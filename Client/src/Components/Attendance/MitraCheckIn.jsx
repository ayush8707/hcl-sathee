import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, CloudOff, Loader2, LogIn, LogOut, MapPin, RotateCcw } from "lucide-react";
import { fetchOpenCheckout, uploadMitraAttendancePhoto } from "../../services/mitraAttendance";
import { fetchKendraTimings } from "../../services/kendraTimings";
import { duration, minutesEarly, timingFor, twelveHour } from "../../utils/kendraTimings";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { compressImageForUpload } from "../../utils/compressImage";
import { getBestPosition, getCurrentPosition } from "../../utils/geolocation";
import { flushCheckIns, queueCheckIn, queuedCheckIns, startCheckInSync } from "../../utils/offlineCheckIns";
import SelfieCamera from "./SelfieCamera";

// Laptops and computers have no GPS: their location is a guess that can be
// kilometres off, so check-in is refused. Tell them up front to use a phone.
const isComputer = () => {
  if (typeof window === "undefined") return false;
  const mobileAgent = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  return !mobileAgent && !touch;
};

const niceDay = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });

const formatTime = (value) =>
  value ? new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }) : "—";

/**
 * The SATHEE MITRA's own check-in, made as simple as possible:
 *  1. one big button (Check in, later Check out);
 *  2. it opens a selfie camera inside the app (no switching to the camera app,
 *     which low-memory phones answer by closing the installed app), with
 *     the phone's own camera app as a backup;
 *  3. the selfie saves straight away with time and location;
 *  4. if anything fails the photo is kept, so "Try again" doesn't need a new one;
 *  5. with no internet the check-in is saved on the phone (with the time the
 *     selfie was taken) and sent automatically when the network is back.
 */
export default function MitraCheckIn({ profile, date, record, onSaved }) {
  const fileRef = useRef(null);
  const [pending, setPending] = useState(null); // { type, file, url }
  const [step, setStep] = useState(""); // "" | "locating" | "saving"
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  // Check-ins saved on this phone, waiting for internet: { arrival?, departure? } = time taken.
  const [queued, setQueued] = useState({});
  // A day they checked in but forgot to check out: its check-out photo must be
  // uploaded first (marked late), then they can check in for today.
  const [openDay, setOpenDay] = useState(null);
  useEffect(() => {
    if (!profile.id) return undefined;
    let active = true;
    fetchOpenCheckout()
      .then((day) => active && setOpenDay(day))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profile.id, date]);
  const lateDate = openDay?.date || null;

  // The Kendra's closing time: checking out before it needs a reason.
  const [timings, setTimings] = useState([]);
  useEffect(() => {
    let active = true;
    fetchKendraTimings()
      .then((rows) => active && setTimings(rows))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  // { closeTime, minutesEarly, resend } while the reason box is open.
  const [reasonAsk, setReasonAsk] = useState(null);
  const [reason, setReason] = useState("");
  const reasonReady = reason.trim().length >= 5;

  const arrivalTime = record?.arrivalTime || queued.arrival;
  const departureTime = record?.departureTime || queued.departure;
  const next = !arrivalTime ? "arrival" : !departureTime ? "departure" : null;
  const waiting = Boolean(queued.arrival || queued.departure);
  // The parent passes a new onSaved each render; keep the latest without
  // restarting the effect below.
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);

  // Saved check-ins: show them, send them when possible, and follow their fate.
  useEffect(() => {
    if (!profile.id) return undefined;
    let active = true;
    startCheckInSync();
    queuedCheckIns(profile.id).then((rows) => {
      if (!active) return;
      setQueued(Object.fromEntries(rows.filter((row) => row.date === date).map((row) => [row.type, row.capturedAt])));
      if (rows.length) flushCheckIns();
    });
    const mine = (item) => item.userId === String(profile.id) && item.date === date;
    const onSent = ({ detail }) => {
      if (!mine(detail.item)) return;
      setQueued((prev) => ({ ...prev, [detail.item.type]: undefined }));
      setDone(`Your saved ${detail.item.type === "arrival" ? "check-in" : "check-out"} has been sent. ✅`);
      onSavedRef.current?.(detail.record);
    };
    const onFailed = ({ detail }) => {
      if (!mine(detail.item)) return;
      setQueued((prev) => ({ ...prev, [detail.item.type]: undefined }));
      setError(`Your saved ${detail.item.type === "arrival" ? "check-in" : "check-out"} was not accepted: ${detail.message}`);
    };
    window.addEventListener("sathee-checkin-sent", onSent);
    window.addEventListener("sathee-checkin-failed", onFailed);
    return () => {
      active = false;
      window.removeEventListener("sathee-checkin-sent", onSent);
      window.removeEventListener("sathee-checkin-failed", onFailed);
    };
  }, [profile.id, date]);
  const isArrival = next === "arrival";

  // Ask for location as soon as the page opens, so the "Allow location?"
  // question comes now (not in the middle of checking in) and GPS warms up.
  useEffect(() => {
    if (next) getCurrentPosition({ timeoutMs: 10000 });
  }, [next]);

  useEffect(() => () => pending?.url && URL.revokeObjectURL(pending.url), [pending]);

  const send = async (item) => {
    setError("");
    setDone("");
    try {
      setStep("locating");
      const located = await getBestPosition(); // GPS works without internet
      setStep("saving");
      const file = await compressImageForUpload(item.file);
      item.ready = { file, position: located.position || null };
      const saved = await uploadMitraAttendancePhoto({
        userId: profile.id,
        name: profile.name,
        email: profile.email,
        centre: profile.centre,
        centreId: profile.centre,
        date: item.date || date,
        type: item.type,
        file,
        position: located.position || null,
        capturedAt: item.capturedAt,
        earlyReason: item.earlyReason || "",
      });
      setPending(null);
      if (item.late) {
        setOpenDay(null);
        setDone(`Check-out for ${niceDay(item.date)} saved (marked as late). Now check in for today.`);
        return;
      }
      setDone(
        item.type === "arrival"
          ? `Checked in at ${formatTime(saved.arrivalTime)}. Have a good day!`
          : `Checked out at ${formatTime(saved.departureTime)}. Your day is complete.`
      );
      onSaved?.(saved);
    } catch (err) {
      const status = err?.response?.status;
      // The server says a check-out is missing from an earlier day: ask for it.
      // Checking out before closing time: the server wants the reason.
      if (status === 400 && err.response.data?.code === "earlyReason") {
        setReasonAsk({
          closeTime: err.response.data.closeTime,
          minutesEarly: err.response.data.minutesEarly,
          resend: true,
        });
        return;
      }
      if (status === 409 && err.response.data?.openCheckout) {
        setOpenDay(err.response.data.openCheckout);
        setPending(null);
        setError("");
        setDone("");
        return;
      }
      // No answer at all: no internet. Keep it on the phone and send later.
      if (!err?.response && item.ready) {
        try {
          await queueCheckIn({
            userId: profile.id,
            date: item.date || date,
            type: item.type,
            file: item.ready.file,
            position: item.ready.position,
            capturedAt: item.capturedAt,
            profile: { name: profile.name, email: profile.email, centre: profile.centre },
            earlyReason: item.earlyReason || "",
          });
          setQueued((prev) => ({ ...prev, [item.type]: item.capturedAt }));
          setPending(null);
          setDone(
            `No internet right now, so your ${item.type === "arrival" ? "check-in" : "check-out"} at ${formatTime(
              item.capturedAt
            )} is saved on this phone. It will be sent automatically when the internet is back. You don't need to do anything.`
          );
          return;
        } catch {
          // Can't store on this phone: fall through to Try again.
        }
      }
      setError(
        status === 400 || status === 403
          ? getApiErrorMessage(err, "Check-in was not accepted.")
          : !navigator.onLine
            ? "No internet right now. Your photo is kept: tap Try again when you're back online."
            : getApiErrorMessage(err, "Your photo didn't save. It's kept here: tap Try again.")
      );
    } finally {
      setStep("");
    }
  };

  const takePhoto = (file) => {
    if (!file || (!next && !lateDate)) return;
    const item = lateDate
      ? { type: "departure", date: lateDate, late: true, file, url: URL.createObjectURL(file), capturedAt: new Date().toISOString() }
      : {
          type: next,
          file,
          url: URL.createObjectURL(file),
          capturedAt: new Date().toISOString(),
          earlyReason: next === "departure" ? reason.trim() : "",
        };
    setPending(item);
    send(item);
  };

  const onPhoto = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    takePhoto(file);
  };

  // The phone's own camera app: the backup when the in-app camera can't start.
  const openPhoneCamera = () => fileRef.current?.click();

  const openCamera = () => {
    setError("");
    setDone("");
    // Leaving before the Kendra closes? Ask why first.
    if (next === "departure" && !lateDate && !reasonReady) {
      const timing = timingFor(profile.centre, timings);
      const early = timing ? minutesEarly(new Date(), timing) : 0;
      if (early) {
        setReasonAsk({ closeTime: timing.closeTime, minutesEarly: early, resend: false });
        return;
      }
    }
    setCameraOpen(true);
  };

  const continueWithReason = () => {
    if (!reasonReady) return;
    const ask = reasonAsk;
    setReasonAsk(null);
    if (ask?.resend && pending) send({ ...pending, earlyReason: reason.trim() });
    else setCameraOpen(true);
  };

  if (!next && !pending && !lateDate) {
    return (
      <div className="flex items-center gap-4 rounded-3xl border border-emerald-200 bg-emerald-50 px-6 py-5">
        <CheckCircle2 size={40} className="shrink-0 text-emerald-600" />
        <div>
          <p className="text-lg font-bold text-emerald-900">You&apos;re done for today</p>
          <p className="text-sm text-emerald-800">
            In {formatTime(arrivalTime)} · Out {formatTime(departureTime)}
          </p>
          <p className="mt-0.5 text-sm font-medium text-emerald-800">
            {waiting
              ? "📱 Saved on this phone, will be sent when the internet is back"
              : record?.approved
                ? "✅ Approved by admin"
                : "⏳ Waiting for admin approval"}
          </p>
          {done ? <p className="mt-1 text-sm text-emerald-800">{done}</p> : null}
          {error ? <p className="mt-1 text-sm text-red-700">{error}</p> : null}
        </div>
      </div>
    );
  }

  const busy = Boolean(step);
  const Icon = lateDate ? LogOut : isArrival ? LogIn : LogOut;

  return (
    <div className="rounded-3xl border border-blue-200 bg-gradient-to-b from-blue-50 to-white p-5 text-center sm:p-6">
      <input ref={fileRef} type="file" accept="image/*" capture="user" className="hidden" onChange={onPhoto} />
      <SelfieCamera
        open={cameraOpen}
        title={lateDate ? `Check-out selfie for ${niceDay(lateDate)}` : isArrival ? "Check-in selfie" : "Check-out selfie"}
        onPhoto={takePhoto}
        onClose={() => setCameraOpen(false)}
        onUsePhoneCamera={openPhoneCamera}
      />

      {lateDate ? (
        <>
          <p className="text-sm font-semibold uppercase tracking-wide text-orange-700">First, the missing check-out</p>
          <h3 className="mt-1 text-xl font-bold text-slate-900">You didn&apos;t check out on {niceDay(lateDate)}</h3>
          <p className="mt-1 text-sm text-slate-600">
            Take your check-out selfie for that day now. It is marked as late for the admin. Then you can check in for
            today.
          </p>
        </>
      ) : (
        <>
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
            {isArrival ? "Step 1 of 2" : "Step 2 of 2"}
          </p>
          <h3 className="mt-1 text-xl font-bold text-slate-900">
            {isArrival ? "Arrived at the Kendra?" : `Checked in at ${formatTime(arrivalTime)}. Leaving?`}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Tap the button and take a selfie. Time and location are saved automatically.
          </p>
        </>
      )}

      {reasonAsk ? (
        <div className="mx-auto mt-4 max-w-md rounded-2xl border border-amber-300 bg-amber-50 p-4 text-left">
          <p className="text-base font-bold text-amber-900">
            The Kendra closes at {twelveHour(reasonAsk.closeTime)}
          </p>
          <p className="mt-1 text-sm text-amber-900">
            You are checking out {reasonAsk.minutesEarly ? `${duration(reasonAsk.minutesEarly)} ` : ""}early. Please
            write the reason. The admin will see it with your attendance.
          </p>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 300))}
            rows={3}
            autoFocus
            placeholder="e.g. Doctor appointment, called to the district office…"
            className="mt-3 w-full rounded-xl border border-amber-300 bg-white p-3 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-amber-400"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={continueWithReason}
              disabled={!reasonReady}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-base font-bold text-white disabled:opacity-50"
            >
              <LogOut size={18} /> {reasonAsk.resend ? "Send check-out" : "Continue to selfie"}
            </button>
            <button
              type="button"
              onClick={() => setReasonAsk(null)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {isComputer() ? (
        <p className="mx-auto mt-3 flex max-w-md items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-left text-sm text-amber-900 ring-1 ring-amber-200">
          <MapPin size={16} className="mt-0.5 shrink-0" />
          <span>
            <b>Please check in from your phone.</b> Laptops and computers have no GPS, so they can&apos;t show that
            you are at the Kendra.
          </span>
        </p>
      ) : null}

      {queued.arrival && !record?.arrivalTime ? (
        <p className="mx-auto mt-3 inline-flex max-w-md items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          <CloudOff size={16} className="shrink-0" /> Your check-in is saved on this phone and will be sent when the
          internet is back.
        </p>
      ) : null}

      {pending ? (
        <img
          src={pending.url}
          alt="Your selfie"
          className="mx-auto mt-4 h-40 w-40 rounded-2xl object-cover ring-4 ring-white shadow"
        />
      ) : null}

      {busy ? (
        <p className="mt-5 inline-flex items-center gap-2 text-base font-semibold text-blue-700">
          <Loader2 size={20} className="animate-spin" />
          {step === "locating" ? "Finding your location…" : "Saving your photo…"}
        </p>
      ) : pending && error ? (
        <div className="mt-5 grid gap-2 sm:flex sm:justify-center">
          <button
            type="button"
            onClick={() => send(pending)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 py-4 text-lg font-bold text-white shadow-sm hover:bg-blue-700"
          >
            <RotateCcw size={22} /> Try again
          </button>
          <button
            type="button"
            onClick={openCamera}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-5 py-4 text-base font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Camera size={20} /> New photo
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={openCamera}
          className={`mt-5 inline-flex w-full items-center justify-center gap-3 rounded-2xl px-6 py-5 text-xl font-bold text-white shadow-md transition sm:w-auto sm:min-w-[18rem] ${
            lateDate ? "bg-orange-600 hover:bg-orange-700" : isArrival ? "bg-emerald-600 hover:bg-emerald-700" : "bg-blue-600 hover:bg-blue-700"
          }`}
        >
          <Icon size={26} />
          {lateDate ? `Check out for ${niceDay(lateDate).split(",")[0]}` : isArrival ? "Check in" : "Check out"}
        </button>
      )}

      {error ? (
        <p className="mx-auto mt-4 flex max-w-md items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-700">
          <MapPin size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : null}
      {done ? (
        <p className="mx-auto mt-4 max-w-md rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {done}
        </p>
      ) : null}
    </div>
  );
}
