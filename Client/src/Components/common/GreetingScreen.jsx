import { useEffect, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { fetchGreeting } from "../../services/siteNotice";

const seenKey = (id) => `sathee-greeting-seen:${id}`;
const wasSeen = (id) => {
  try {
    return localStorage.getItem(seenKey(id)) === "1";
  } catch {
    return false;
  }
};
const markSeen = (id) => {
  try {
    localStorage.setItem(seenKey(id), "1");
  } catch {
    // private mode: it just shows again next time
  }
};

// Sparkles at fixed, spread-out places (same every time, no layout jump).
const makeSparkles = (count) => {
  let seed = 7;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  return Array.from({ length: count }, (_, i) => ({
    left: `${rand() * 100}%`,
    top: `${rand() * 100}%`,
    size: 2 + Math.round(rand() * 3),
    delay: `${(rand() * 4).toFixed(2)}s`,
    duration: `${(2.5 + rand() * 3).toFixed(2)}s`,
    bright: i % 5 === 0,
  }));
};

/**
 * Festive welcome screen (New Year, Republic Day, a festival set by the
 * admin...). Shown once a day per greeting when the portal opens;
 * "Go to Dashboard" closes it. `preview` shows a given greeting (admin).
 */
export function GreetingView({ greeting, onClose }) {
  const sparkles = useMemo(() => makeSparkles(90), []);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={greeting.title}
      className="fixed inset-0 z-[300] flex items-center justify-center overflow-hidden px-4 text-center"
      style={{ background: "radial-gradient(ellipse at center, #16295a 0%, #0b1533 55%, #070d22 100%)" }}
    >
      <style>{`
        @keyframes sathee-twinkle { 0%, 100% { opacity: .15; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.15); } }
        @keyframes sathee-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        .sathee-spark { animation: sathee-twinkle var(--d) ease-in-out var(--delay) infinite; }
        .sathee-rise { animation: sathee-rise .9s ease-out both; }
        @media (prefers-reduced-motion: reduce) { .sathee-spark, .sathee-rise { animation: none; } }
      `}</style>
      {sparkles.map((s, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="sathee-spark pointer-events-none absolute rounded-full"
          style={{
            left: s.left,
            top: s.top,
            width: s.size,
            height: s.size,
            background: s.bright ? "#ffe08a" : "#d9b45a",
            boxShadow: s.bright ? "0 0 8px 2px rgba(255, 214, 102, .55)" : "none",
            "--d": s.duration,
            "--delay": s.delay,
          }}
        />
      ))}

      <div className="sathee-rise relative max-w-2xl">
        <p className="text-sm font-bold uppercase tracking-[0.35em] text-white sm:text-lg">SATHEE Kendra Portal</p>
        {greeting.subtitle ? (
          <p className="mt-3 text-xs uppercase tracking-[0.45em] text-amber-200/90 sm:text-sm">{greeting.subtitle}</p>
        ) : null}
        <div className="mx-auto mt-5 h-px w-48 bg-gradient-to-r from-transparent via-amber-300 to-transparent" />
        <h1
          className="mt-6 text-4xl font-extrabold leading-tight sm:text-6xl"
          style={{ color: "#ffd66b", textShadow: "0 0 18px rgba(255, 200, 80, .55), 0 0 42px rgba(255, 180, 60, .25)" }}
        >
          {greeting.title}
          {greeting.year ? <span className="block">{greeting.year}</span> : null}
        </h1>
        {greeting.message ? <p className="mx-auto mt-6 max-w-xl text-base text-white sm:text-xl">{greeting.message}</p> : null}
        <button
          type="button"
          onClick={onClose}
          autoFocus
          className="mt-9 inline-flex items-center gap-3 rounded-full px-9 py-4 text-sm font-bold uppercase tracking-wider text-slate-900 shadow-lg transition hover:brightness-105 focus:outline-none focus:ring-4 focus:ring-amber-300/50"
          style={{ background: "linear-gradient(90deg, #f7dc8c, #d9a63a)" }}
        >
          Go to Dashboard <ArrowRight size={18} />
        </button>
        <p className="mt-8 text-[11px] uppercase tracking-[0.3em] text-amber-100/60">With best wishes from the SATHEE team</p>
      </div>
    </div>
  );
}

// Asked once per page load of the app (one shared request), not on every page change.
let greetingRequest = null;

export default function GreetingScreen() {
  const [greeting, setGreeting] = useState(null);
  useEffect(() => {
    let live = true;
    greetingRequest = greetingRequest || fetchGreeting().catch(() => ({}));
    greetingRequest.then(({ greeting: g } = {}) => live && g && !wasSeen(g.id) && setGreeting(g));
    return () => {
      live = false;
    };
  }, []);
  if (!greeting) return null;
  return (
    <GreetingView
      greeting={greeting}
      onClose={() => {
        markSeen(greeting.id);
        setGreeting(null);
      }}
    />
  );
}
