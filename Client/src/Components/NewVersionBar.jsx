import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

/** "A new version of the portal is ready — Reload", shown when the live site changed. */
export default function NewVersionBar() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const show = () => setReady(true);
    window.addEventListener("sathee-new-version", show);
    return () => window.removeEventListener("sathee-new-version", show);
  }, []);
  if (!ready) return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-[300] flex justify-center px-4" role="status">
      <div className="flex items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl">
        <span>A new version of the portal is ready.</span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-500 px-3 py-1.5 font-semibold hover:bg-blue-400"
        >
          <RefreshCw size={15} /> Reload
        </button>
        <button type="button" onClick={() => setReady(false)} className="text-white/60 hover:text-white" aria-label="Later">
          Later
        </button>
      </div>
    </div>
  );
}
