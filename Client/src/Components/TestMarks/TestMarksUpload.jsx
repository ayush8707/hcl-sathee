import { useEffect, useMemo, useRef, useState } from "react";
import { fetchStudents } from "../../services/students";
import { fetchTests, createTest, deleteTest, saveTestMarks } from "../../services/testMarks";

const COURSES = ["JEE", "NEET", "SSC", "CLAT", "IBPS", "ICAR", "CUET", "RRB"];

/** "Mid  Assessment test " -> "mid assessment test", to spot the same name typed twice. */
const sameTestName = (value) => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

/** What is wrong with one subject's marks, in plain words, or null. */
const markError = (row) => {
  const obtainedText = String(row?.marksObtained ?? "").trim();
  const totalText = String(row?.totalMarks ?? "").trim();
  if (!totalText) return "Enter the total marks";
  if (!obtainedText) return "Enter the marks gained (0 if none)";
  const obtained = Number(obtainedText);
  const total = Number(totalText);
  if (!Number.isFinite(obtained) || !Number.isFinite(total)) return "Use numbers only, like 14 or 12.5";
  if (total <= 0) return "Total marks must be more than 0";
  if (obtained > total) return "Marks gained can't be more than the total";
  if (obtained < -total) return "Marks gained can't be below minus the total";
  return null;
};
const TEST_TYPES = [
  { value: "performance", label: "Performance Test (Weekly)" },
  { value: "pre-mid", label: "Pre-Mid (Monthly)" },
  { value: "mid", label: "Mid (in Six Months)" },
];

export default function TestMarksUpload({ mitraCentre = "", isCustomCentre = false }) {
  const [students, setStudents] = useState([]);
  const [testType, setTestType] = useState("");
  const [course, setCourse] = useState("");
  const [tests, setTests] = useState([]);
  const [testId, setTestId] = useState("");
  const [newTestName, setNewTestName] = useState("");
  const [testMenuOpen, setTestMenuOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]); // [{ subject, marksObtained, totalMarks }]
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  // Problems with each subject's marks, worked out from what is on screen
  // (never out of date). Negative marks are allowed: with negative marking
  // a subject can end below zero, but not below minus its total.
  const rowErrors = useMemo(() => {
    const errors = {};
    rows.forEach((row, i) => {
      const error = markError(row);
      if (error) errors[i] = error;
    });
    return errors;
  }, [rows]);
  const fileInputRef = useRef(null);

  // Load persisted course selection on mount
  useEffect(() => {
    const savedCourse = localStorage.getItem("testMarks_course");
    if (savedCourse && COURSES.includes(savedCourse)) {
      setCourse(savedCourse);
    }
  }, []);

  // Persist course selection to localStorage
  useEffect(() => {
    if (course) {
      localStorage.setItem("testMarks_course", course);
    }
  }, [course]);

  useEffect(() => {
    if (isCustomCentre) {
      setStudents([]);
      return;
    }
    fetchStudents().then(setStudents).catch(() => setStudents([]));
  }, [isCustomCentre]);

  useEffect(() => {
    if (!course || isCustomCentre) {
      setTests([]);
      setTestId("");
      setTestMenuOpen(false);
      return;
    }

    setTestId("");
    setRows([]);
        setSaveMessage("");
    setTestMenuOpen(false);

    fetchTests(course, mitraCentre)
      .then(setTests)
      .catch(() => setTests([]));
  }, [course, mitraCentre, isCustomCentre]);

  const courseStudents = useMemo(
    () => students.filter((s) => (s.course || "").toUpperCase().includes(course)),
    [students, course]
  );

  const selectedStudent = courseStudents.find((s) => String(s.id) === String(studentId));

  // How many students of this course already have marks in each test.
  const studentsPerTest = useMemo(() => {
    const counts = {};
    for (const s of courseStudents) {
      const ids = new Set((s.testMarks || []).map((m) => String(m.testId)));
      for (const id of ids) counts[id] = (counts[id] || 0) + 1;
    }
    return counts;
  }, [courseStudents]);

  const handleCreateTest = async () => {
    if (!course || !testType) return;
    const typed = sameTestName(newTestName);
    if (!typed) {
      setSaveMessage('Type a name for the test, e.g. "Weekly Test 1", then tap + Add.');
      return;
    }
    // Already exists (any capitals/spaces): pick it instead of making a copy.
    const existing = tests.find((t) => sameTestName(t.name) === typed);
    if (existing) {
      setTestId(String(existing.id));
      setNewTestName("");
      setTestMenuOpen(false);
      setSaveMessage(`"${existing.name}" already exists, so it is selected. Enter this student's marks under it.`);
      return;
    }
    // A test is named after the test, not the student (each test holds every student's marks).
    const student = students.find((st) => sameTestName(st.name) === typed);
    if (student) {
      setSaveMessage(
        `"${newTestName.trim()}" is a student's name. Name the test itself (e.g. "Weekly Test 1"), create it once, then choose each student below and enter their marks under that same test.`
      );
      return;
    }
    try {
      const created = await createTest({
        name: newTestName,
        course,
        centre: mitraCentre,
        testType,
      });

      // Verify test was created with correct course and refetch to ensure consistency
      if (created && String(created.course).toUpperCase() === String(course).toUpperCase()) {
        setTestId(String(created.id));
        setNewTestName("");
        setTestMenuOpen(false);
        setSaveMessage(
          created.existed
            ? `"${created.name}" already exists, so it is selected. Enter this student's marks under it.`
            : `Test "${created.name}" created. Choose each student and enter their marks under this test.`
        );

        // Refetch tests to ensure they're properly filtered by course
        try {
          const refreshedTests = await fetchTests(course, mitraCentre);
          setTests(refreshedTests);
        } catch (err) {
          console.error("Failed to refetch tests:", err);
          // Fallback: just use the created test
          setTests((prev) => [...prev, created]);
        }
      } else {
        setSaveMessage("Error: Test was not created with the correct course. Please try again.");
      }
    } catch (err) {
      setSaveMessage(err?.response?.data?.message || "Failed to create test");
    }
  };

  const handleDeleteTest = async (id, name) => {
    if (!id) return;
    const confirmDelete = window.confirm(`Delete test "${name}"? This will remove the test and its saved subject marks.`);
    if (!confirmDelete) return;

    try {
      await deleteTest(id);
      setTests((prev) => prev.filter((test) => String(test.id) !== String(id)));
      if (String(testId) === String(id)) {
        setTestId("");
        setRows([]);
      }
      setSaveMessage("");
    } catch (err) {
      setSaveMessage(err?.response?.data?.message || "Failed to delete test");
    } finally {
      setTestMenuOpen(false);
    }
  };

  const handleStartManualEntry = () => {
    if (selectedStudent?.subjects?.length) {
      setRows(selectedStudent.subjects.map((subject) => ({ subject, marksObtained: "", totalMarks: "" })));
      return;
    }
    setRows([{ subject: "", marksObtained: "", totalMarks: "" }]);
      };

  const uploadReady = Boolean(course && testType && testId && studentId);

  const handleUpload = () => {
    if (!uploadReady) return;
    fileInputRef.current?.click();
  };

  const handleFileChange = (event) => {
    const selectedFile = event.target.files?.[0] || null;
    setFile(selectedFile);
    if (selectedFile) {
      setSaveMessage("Answer sheet file selected and will be saved when you save test marks.");
    }
  };

  const updateRow = (index, field, value) => {
    const nextValue = String(value).trim();
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: nextValue } : row)));

  };

  const handleSave = async () => {
    if (!testType || !testId || !studentId || !rows.length) return;

    // Check for validation errors
    if (Object.keys(rowErrors).length > 0) {
      setSaveMessage("Please fix validation errors before saving.");
      return;
    }

    // Only ask to override when the same selected test already has saved subject marks.
    // If the chosen test is different, it should be treated as a separate weekly/monthly entry.
    const existingMarksForSubjects = [];
    const studentTestMarks = Array.isArray(selectedStudent?.testMarks) ? selectedStudent.testMarks : [];

    for (const row of rows) {
      if (!row.subject) continue;

      const existingMark = studentTestMarks.find(
        (mark) =>
          mark?.subject === row.subject &&
          (mark?.testType || "performance") === testType &&
          String(mark?.testId) === String(testId)
      );

      if (existingMark) {
        existingMarksForSubjects.push(row.subject);
      }
    }

    if (existingMarksForSubjects.length > 0) {
      const selectedTestName = tests.find((t) => String(t.id) === String(testId))?.name || "this test";
      const subjectList = existingMarksForSubjects.join(", ");
      const confirmOverride = window.confirm(
        `Marks for ${subjectList} in the selected test "${selectedTestName}" already exist for ${selectedStudent?.name}.\n\nDo you want to override them?`
      );

      if (!confirmOverride) {
        setSaveMessage("Save cancelled.");
        return;
      }
    }

    setSaving(true);
    setSaveMessage("");
    try {
      const result = await saveTestMarks({
        testId,
        testType,
        studentId,
        course,
        centre: mitraCentre || selectedStudent?.centre,
        records: rows.map((r) => {
          const marksObtained = Number(r.marksObtained) || 0;
          const totalMarks = Number(r.totalMarks) || 0;
          const subjectPercentage = totalMarks > 0 ? Math.round((marksObtained / totalMarks) * 1000) / 10 : null;
          return {
            subject: r.subject,
            marksObtained,
            totalMarks,
            subjectPercentage,
            source: "manual",
          };
        }),
        answerSheetFile: file,
      });
      setSaveMessage(`Saved ${result.savedCount} subject mark(s).`);
    } catch (err) {
      setSaveMessage(err?.response?.data?.message || "Failed to save marks");
    } finally {
      setSaving(false);
    }
  };

  // Why Save is switched off, so the SATHEE MITRA knows what to do.
  const firstRowError = Object.entries(rowErrors)[0];
  const saveBlocker = !testType
    ? "Choose the test type at the top."
    : !testId
      ? newTestName.trim()
        ? `Tap "+ Add" next to "${newTestName.trim()}" to create the test, then Save.`
        : "Choose the test at the top (\"Select test\"), or type a new test name and tap \"+ Add\"."
      : !studentId
        ? "Choose the student."
        : !rows.length
          ? "Tap \"Manual Entry\" to type the marks."
          : firstRowError
            ? `${rows[firstRowError[0]]?.subject || "A subject"}: ${firstRowError[1]}.`
            : "";

  return (
    <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6 space-y-6">
      <h2 className="text-lg font-semibold text-slate-900">Test Marks</h2>

      <div className="grid gap-4 sm:grid-cols-4">
        <select
          className="rounded-xl border border-slate-300 bg-white p-2 text-sm text-slate-900"
          value={testType}
          onChange={(e) => {
            setTestType(e.target.value);
            setNewTestName("");
            setTestId("");
            setRows([]);
                        setSaveMessage("");
            setTestMenuOpen(false);
          }}
        >
          <option value="">Select Type</option>
          {TEST_TYPES.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>

        <select
          className="rounded-xl border border-slate-300 bg-white p-2 text-sm text-slate-900"
          value={course}
          onChange={(e) => {
            const newCourse = e.target.value;
            setCourse(newCourse);
            setTests([]); // Clear tests immediately to prevent cross-course contamination
            setNewTestName("");
            setTestId("");
            setRows([]);
                        setSaveMessage("");
            setTestMenuOpen(false);
          }}
        >
          <option value="">Select course</option>
          {COURSES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <div className="relative">
          <button
            type="button"
            className="w-full rounded-xl border border-slate-300 bg-white p-2 text-left text-sm text-slate-900"
            onClick={() => setTestMenuOpen((prev) => !prev)}
            disabled={!course || !testType}
          >
            {tests.find((t) => String(t.id) === String(testId))?.name || "Select test"}
          </button>

          {testMenuOpen && course && testType ? (
            <div className="absolute left-0 right-0 z-20 mt-1 rounded-xl border border-slate-200 bg-white shadow-lg">
              <div className="border-b border-slate-200 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Select test
              </div>
              {tests.length === 0 ? (
                <div className="px-3 py-3 text-sm text-slate-500">No tests found</div>
              ) : (
                tests.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 border-b border-slate-100 last:border-b-0">
                    <button
                      type="button"
                      className="flex-1 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                      onClick={() => {
                        setTestId(String(t.id));
                        // Keep marks already typed: picking the test last is common.
                                                setSaveMessage("");
                        setTestMenuOpen(false);
                      }}
                    >
                      {t.name}
                      <span className="ml-1.5 text-xs text-slate-400">
                        · {studentsPerTest[String(t.id)] || 0} student{studentsPerTest[String(t.id)] === 1 ? "" : "s"} marked
                      </span>
                    </button>
                    <button
                      type="button"
                      className="mr-2 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100"
                      onClick={() => handleDeleteTest(t.id, t.name)}
                    >
                      Delete
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : null}
        </div>

        <div className="flex gap-2">
          <input
            className="rounded-xl border border-slate-300 bg-white p-2 text-sm text-slate-900 flex-1"
            placeholder='New test name, e.g. "Weekly Test 1"'
            value={newTestName}
            onChange={(e) => setNewTestName(e.target.value)}
            disabled={!course}
          />
          <button
            className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-40"
            onClick={handleCreateTest}
            disabled={!course}
          >
            + Add
          </button>
        </div>
      </div>

      <select
        className="w-full rounded-xl border border-slate-300 bg-white p-2 text-sm text-slate-900"
        value={studentId}
        onChange={(e) => {
          setStudentId(e.target.value);
          setNewTestName("");
          setRows([]);
                    setSaveMessage("");
          setTestMenuOpen(false);
        }}
        disabled={!course || !testType}
      >
        <option value="">Select student</option>
        {courseStudents.map((s) => (
          <option key={s.id} value={s.id}>{s.name} — {s.studentId || s.id}</option>
        ))}
      </select>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex w-full items-center gap-3 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900">
          <span className="min-w-0 flex-1 truncate text-slate-500">
            {file ? file.name : "Choose File No file chosen"}
          </span>
          <button
            type="button"
            className="shrink-0 rounded-lg bg-sky-100 px-3 py-2 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-200"
            onClick={() => fileInputRef.current?.click()}
            disabled={!uploadReady}
          >
            Browse
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/*,.doc,.docx"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <button
          type="button"
          className={`rounded-xl px-4 py-2 text-xs font-medium text-white transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${uploadReady ? "bg-[#0b2e6f] hover:bg-[#08265d]" : "bg-sky-600 hover:bg-sky-700"}`}
          onClick={handleUpload}
          disabled={!uploadReady}
        >
          Upload
        </button>
        <button
          className="rounded-xl bg-slate-200 px-4 py-2 text-xs font-medium text-slate-800 disabled:opacity-40"
          onClick={handleStartManualEntry}
          disabled={!studentId}
        >
          Manual Entry
        </button>
      </div>
      <p className="text-xs text-slate-500">
        Upload the answer sheet document for backend saving, then type marks manually below.
      </p>

      {rows.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (saveBlocker || saving) return;
            handleSave();
          }}
          className="space-y-4"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-600">Manual entry — fields are editable.</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-300 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Centre</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{mitraCentre || "—"}</p>
            </div>
            <div className="rounded-xl border border-slate-300 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Date</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {new Date().toLocaleDateString("en-IN")}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {rows.map((row, i) => {
              const marksObtained = Number(row.marksObtained) || 0;
              const totalMarks = Number(row.totalMarks) || 0;
              const percentage = totalMarks > 0 ? ((marksObtained / totalMarks) * 100).toFixed(1) : "—";
              // Untouched rows aren't shown in red; the note under Save still says what's missing.
              const touched = String(row.marksObtained ?? "") !== "" || String(row.totalMarks ?? "") !== "";
              const hasError = touched ? rowErrors[i] : undefined;
              const isMarksExceeded = Boolean(hasError) && /gained|numbers/i.test(hasError);
              const isTotalZero = Boolean(hasError) && /total/i.test(hasError) && !isMarksExceeded;
              const isInvalid = hasError !== undefined;

              return (
                <div key={i} className="rounded-xl border border-slate-300 bg-white p-4">
                  <p className="mb-3 text-sm font-semibold text-slate-900">{row.subject}</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className={`rounded-lg border ${isMarksExceeded ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50"} p-3`}>
                      <label className={`block text-xs font-medium uppercase tracking-wide ${isMarksExceeded ? "text-red-600" : "text-slate-500"}`}>
                        Marks Gained
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        onWheel={(e) => e.target.blur()}
                        className={`mt-1 w-full bg-transparent text-lg font-semibold focus:outline-none ${isMarksExceeded ? "text-red-700" : "text-slate-900"}`}
                        value={row.marksObtained}
                        onChange={(e) => updateRow(i, "marksObtained", e.target.value)}
                      />
                      {isMarksExceeded && hasError && <p className="mt-1 text-xs text-red-600">{hasError}</p>}
                    </div>
                    <div className={`rounded-lg border ${isTotalZero ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50"} p-3`}>
                      <label className={`block text-xs font-medium uppercase tracking-wide ${isTotalZero ? "text-red-600" : "text-slate-500"}`}>
                        Total Marks
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        className={`mt-1 w-full bg-transparent text-lg font-semibold focus:outline-none ${isTotalZero ? "text-red-700" : "text-slate-900"}`}
                        value={row.totalMarks}
                        onChange={(e) => updateRow(i, "totalMarks", e.target.value)}
                        onWheel={(e) => e.target.blur()}
                      />
                      {isTotalZero && hasError && <p className="mt-1 text-xs text-red-600">{hasError}</p>}
                    </div>
                    <div className={`rounded-lg border ${isInvalid ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"} p-3`}>
                      <label className={`block text-xs font-medium uppercase tracking-wide ${isInvalid ? "text-red-700" : "text-emerald-700"}`}>
                        Percentage
                      </label>
                      <p className={`mt-1 text-lg font-semibold ${isInvalid ? "text-red-900" : "text-emerald-900"}`}>
                        {typeof percentage === "number" ? `${percentage}%` : percentage}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-900 bg-slate-900 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-300">Grand Total</p>
              <p className="mt-1 text-2xl font-bold text-white">
                {rows.reduce((sum, r) => sum + (Number(r.marksObtained) || 0), 0)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-900 bg-slate-900 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-300">Max Marks</p>
              <p className="mt-1 text-2xl font-bold text-white">
                {rows.reduce((sum, r) => sum + (Number(r.totalMarks) || 0), 0)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-600 bg-emerald-600 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-emerald-100">Average %</p>
              <p className="mt-1 text-2xl font-bold text-white">
                {rows.length > 0
                  ? (
                    rows.reduce((sum, r) => {
                      const obtained = Number(r.marksObtained) || 0;
                      const total = Number(r.totalMarks) || 0;
                      return sum + (total > 0 ? (obtained / total) * 100 : 0);
                    }, 0) / rows.length
                  ).toFixed(1) + "%"
                  : "—"}
              </p>
            </div>
          </div>
        </form>
      )}

      <button
        className="w-full rounded-xl bg-slate-900 py-3 text-sm font-medium text-white disabled:opacity-40"
        onClick={handleSave}
        disabled={Boolean(saveBlocker) || saving}
      >
        {saving ? "Saving…" : "Save Test Marks"}
      </button>
      {saveBlocker && rows.length ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-800">
          To save: {saveBlocker}
        </p>
      ) : null}
      {saveMessage && <p className="text-xs text-slate-700">{saveMessage}</p>}
    </div>
  );
}