import { useState } from "react";
import { Check, GraduationCap, Loader2, X } from "lucide-react";
import { markClassTeacher } from "../../services/vishistAttendance";
import DiaryFields from "./DiaryFields";
import { EMPTY_DIARY, diaryReady } from "../../utils/vishistDiary";

/**
 * Inside a class card: "Did Shyam Sir take this class?" for a visiting
 * teacher named in the timetable. One tap; the admin approves it later on the
 * SATHEE VISHIST attendance page.
 */
export default function ClassTeacherCheck({ teacher, time, subject, date, centre, record, onSaved }) {
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  // "Came" first asks what was taught.
  const [asking, setAsking] = useState(false);
  const [diary, setDiary] = useState(EMPTY_DIARY);

  const answer = async (came) => {
    setSaving(came ? "yes" : "no");
    setError("");
    try {
      onSaved(await markClassTeacher({ date, time, subject, teacher, came, centre, ...(came ? diary : {}) }));
      setAsking(false);
    } catch (err) {
      if (err?.response?.status === 409 && err.response.data?.record) onSaved(err.response.data.record);
      else setError(err?.response?.data?.message || "That didn't save. Please try again.");
    } finally {
      setSaving("");
    }
  };

  return (
    <div className="mx-5 mt-4 rounded-xl border border-violet-200 bg-violet-50/70 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-slate-800">
          <GraduationCap size={18} className="shrink-0 text-violet-600" />
          <span>
            <strong>{teacher}</strong>
            {time ? <span className="text-slate-500"> · {time}</span> : null}
          </span>
        </p>
        {record ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset ${
              record.status === "absent"
                ? "bg-slate-100 text-slate-700 ring-slate-200"
                : "bg-emerald-50 text-emerald-700 ring-emerald-200"
            }`}
          >
            {record.status === "absent" ? <X size={14} /> : <Check size={14} />}
            {record.status === "absent"
              ? "Didn't come"
              : record.status === "approved"
                ? "Came · approved"
                : "Came · waiting for admin"}
          </span>
        ) : (
          <div className="flex gap-2">
            <span className="self-center text-sm text-slate-600">Did they take this class?</span>
            <button
              type="button"
              disabled={Boolean(saving)}
              onClick={() => setAsking(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving === "yes" ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Came
            </button>
            <button
              type="button"
              disabled={Boolean(saving)}
              onClick={() => answer(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {saving === "no" ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />} Didn&apos;t come
            </button>
          </div>
        )}
      </div>
      {asking && !record ? (
        <div className="mt-3 space-y-2 rounded-xl border border-violet-200 bg-white p-3">
          <p className="text-sm font-semibold text-slate-800">What did {teacher} teach?</p>
          <DiaryFields value={diary} onChange={setDiary} autoFocus subject={subject || ""} />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={Boolean(saving) || !diaryReady(diary, subject || "")}
              onClick={() => answer(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving === "yes" ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save: came
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
            >
              Back
            </button>
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
