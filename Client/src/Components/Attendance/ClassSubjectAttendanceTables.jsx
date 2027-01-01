import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Camera, ImagePlus, Loader2, Pencil, Save, X } from "lucide-react";
import { getSession } from "../../utils/authSession";
import { isAdminRole } from "../../utils/portalMapping";
import SelfieCamera from "./SelfieCamera";
import { compressImageForUpload } from "../../utils/compressImage";
import { classDraftKey, clearClassDraft, loadClassDraft, saveClassDraft } from "../../utils/classDraft";
import { loadTimetableForPortal } from "../../services/timetables";
import {
  fetchDailySubjectAttendance,
  saveDailySubjectAttendance,
} from "../../services/dailySubjectAttendance";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { getClassesForDate, weekdayNameFromDate } from "../../utils/todayClasses";
import { batchGroupLabel, batchGroupOf, classSubjectFor, isBatchSubject, sortByBatchGroup } from "../../utils/combinedBatches";
import { loadScheduleForPortal } from "../../services/schedules";
import { suggestTopic } from "../../utils/scheduleTopics";
import { fetchVishistAttendance } from "../../services/vishistAttendance";
import ClassTeacherCheck from "./ClassTeacherCheck";
import { fetchStudentLeaves } from "../../services/studentLeaves";

// "SHYAM SIR" / "Shyam Sir" -> "shyam", to find a teacher's saved answer.
const teacherKey = (name = "") =>
  String(name || "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["sir", "maam", "mam", "madam", "mr", "mrs", "ms", "dr", "ji"].includes(w))
    .join(" ");

const toInputDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const normalizeCourseKey = (course = "") => {
  const normalized = String(course)
    .toUpperCase()
    .replace(/[^A-Z]/g, "");

  if (normalized.includes("JEE")) return "JEE";
  if (normalized.includes("NEET")) return "NEET";
  if (normalized.includes("SSC")) return "SSC";
  if (normalized.includes("CLAT")) return "CLAT";
  if (normalized.includes("IBPS") || normalized.includes("IPBS")) return "IBPS";
  if (normalized.includes("ICAR")) return "ICAR";
  if (normalized.includes("CUET")) return "CUET";
  if (normalized.includes("RRB")) return "RRB";
  return normalized;
};

const normalizeSubject = (value = "") =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const normalizeSearch = (value = "") =>
  String(value || "").trim().toLowerCase();

const studentDisplayId = (student) =>
  student?.studentId || student?.enrollmentNo || student?.Student_ID || student?.id || "—";

const classHeading = (classItem, students = []) => {
  const explicit = String(classItem.course || "").trim();
  if (explicit) {
    // Combined batch: "Quantitative Aptitude (SSC + IBPS + RRB)".
    const joining = [
      ...new Set(
        students
          .map((s) => normalizeCourseKey(s.course))
          .filter((c) => c && c !== normalizeCourseKey(explicit))
      ),
    ].sort();
    return `${classItem.subject} (${[explicit, ...joining].join(" + ")})`;
  }

  // Timetable slot has no course — show the course(s) the matched students
  // belong to, e.g. "Chemistry (JEE, NEET)".
  const derived = [
    ...new Set(students.map((s) => normalizeCourseKey(s.course)).filter(Boolean)),
  ].sort();
  if (derived.length) {
    return `${classItem.subject} (${derived.join(", ")})`;
  }
  return classItem.subject;
};

const classKey = (classItem, index) =>
  `${classItem.time || "notime"}::${classItem.subject || ""}::${classItem.course || ""}::${index}`;

const EMPTY_LEAVES = new Map();

function ClassAttendanceTable({
  classItem,
  students,
  date,
  centre,
  suggestedTopic = "",
  teacherRecord = null,
  onTeacherSaved,
  index,
  onLeave = EMPTY_LEAVES,
}) {
  const [statusById, setStatusById] = useState({});
  // Filled from the teaching schedule (which may load a moment later); the
  // SATHEE MITRA changes it only if they taught something else. Once saved,
  // it shows what was saved.
  const [typedTopic, setTypedTopic] = useState(null); // null = not changed by hand
  const [savedTopic, setSavedTopic] = useState("");
  const topic = typedTopic ?? (savedTopic || suggestedTopic);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locked, setLocked] = useState(false);
  // Correcting a saved class: the marks as saved, to undo and to count changes.
  const [editing, setEditing] = useState(false);
  const [savedMarks, setSavedMarks] = useState({});
  const [confirm, setConfirm] = useState(null); // { present, absent, changed } before saving
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  // Several batch groups (SSC + RRB and JEE + NEET) in one class: list them
  // under their own headings; several courses: show each student's course.
  const hasSeveralGroups = new Set(students.map((s) => batchGroupOf(s.course).key)).size > 1;
  const hasSeveralCourses = new Set(students.map((s) => normalizeCourseKey(s.course))).size > 1;
  const [cameraOpen, setCameraOpen] = useState(false);
  const galleryRef = useRef(null);
  const draftKey = classDraftKey({ centre, date, subject: classItem.subject, time: classItem.time });
  // A draft found when the class loads; used once, then the live marks rule.
  const [draftRestored, setDraftRestored] = useState(false);
  useEffect(() => () => photoPreview && URL.revokeObjectURL(photoPreview), [photoPreview]);

  const loadExisting = useCallback(async () => {
    if (!classItem.subject || !students.length) {
      setStatusById({});
      setLocked(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      // Students from a joining course (e.g. RRB) are saved under their own
      // subject name, so read every subject this class covers.
      const subjects = [...new Set([classItem.subject, ...students.map((s) => s.classSubject).filter(Boolean)])];
      const records = (
        await Promise.all(
          subjects.map((subject) =>
            fetchDailySubjectAttendance({ date, subject, time: classItem.time || "", centre: centre || "" })
          )
        )
      ).flat();
      setSavedTopic(records.find((row) => row.topic)?.topic || "");
      const next = {};
      for (const row of records) {
        const id = String(row.studentId);
        if (row.status === "present" || row.status === "absent") {
          next[id] = row.status;
        }
      }
      const allMarked =
        students.length > 0 &&
        students.every((student) => {
          const status = next[String(student.id)];
          return status === "present" || status === "absent";
        });

      // Not saved yet: everyone starts as Present, so the SATHEE MITRA only
      // taps the students who are absent. Marks made before the phone closed
      // the page (e.g. while the camera was open) come back from the draft.
      if (!allMarked) {
        const draft = loadClassDraft(draftKey);
        for (const student of students) {
          const id = String(student.id);
          const drafted = draft?.statusById?.[id];
          if (next[id] !== "present" && next[id] !== "absent") {
            // Away on approved leave: starts as Absent.
            next[id] = drafted === "absent" || drafted === "present" ? drafted : onLeave.has(id) ? "absent" : "present";
          }
        }
        if (draft) {
          if (typeof draft.typedTopic === "string") setTypedTopic(draft.typedTopic);
          setDraftRestored(true);
        }
      } else {
        clearClassDraft(draftKey);
        setSavedMarks(next);
      }
      setStatusById(next);
      setLocked((prev) => prev || allMarked);
      if (allMarked) {
        setMessage((prev) => prev || "Attendance already saved for this class.");
      }
    } catch (err) {
      console.error("Load class attendance error:", err);
      setError(getApiErrorMessage(err, "Unable to load saved attendance"));
    } finally {
      setLoading(false);
    }
  }, [
    classItem.subject,
    classItem.time,
    centre,
    date,
    draftKey,
    onLeave,
    students.length,
    students.map((student) => `${student.id}:${student.classSubject || ""}`).join(","),
  ]);

  useEffect(() => {
    loadExisting();
  }, [loadExisting]);

  // Keep unsaved marks on the phone as they change.
  useEffect(() => {
    if (loading || locked || !Object.keys(statusById).length) return;
    saveClassDraft(draftKey, { statusById, typedTopic });
  }, [draftKey, statusById, typedTopic, loading, locked]);

  const setStatus = (studentId, status) => {
    if (locked) return;
    setStatusById((prev) => ({ ...prev, [String(studentId)]: status }));
    setMessage("");
    setError("");
  };

  const markAll = (status) => {
    if (locked) return;
    const next = {};
    for (const student of students) {
      next[String(student.id)] = status;
    }
    setStatusById(next);
    setMessage("");
    setError("");
  };

  // Photos from the camera are several MB: shrink them on the phone first
  // (fast upload on a slow network, well under the server's limit).
  const acceptPhoto = async (file) => {
    if (!file) return;
    if (!file.type?.startsWith("image/")) {
      setError("Please choose a photo (an image file).");
      return;
    }
    setError("");
    setPhotoBusy(true);
    try {
      const small = await compressImageForUpload(file).catch(() => file);
      setPhotoFile(small);
      setPhotoPreview(URL.createObjectURL(small));
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePhotoChange = (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    acceptPhoto(file);
  };

  const removePhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
  };

  const startEditing = () => {
    setLocked(false);
    setEditing(true);
    setError("");
    setMessage("Change the marks that were wrong, then tap Save changes. The admin will see what was changed.");
  };

  const cancelEditing = () => {
    setStatusById(savedMarks);
    setEditing(false);
    setLocked(true);
    setMessage("");
    setError("");
    clearClassDraft(draftKey);
  };

  // Step 1: check every student is marked, then ask "did you take attendance?"
  const handleSave = () => {
    if (locked || saving) return;
    const marks = students.map((student) => statusById[String(student.id)]);
    if (!marks.some((m) => m === "present" || m === "absent")) {
      setError("Mark at least one student Present or Absent before saving.");
      setMessage("");
      return;
    }
    if (marks.some((m) => m !== "present" && m !== "absent")) {
      setError("Mark Present or Absent for every student before saving.");
      setMessage("");
      return;
    }
    const changed = editing
      ? students.filter((student) => savedMarks[String(student.id)] && savedMarks[String(student.id)] !== statusById[String(student.id)]).length
      : null;
    setConfirm({
      present: marks.filter((m) => m === "present").length,
      absent: marks.filter((m) => m === "absent").length,
      changed,
    });
  };

  // Step 2: confirmed, save.
  const doSave = async () => {
    setConfirm(null);
    if (locked || saving) return;

    const records = students
      .map((student) => {
        const status = statusById[String(student.id)];
        if (status !== "present" && status !== "absent") return null;
        return {
          studentId: student.id,
          name: student.name,
          status,
          // e.g. an RRB student in SSC "Quantitative Aptitude" -> "Mathematics".
          ...(student.classSubject && student.classSubject !== classItem.subject
            ? { subject: student.classSubject }
            : {}),
        };
      })
      .filter(Boolean);

    if (!records.length) {
      setError("Mark at least one student Present or Absent before saving.");
      setMessage("");
      return;
    }

    if (records.length < students.length) {
      setError("Mark Present or Absent for every student before saving.");
      setMessage("");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await saveDailySubjectAttendance({
        date,
        subject: classItem.subject,
        time: classItem.time || "",
        course: classItem.course || null,
        centre: centre || null,
        topic: topic.trim() || null,
        records,
        photo: photoFile,
      });
      const failed = Array.isArray(result?.errors) ? result.errors.length : 0;
      if (failed > 0) {
        setError(
          `Saved ${result.savedCount || 0}, but ${failed} row(s) failed.`
        );
      } else {
        setLocked(true);
        setEditing(false);
        clearClassDraft(draftKey);
        setMessage(
          result.changed
            ? `Saved. ${result.changed} student${result.changed === 1 ? "" : "s"} changed; the admin will see this correction.`
            : `Saved attendance for ${result.savedCount || records.length} student(s).`
        );
      }
      if (photoFile) {
        setPhotoFile(null);
      }
      await loadExisting();
    } catch (err) {
      console.error("Save class attendance error:", err);
      setError(getApiErrorMessage(err, "Unable to save attendance"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-slate-900">
            {classHeading(classItem, students)}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {classItem.time ? `${classItem.time} · ` : ""}
            {students.length} student{students.length === 1 ? "" : "s"}
            {locked ? " · Saved" : editing ? " · Correcting saved attendance" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {locked && canCorrect(date) ? (
            <button
              type="button"
              onClick={startEditing}
              disabled={saving || loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Pencil size={15} /> Edit attendance
            </button>
          ) : null}
          {editing && !saving ? (
            <button
              type="button"
              onClick={cancelEditing}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleSave}
            disabled={locked || saving || loading || !students.length}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
              locked ? "bg-emerald-600" : "bg-sky-600 hover:bg-sky-700"
            }`}
          >
            <Save size={16} />
            {locked ? "Saved" : saving ? "Saving…" : editing ? "Save changes" : "Save"}
          </button>
        </div>
      </div>

      {confirm ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-label="Confirm attendance">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-slate-800 shadow-xl">
            <h4 className="text-lg font-bold text-slate-900">{editing ? "Save these changes?" : "Did you take attendance?"}</h4>
            <p className="mt-1 text-sm text-slate-600">{classHeading(classItem, students)}{classItem.time ? ` · ${classItem.time}` : ""}</p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-emerald-50 px-3 py-2 ring-1 ring-emerald-200">
                <p className="text-2xl font-bold text-emerald-700">{confirm.present}</p>
                <p className="text-xs font-semibold text-emerald-800">Present</p>
              </div>
              <div className="rounded-xl bg-red-50 px-3 py-2 ring-1 ring-red-200">
                <p className="text-2xl font-bold text-red-700">{confirm.absent}</p>
                <p className="text-xs font-semibold text-red-800">Absent</p>
              </div>
            </div>
            {confirm.absent === 0 ? (
              <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>
                  <b>Nobody is marked absent.</b> Check that every student is really in the class before saving.
                </span>
              </p>
            ) : null}
            {editing ? (
              <p className="mt-3 text-sm text-slate-700">
                {confirm.changed
                  ? `${confirm.changed} student${confirm.changed === 1 ? "" : "s"} changed. The admin will see this correction.`
                  : "Nothing has changed from what was saved."}
              </p>
            ) : null}
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={doSave} className="flex-1 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-700">
                Yes, save
              </button>
              <button type="button" onClick={() => setConfirm(null)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">
                Go back
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {message ? (
        <div className="mx-5 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {classItem.teacher ? (
        <ClassTeacherCheck
          teacher={classItem.teacher}
          time={classItem.time}
          subject={classItem.subject}
          date={date}
          centre={centre}
          record={teacherRecord}
          onSaved={onTeacherSaved}
        />
      ) : null}

      <div className="mx-5 mt-4 grid gap-1.5">
        <label htmlFor={`topic-${index}`} className="text-sm font-semibold text-slate-700">
          Topic taught
        </label>
        <input
          id={`topic-${index}`}
          type="text"
          value={topic}
          onChange={(e) => setTypedTopic(e.target.value)}
          disabled={locked || saving}
          placeholder="What did you teach in this class?"
          className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 disabled:bg-slate-50 disabled:text-slate-600"
        />
        {!locked && suggestedTopic && typedTopic === null && !savedTopic ? (
          <p className="text-xs text-slate-500">
            Filled in from your teaching schedule. Change it if you taught something else.
          </p>
        ) : null}
      </div>

      <div className="mx-5 mt-4 grid gap-3">
        <p className="text-sm font-semibold text-slate-700">Class Photo Proof</p>
        {draftRestored && !locked ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
            Your marks from before were kept. Add the photo again if it&apos;s missing, then Save.
          </p>
        ) : null}
        {/* Camera inside the app: the phone's camera app can make Android
            close the portal, which came back as a blank page. */}
        <SelfieCamera
          open={cameraOpen}
          facing="environment"
          title="Class photo"
          onPhoto={acceptPhoto}
          onClose={() => setCameraOpen(false)}
          onUsePhoneCamera={() => galleryRef.current?.click()}
        />
        <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
        {photoPreview ? (
          <div className="relative">
            <img
              src={photoPreview}
              alt="Class photo"
              className="h-40 w-full rounded-xl border border-slate-200 object-cover"
            />
            {!locked && !saving ? (
              <button
                type="button"
                onClick={removePhoto}
                aria-label="Remove photo"
                className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white"
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
        ) : null}
        {!locked ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              disabled={saving || photoBusy}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-3 py-2.5 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
            >
              {photoBusy ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
              {photoPreview ? "Retake photo" : "Take photo"}
            </button>
            <button
              type="button"
              onClick={() => galleryRef.current?.click()}
              disabled={saving || photoBusy}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <ImagePlus size={16} /> From gallery
            </button>
          </div>
        ) : null}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead>
            <tr className="bg-[#CCD2DD]">
              <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-700 w-12">
                S.No
              </th>
              <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-700">
                Student Name
              </th>
              <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-700">
                Gender
              </th>
              <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-700">
                Student ID
              </th>
              <th className="px-5 py-3 text-center text-xs font-semibold uppercase tracking-wider text-gray-700">
                <div className="flex items-center justify-center gap-4">
                  <span>Status</span>
                  <button
                    type="button"
                    onClick={() => markAll("present")}
                    disabled={locked || !students.length || loading}
                    className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                    title="Mark all Present"
                  >
                    P
                  </button>
                  <button
                    type="button"
                    onClick={() => markAll("absent")}
                    disabled={locked || !students.length || loading}
                    className="rounded-md border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700 hover:bg-red-100 disabled:opacity-40"
                    title="Mark all Absent"
                  >
                    A
                  </button>
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-sm text-gray-400">
                  Loading attendance…
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-sm text-gray-400">
                  No students enrolled for this subject
                  {classItem.course ? ` / ${classItem.course}` : ""}.
                </td>
              </tr>
            ) : (
              students.map((student, rowIndex) => {
                const id = String(student.id);
                const status = statusById[id] || "";
                const isEven = rowIndex % 2 === 0;
                // A heading row where a new batch group starts (only when the
                // class has more than one group, e.g. SSC + RRB and JEE + NEET).
                const group = batchGroupOf(student.course);
                const groupStarts =
                  hasSeveralGroups && (rowIndex === 0 || batchGroupOf(students[rowIndex - 1].course).key !== group.key);
                const groupStudents = groupStarts ? students.filter((s) => batchGroupOf(s.course).key === group.key) : [];
                return (
                  <Fragment key={`${classKey(classItem, index)}-${id}`}>
                  {groupStarts ? (
                    <tr className="bg-slate-100">
                      <td colSpan={5} className="px-5 py-2 text-xs font-bold uppercase tracking-wide text-slate-700">
                        {batchGroupLabel(group, groupStudents)}
                        <span className="ml-2 font-medium normal-case text-slate-500">
                          {groupStudents.length} student{groupStudents.length === 1 ? "" : "s"}
                        </span>
                      </td>
                    </tr>
                  ) : null}
                  <tr
                    className={isEven ? "bg-white" : "bg-[#f8f9fb]"}
                  >
                    <td className="px-5 py-3.5 text-sm text-gray-400 tabular-nums">
                      {String(rowIndex + 1).padStart(2, "0")}
                    </td>
                    <td className="px-5 py-3.5 text-sm font-medium text-gray-800">
                      {student.name || "—"}
                      {onLeave.has(String(student.id)) ? (
                        <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">Gone home</span>
                      ) : null}
                      {(classItem.course &&
                        normalizeCourseKey(student.course) !== normalizeCourseKey(classItem.course)) ||
                      (!classItem.course && hasSeveralCourses) ? (
                        <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                          {normalizeCourseKey(student.course)}
                        </span>
                      ) : null}
                      {isBatchSubject(student.classSubject) ? (
                        <span
                          title="Sits this class with the batch; not one of their own subjects, so it doesn't change their subject attendance %"
                          className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200"
                        >
                          Batch class
                        </span>
                      ) : null}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-gray-600">
                      {student.gender || "—"}
                    </td>
                    <td className="px-5 py-3.5 text-sm tabular-nums text-gray-600">
                      {studentDisplayId(student)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-center gap-6">
                        <label
                          className={`inline-flex items-center gap-2 text-sm text-emerald-700 ${
                            locked ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`status-${classKey(classItem, index)}-${id}`}
                            checked={status === "present"}
                            disabled={locked}
                            onChange={() => setStatus(id, "present")}
                            className="h-4 w-4 accent-emerald-600"
                          />
                          P
                        </label>
                        <label
                          className={`inline-flex items-center gap-2 text-sm text-red-700 ${
                            locked ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`status-${classKey(classItem, index)}-${id}`}
                            checked={status === "absent"}
                            disabled={locked}
                            onChange={() => setStatus(id, "absent")}
                            className="h-4 w-4 accent-red-600"
                          />
                          A
                        </label>
                      </div>
                    </td>
                  </tr>
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// A SATHEE MITRA can correct a saved class for today and the last 2 days
// (the same window as marking a class late); the admin any day.
const EDIT_DAYS = 2;
const pad2 = (n) => String(n).padStart(2, "0");
const localIso = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const canCorrect = (date) => {
  if (isAdminRole(getSession()?.role)) return true;
  const oldest = new Date();
  oldest.setDate(oldest.getDate() - EDIT_DAYS);
  return Boolean(date) && date >= localIso(oldest) && date <= localIso(new Date());
};

export default function ClassSubjectAttendanceTables({
  portalName = "",
  userCentre = null,
  students = [],
  studentsLoading = false,
  isCustomCentre = false,
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [timetable, setTimetable] = useState(null);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [scheduleRows, setScheduleRows] = useState([]);
  // Visiting teachers already marked for the chosen day (per class).
  const [teacherVisits, setTeacherVisits] = useState([]);
  const [selectedTime, setSelectedTime] = useState("");
  const [selectedCourse, setSelectedCourse] = useState("");
  const [appliedSubject, setAppliedSubject] = useState("");
  const [appliedTime, setAppliedTime] = useState("");
  const [appliedCourse, setAppliedCourse] = useState("");
  // All of the day's classes show straight away; the filters only narrow
  // them down (many SATHEE MITRAs never pressed Go and saw "no classes").
  const [hasSearched, setHasSearched] = useState(true);
  // 0 = today; 1-2 = a class forgotten yesterday or the day before (the
  // server allows a SATHEE MITRA up to 2 days late).
  const [daysBack, setDaysBack] = useState(0);
  const dayOptions = useMemo(
    () =>
      [0, 1, 2].map((back) => {
        const d = new Date();
        d.setDate(d.getDate() - back);
        return {
          back,
          date: toInputDate(d),
          weekday: weekdayNameFromDate(d),
          label: back === 0 ? "Today" : back === 1 ? "Yesterday" : d.toLocaleDateString("en-IN", { weekday: "long" }),
          long: d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" }),
        };
      }),
    []
  );
  const selectedDay = dayOptions[daysBack];
  const date = selectedDay.date;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (isCustomCentre) {
        setTimetable(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");
      try {
        const { timetable: data } = await loadTimetableForPortal(portalName, {
          canMigrate: false,
        });
        if (cancelled) return;
        setTimetable(data || null);
      } catch (err) {
        console.error("Class attendance tables load error:", err);
        if (!cancelled) {
          setTimetable(null);
          setError(getApiErrorMessage(err, "Unable to load class attendance"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [portalName, isCustomCentre]);

  // The monthly teaching schedule, to fill in each class's topic.
  useEffect(() => {
    if (isCustomCentre) return undefined;
    let active = true;
    loadScheduleForPortal(portalName, { canMigrate: false })
      .then(({ schedule }) => active && setScheduleRows(Array.isArray(schedule?.rows) ? schedule.rows : []))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [portalName, isCustomCentre]);

  // Students on approved "gone to hometown" leave that day: tagged, start as Absent.
  const [onLeave, setOnLeave] = useState(() => new Map());
  useEffect(() => {
    if (isCustomCentre) return undefined;
    let active = true;
    fetchStudentLeaves({ from: date, to: date })
      .then((rows) => active && setOnLeave(new Map(rows.filter((l) => l.status === "approved" && l.from <= date && date <= l.to).map((l) => [l.studentId, l]))))
      .catch(() => active && setOnLeave(new Map()));
    return () => {
      active = false;
    };
  }, [date, isCustomCentre]);

  useEffect(() => {
    if (isCustomCentre) return undefined;
    let active = true;
    fetchVishistAttendance(date, portalName)
      .then((rows) => active && setTeacherVisits(rows.filter((r) => r.timeSlot)))
      .catch(() => active && setTeacherVisits([]));
    return () => {
      active = false;
    };
  }, [date, portalName, isCustomCentre]);

  useEffect(() => {
    setSelectedSubject("");
    setSelectedTime("");
    setSelectedCourse("");
    setAppliedSubject("");
    setAppliedTime("");
    setAppliedCourse("");
  }, [timetable]);

  // A month timetable uses that date's own week; a weekly one the weekday.
  const { classes, unsupported, outOfRange } = useMemo(
    () => getClassesForDate(timetable, selectedDay.date),
    [timetable, selectedDay.date]
  );

  const subjectOptions = useMemo(
    () =>
      [...new Set(classes.map((item) => item.subject).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [classes]
  );

  const timeOptions = useMemo(
    () =>
      [...new Set(classes.map((item) => item.time).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [classes]
  );

  const courseOptions = useMemo(
    () =>
      [...new Set(classes.map((item) => item.course).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [classes]
  );

  const filteredClasses = useMemo(() => {
    if (!hasSearched) {
      return [];
    }

    // If Go is pressed with all filters left default, show all classes.
    if (!appliedSubject && !appliedTime && !appliedCourse) {
      return classes;
    }

    return classes.filter((item) => {
      const subjectMatch =
        !appliedSubject || normalizeSubject(item.subject) === normalizeSubject(appliedSubject);
      const timeMatch = !appliedTime || String(item.time || "").trim() === String(appliedTime).trim();
      const courseMatch = !appliedCourse || String(item.course || "").trim() === String(appliedCourse).trim();
      return subjectMatch && timeMatch && courseMatch;
    });
  }, [classes, appliedSubject, appliedTime, appliedCourse, hasSearched]);

  const centre = userCentre || portalName || "";

  if (loading || studentsLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-500 shadow-sm">
        Loading class attendance tables…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (unsupported || (!classes.length && daysBack === 0 && !timetable)) {
    return null;
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Mark Class Attendance</h2>
        <p className="mt-1 text-sm text-slate-500">
          Everyone starts as Present. Tap A for the students who are absent, then Save. Made a mistake? Tap Edit
          attendance on a saved class (today or the last 2 days); the admin sees every correction.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Which day">
        {dayOptions.map((option) => (
          <button
            key={option.back}
            type="button"
            aria-pressed={daysBack === option.back}
            onClick={() => setDaysBack(option.back)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset transition ${
              daysBack === option.back
                ? "bg-blue-600 text-white ring-blue-600"
                : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {daysBack > 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Marking a forgotten class for <strong>{selectedDay.long}</strong>. That&apos;s allowed up to 2 days
          late; the admin will see it was marked late.
        </p>
      ) : null}

      {!classes.length ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-5 py-8 text-center text-sm text-slate-500">
          {outOfRange
            ? `The uploaded timetable doesn't cover ${selectedDay.long}. Ask your admin to upload this month's timetable.`
            : `No classes on the timetable for ${selectedDay.long}.`}
        </p>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[180px]">
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Course
            </label>
            <select
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none"
            >
              <option value="">All courses</option>
              {courseOptions.map((course) => (
                <option key={course} value={course}>
                  {course}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[220px]">
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Subject
            </label>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none"
            >
              <option value="">All subjects</option>
              {subjectOptions.map((subject) => (
                <option key={subject} value={subject}>
                  {subject}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[180px]">
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Time Slot
            </label>
            <select
              value={selectedTime}
              onChange={(e) => setSelectedTime(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none"
            >
              <option value="">All time slots</option>
              {timeOptions.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setAppliedSubject(selectedSubject);
              setAppliedTime(selectedTime);
              setAppliedCourse(selectedCourse);
              setHasSearched(true);
            }}
            className="h-11 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-700"
          >
            Go
          </button>
        </div>

        {hasSearched ? (
          <p className="mt-3 text-sm text-slate-500">
            Showing {filteredClasses.length} matching class{filteredClasses.length === 1 ? "" : "es"}.
          </p>
        ) : null}
      </div>

      {filteredClasses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-5 py-8 text-center text-sm text-slate-500">
          {appliedSubject || appliedTime || appliedCourse
            ? "No class matches the selected filters."
            : "No classes on the timetable for this day."}
        </div>
      ) : (
        filteredClasses.map((classItem, index) => {
          // Includes IBPS / RRB students who sit SSC classes (see combinedBatches).
          // Listed by batch: SSC + RRB together, JEE + NEET together, then others.
          const matched = sortByBatchGroup(
            students
              .map((student) => ({ ...student, classSubject: classSubjectFor(student, classItem, classes) }))
              .filter((student) => student.classSubject)
          );

          return (
            <ClassAttendanceTable
              key={`${date}::${classKey(classItem, index)}`}
              classItem={classItem}
              students={matched}
              date={date}
              centre={centre}
              onLeave={onLeave}
              suggestedTopic={suggestTopic(scheduleRows, classItem.subject, date)}
              teacherRecord={
                classItem.teacher
                  ? teacherVisits.find(
                      (v) =>
                        String(v.timeSlot) === String(classItem.time) &&
                        teacherKey(v.teacherName || v.vishistName) === teacherKey(classItem.teacher)
                    ) || null
                  : null
              }
              onTeacherSaved={(record) =>
                setTeacherVisits((prev) => [...prev.filter((v) => v.id !== record.id), record])
              }
              index={index}
            />
          );
        })
      )}
    </div>
  );
}
