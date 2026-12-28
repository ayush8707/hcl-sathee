import { useEffect, useMemo, useState } from "react";
import StudentsTab from "../../Components/Analytics/StudentsTab";
import TeachersTab from "../../Components/Analytics/TeachersTab";
import DailyAttendanceTab from "../../Components/Analytics/DailyAttendanceTab";
import StudentRegisterTab from "../../Components/Analytics/StudentRegisterTab";
import VishistRegisterTab from "../../Components/Analytics/VishistRegisterTab";
import MentorDetailsModal from "../../Components/Analytics/MentorDetailsModal";
import UtilitiesSection from "../../Components/Analytics/UtilitiesSection";
import { MainLayout } from "../../Components/MainLayout";
import { fetchUsers, updateUser } from "../../services/users";
import { fetchMitraAttendance } from "../../services/mitraAttendance";
import { isVishistUser, matchesPortalCentre } from "../../utils/portalMapping";
import { WEEKDAYS } from "../../utils/availableDays";

const toInputDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const lastNDates = (n = 7) => {
  const dates = [];
  const today = new Date();
  for (let i = 0; i < n; i += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);
    dates.push(toInputDate(date));
  }
  return dates;
};

const formatJoinDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const mapUserToMentor = (user, attendanceRate) => ({
  id: user.id,
  name: user.name || "—",
  qualification: "SATHEE MITRA",
  subject: "SATHEE MITRA",
  email: user.email || "—",
  address: "—",
  phone: user.phone || "—",
  attendance: attendanceRate,
  centre: user.centre || "—",
  experience: "—",
  specialization: "SATHEE MITRA",
  joinDate: formatJoinDate(user.created_at),
  availableDays: Array.isArray(user.availableDays) ? user.availableDays : [],
  isVishist: isVishistUser(user),
  role: user.role,
});

const patchMentor = (list, id, patch) =>
  list.map((mentor) => (String(mentor.id) === String(id) ? { ...mentor, ...patch } : mentor));

const replaceMentor = (list, replacement) =>
  list.map((mentor) =>
    String(mentor.id) === String(replacement.id) ? replacement : mentor
  );

const ANALYTICS_TABS = [
  { key: "students", label: "Students" },
  { key: "daily", label: "Daily Attendance" },
  { key: "register", label: "Student Register" },
  { key: "vishist", label: "SATHEE VISHIST" },
  { key: "teachers", label: "Mentors" },
];

export default function AdminAnalytics({
  portalName,
  navItems,
  activeNav,
  onNavChange,
  onLogout,
  readOnly = false,
  roleLabel = "Admin Portal",
  showMentors = true,
  allowAddEquipment = true,
  isCustomCentre = false,
}) {
  const [activeTab, setActiveTab] = useState("students");
  const [selectedMentor, setSelectedMentor] = useState(null);
  const [mentorModalOpen, setMentorModalOpen] = useState(false);
  const [mentors, setMentors] = useState([]);
  const [loadingMentors, setLoadingMentors] = useState(false);
  const [mentorsError, setMentorsError] = useState("");
  const [savingMentorId, setSavingMentorId] = useState(null);

  useEffect(() => {
    if (!showMentors || isCustomCentre) return undefined;

    let isMounted = true;

    const loadMentors = async () => {
      setLoadingMentors(true);
      setMentorsError("");

      try {
        const [users, attendanceByDate] = await Promise.all([
          fetchUsers(),
          Promise.all(
            lastNDates(7).map(async (date) => {
              try {
                const records = await fetchMitraAttendance(date);
                return Array.isArray(records) ? records : [];
              } catch {
                return [];
              }
            })
          ),
        ]);

        if (!isMounted) return;

        const presentDaysByUser = new Map();
        for (const dayRecords of attendanceByDate) {
          for (const record of dayRecords) {
            if (!(record.arrivalTime || record.arrivalPhotoUrl)) continue;
            const key = String(record.userId);
            presentDaysByUser.set(key, (presentDaysByUser.get(key) || 0) + 1);
          }
        }

        setMentors(
          (Array.isArray(users) ? users : [])
            .filter(
              (user) =>
                (String(user.role || "").toUpperCase() === "SATHEE MITRA" || isVishistUser(user)) &&
                matchesPortalCentre(user.centre, portalName)
            )
            .map((user) =>
              mapUserToMentor(
                user,
                Math.round(((presentDaysByUser.get(String(user.id)) || 0) / 7) * 100)
              )
            )
        );
      } catch (error) {
        console.error("Analytics mentors error:", error);
        if (!isMounted) return;
        setMentorsError("Unable to load mentors");
        setMentors([]);
      } finally {
        if (isMounted) setLoadingMentors(false);
      }
    };

    loadMentors();
    return () => {
      isMounted = false;
    };
  }, [portalName, showMentors, isCustomCentre]);

  const regularMentors = useMemo(() => mentors.filter((mentor) => !mentor.isVishist), [mentors]);
  const vishistMentors = useMemo(() => mentors.filter((mentor) => mentor.isVishist), [mentors]);

  const handleToggleAvailableDay = async (mentor, day) => {
    if (readOnly) return;

    const current = Array.isArray(mentor.availableDays) ? mentor.availableDays : [];
    const next = current.includes(day)
      ? current.filter((currentDay) => currentDay !== day)
      : WEEKDAYS.filter((weekday) => current.includes(weekday) || weekday === day);

    setMentors((prev) => patchMentor(prev, mentor.id, { availableDays: next }));
    if (selectedMentor && String(selectedMentor.id) === String(mentor.id)) {
      setSelectedMentor((prev) => ({ ...prev, availableDays: next }));
    }

    setSavingMentorId(mentor.id);
    setMentorsError("");

    try {
      const updated = await updateUser(mentor.id, { availableDays: next });
      setMentors((prev) =>
        patchMentor(prev, mentor.id, {
          availableDays: Array.isArray(updated.availableDays) ? updated.availableDays : next,
        })
      );
    } catch (error) {
      console.error("Toggle available day error:", error);
      setMentors((prev) => patchMentor(prev, mentor.id, { availableDays: current }));
      setMentorsError(error.response?.data?.message || "Unable to update available days");
    } finally {
      setSavingMentorId(null);
    }
  };

  return (
    <MainLayout
      portalName={portalName}
      navItems={navItems}
      activeNav={activeNav}
      onNavChange={onNavChange}
      onLogout={onLogout}
      roleLabel={roleLabel}
    >
      <main className="min-h-screen overflow-y-auto p-4 sm:p-8 bg-slate-50" style={{ fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif" }}>
        <div className="mb-6">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 mb-1">Analytics &amp; Progress</h1>
          <p className="text-slate-500">Monitor student performance and centre activity</p>
        </div>

        <div className="mb-8">
          <div className="inline-flex flex-wrap rounded-lg border border-gray-200 bg-white p-1 shadow-sm">
            {ANALYTICS_TABS.filter(({ key }) => key !== "teachers" || showMentors).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`px-6 py-2 rounded-md text-sm font-medium transition-all duration-200 cursor-pointer ${
                  activeTab === key ? "bg-blue-600 text-white shadow-sm" : "text-gray-600 hover:text-gray-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {activeTab === "students" ? (
          <StudentsTab portalName={portalName} isCustomCentre={isCustomCentre} />
        ) : activeTab === "daily" ? (
          <DailyAttendanceTab portalName={portalName} />
        ) : activeTab === "register" ? (
          <StudentRegisterTab portalName={portalName} />
        ) : activeTab === "vishist" ? (
          <VishistRegisterTab portalName={portalName} />
        ) : (
          <TeachersTab
            mentors={regularMentors}
            vishists={vishistMentors}
            loading={loadingMentors}
            error={mentorsError}
            readOnly={readOnly}
            savingMentorId={savingMentorId}
            onToggleAvailableDay={handleToggleAvailableDay}
            onViewMentor={(mentor) => {
              setSelectedMentor(mentor);
              setMentorModalOpen(true);
            }}
          />
        )}

        <UtilitiesSection portalName={portalName} readOnly={readOnly || !allowAddEquipment} isCustomCentre={isCustomCentre} />

        {showMentors ? (
          <MentorDetailsModal
            mentor={selectedMentor}
            open={mentorModalOpen}
            readOnly={readOnly}
            onClose={() => setMentorModalOpen(false)}
            onUpdated={(updatedMentor) => {
              setSelectedMentor(updatedMentor);
              setMentors((prev) => replaceMentor(prev, updatedMentor));
            }}
          />
        ) : null}
      </main>
    </MainLayout>
  );
}
