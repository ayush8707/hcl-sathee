import { useState } from "react";
import { X } from "lucide-react";
import { getCentreValueFromPortal, displayRole } from "../../utils/portalMapping";
import { useEscapeToClose } from "../../hooks/useEscapeToClose";
import { isValidPhone10, sanitizePhoneInput } from "../../utils/phone";
import { joinVisitTime } from "../../utils/visitTime";
import VishistVisitFields from "./VishistVisitFields";

export default function NewUser({ onClose, onAddUser, submittingUser, portalName }) {
  const defaultCentre = getCentreValueFromPortal(portalName) || "HCL RAJASTHAN";

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    role: "ADMIN",
    designation: "",
    centre: defaultCentre,
    availableDays: [],
    subject: "",
    from: "",
    to: "",
  });
  const isVishist = form.role === "SATHEE VISHIST";

  const [error, setError] = useState("");
  useEscapeToClose(onClose);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.phone || !form.role) {
      setError("All fields are required");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError("Please enter a valid email");
      return;
    }

    if (!isValidPhone10(form.phone)) {
      setError("Phone number must be exactly 10 digits");
      return;
    }

    const visitTime = joinVisitTime(form.from, form.to);
    if (isVishist && visitTime.error) {
      setError(visitTime.error);
      return;
    }

    setError("");

    try {
      const payload = {
        name: form.name,
        email: form.email,
        phone: form.phone,
        role: form.role,
        designation: form.designation,
        centre: form.centre || defaultCentre,
      };
      if (isVishist) {
        payload.availableDays = form.availableDays;
        payload.subject = form.subject.trim();
        if (visitTime.value) payload.visitTime = visitTime.value;
      }
      await onAddUser(payload);
    } catch (submitError) {
      setError(submitError.message || "Unable to add user");
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[calc(100dvh-2rem)]">
        <div className="flex shrink-0 items-center justify-between px-6 py-4 border-b bg-slate-50">
          <h2 className="text-lg font-semibold text-slate-900">Add New User</h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* The fields scroll; Cancel and Add User always stay in view. */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-6 space-y-6">
          <div className="space-y-5 text-black">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Name
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="Full name"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="name@school.edu"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Phone Number
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={form.phone}
                onChange={(e) =>
                  setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })
                }
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="10-digit mobile number"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Role
              </label>
              <select
                value={form.role}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    role: e.target.value,
                    centre: prev.centre || defaultCentre,
                    availableDays: e.target.value === "SATHEE VISHIST" ? prev.availableDays : [],
                  }))
                }
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
              >
                <option value="ADMIN">ADMIN</option>
                <option value="SATHEE MITRA">SATHEE MITRA</option>
                <option value="HCL PARTNER">{displayRole("HCL PARTNER", portalName)}</option>
                <option value="SATHEE VISHIST">SATHEE VISHIST (visiting mentor)</option>
              </select>
            </div>

            {isVishist ? (
              <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/50 px-4 py-3">
                <p className="text-xs text-violet-800">
                  A SATHEE Vishist doesn&apos;t log in and gets no invite email. On their visit day the
                  Kendra&apos;s SATHEE MITRA is asked &ldquo;Did they come?&rdquo;.
                </p>
                <VishistVisitFields value={form} onChange={setForm} />
              </div>
            ) : null}
          </div>

          {error && (
            <p className="text-xs text-red-600 bg-red-50 px-4 py-2 rounded-xl">
              {error}
            </p>
          )}
          </div>

          <div className="flex shrink-0 gap-3 border-t bg-white px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submittingUser}
              className="flex-1 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingUser}
              className="flex-1 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-md shadow-blue-400/30"
            >
              {submittingUser ? "Saving..." : "Add User"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
