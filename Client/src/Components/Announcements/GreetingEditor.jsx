import { useEffect, useState } from "react";
import { PartyPopper } from "lucide-react";
import { fetchGreeting, saveGreeting } from "../../services/siteNotice";
import { getApiErrorMessage } from "../../utils/apiRequest";
import { GreetingView } from "../common/GreetingScreen";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const mdLabel = (md) => `${Number(md.slice(3))} ${MONTHS[Number(md.slice(0, 2)) - 1]}`;
const EMPTY = { title: "", subtitle: "", message: "", from: "", to: "" };

/**
 * Admin: the festive welcome screen. Fixed days (New Year, Republic Day...)
 * are built in; festivals whose date changes are added here with their dates.
 */
export default function GreetingEditor() {
  const [form, setForm] = useState(EMPTY);
  const [saved, setSaved] = useState(null);
  const [builtIn, setBuiltIn] = useState([]);
  const [today, setToday] = useState(null); // today's greeting
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let active = true;
    fetchGreeting()
      .then((data) => {
        if (!active) return;
        setBuiltIn(data.builtIn || []);
        setToday(data.greeting || null);
        setSaved(data.custom || null);
        if (data.custom?.enabled) setForm({ ...EMPTY, ...data.custom });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  const save = async (enabled = true) => {
    setBusy(true);
    setStatus(null);
    try {
      const custom = await saveGreeting({ ...form, enabled });
      setSaved(custom);
      if (!enabled) setForm(EMPTY);
      setStatus({ ok: true, text: enabled ? "Festival greeting saved." : "Festival greeting turned off." });
    } catch (err) {
      setStatus({ ok: false, text: getApiErrorMessage(err, "Could not save the greeting.") });
    } finally {
      setBusy(false);
    }
  };
  const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400";

  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 text-slate-800 shadow-sm">
      {preview ? <GreetingView greeting={preview} onClose={() => setPreview(null)} /> : null}
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <PartyPopper size={18} className="text-amber-500" /> Festival greeting
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        A festive welcome screen everyone sees once a day when they open the portal. Built in:{" "}
        {builtIn.map((b) => `${b.title.replace(/!$/, "")} (${mdLabel(b.md)})`).join(", ")}. Add festivals whose date
        changes (Holi, Diwali, Eid…) below.
      </p>
      {today ? (
        <p className="mt-2 text-sm">
          Showing today: <b>{today.title}</b>{" "}
          <button type="button" onClick={() => setPreview(today)} className="font-semibold text-blue-700 hover:underline">
            See it
          </button>
        </p>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-600">
          Title
          <input value={form.title} onChange={set("title")} maxLength={60} placeholder="Happy Diwali!" className={input} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Small line above (optional)
          <input value={form.subtitle} onChange={set("subtitle")} maxLength={60} placeholder="Festival of lights" className={input} />
        </label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
          Message
          <input value={form.message} onChange={set("message")} maxLength={240} placeholder="May this Diwali light up your path to success." className={input} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Show from
          <input type="date" value={form.from} onChange={set("from")} className={input} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Show until
          <input type="date" value={form.to} onChange={set("to")} className={input} />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => save(true)} disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? "Saving…" : "Save greeting"}
        </button>
        <button
          type="button"
          onClick={() => setPreview({ id: "preview", title: form.title || "Happy Diwali!", subtitle: form.subtitle, message: form.message, year: null })}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Preview
        </button>
        {saved?.enabled ? (
          <button type="button" onClick={() => save(false)} disabled={busy} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">
            Turn off
          </button>
        ) : null}
      </div>
      {status ? <p className={`mt-2 text-sm ${status.ok ? "text-emerald-700" : "text-red-700"}`}>{status.text}</p> : null}
    </section>
  );
}
