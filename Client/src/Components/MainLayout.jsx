import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LogOut, ChevronLeft, ChevronRight, Menu, X, Building2, LayoutGrid } from "lucide-react";
import HCLLogo from "../assets/HCL.svg";
import SatheeLogo from "../assets/sathee-logo.png";
import { isSatheeKendra, isStandalonePortal } from "../utils/portalMapping";
import GreetingScreen from "./common/GreetingScreen";

function NavButtons({
  navItems,
  activeNav,
  onNavChange,
  collapsed = false,
  onNavigate,
}) {
  if (!navItems?.length) {
    return <p className="text-gray-500 px-4">No navigation items</p>;
  }

  return navItems.map((item, i) => (
    <button
      key={item.label}
      type="button"
      onClick={() => {
        onNavChange?.(i);
        onNavigate?.();
      }}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-base transition-all ${
        activeNav === i
          ? "bg-[#3B82F6] text-white font-semibold shadow-sm"
          : "hover:bg-[#fbfcfd] text-[#423333]"
      }`}
    >
      <span className="relative shrink-0">
        <item.icon size={20} />
        {item.badge && collapsed ? (
          <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
        ) : null}
      </span>
      {!collapsed && <span className="flex-1 text-left">{item.label}</span>}
      {item.badge && !collapsed ? (
        <span
          className="ml-auto min-w-[1.5rem] rounded-full bg-red-500 px-1.5 py-0.5 text-center text-xs font-bold text-white"
          title={item.badgeTitle || ""}
          aria-label={item.badgeTitle || `${item.badge} waiting`}
        >
          {item.badge}
        </span>
      ) : null}
    </button>
  ));
}

export function MainLayout({
  portalName,
  navItems,
  activeNav,
  onNavChange,
  onLogout,
  roleLabel = "Admin Portal",
  children,
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  // Partner/Mitra portals live under /partner/* and /mitra/*; everything else in
  // this layout is the Admin portal, which is the only one that switches centres.
  const isAdminArea = !/^\/(partner|mitra)(\/|$)/.test(location.pathname);
  // Standalone Kendras (e.g. SATHEE Barmer) are not part of HCL SATHEE, so they
  // show the SATHEE logo and link back to the platform list, not HCL centres.
  const standalone = isStandalonePortal(portalName);
  // Kendras listed on the SATHEE page (Delhi, Odisha, ...) go back to that
  // list; Barmer has its own card on the platform screen, so it goes there.
  const satheeKendra = isSatheeKendra(portalName);
  const showOtherCentres = isAdminArea && location.pathname !== "/centres" && !standalone;

  useEffect(() => {
    if (!mobileNavOpen) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1024) setMobileNavOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-[#F1F5F9] font-sans text-white">
      <header className="h-16 flex items-center justify-between gap-3 px-4 sm:px-6 border-b border-[#3B82F6]/20 bg-[#5785d0] z-50">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="lg:hidden shrink-0 rounded-xl bg-white/20 p-2 text-slate-900 hover:bg-white/30"
            aria-label="Open navigation menu"
          >
            <Menu size={20} />
          </button>
          <img
            src={standalone ? SatheeLogo : HCLLogo}
            alt={standalone ? "SATHEE Logo" : "HCL Logo"}
            className={`w-8 h-8 sm:w-9 sm:h-9 shrink-0 ${standalone ? "rounded-lg bg-white p-0.5 object-contain" : "object-contain"}`}
          />
          <div className="min-w-0">
            <p className="font-semibold tracking-tight text-black truncate text-sm sm:text-base">
              {portalName ? `${portalName} PORTAL` : "HCL SATHEE"}
            </p>
            <p className="text-xs text-[#101011] truncate">{roleLabel}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {standalone ? (
            <button
              type="button"
              onClick={() => navigate(satheeKendra ? "/kendras" : "/")}
              className="bg-white/20 hover:bg-white/30 text-slate-900 px-3 sm:px-5 py-2 rounded-2xl text-sm font-medium flex items-center gap-2 transition-colors"
            >
              {satheeKendra ? <Building2 size={18} /> : <LayoutGrid size={18} />}
              <span className="hidden sm:inline">{satheeKendra ? "SATHEE Kendras" : "Platforms"}</span>
            </button>
          ) : null}

          {showOtherCentres ? (
            <button
              type="button"
              onClick={() => navigate("/centres")}
              className="bg-white/20 hover:bg-white/30 text-slate-900 px-3 sm:px-5 py-2 rounded-2xl text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <Building2 size={18} />
              <span className="hidden sm:inline">Other Centres</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onLogout}
            className="bg-[#3B82F6] hover:bg-blue-600 px-3 sm:px-6 py-2 rounded-2xl text-sm font-medium flex items-center gap-2 transition-colors"
          >
            <LogOut size={18} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-w-0 relative">
        <aside
          className={`hidden lg:flex flex-col border-r border-[#3B82F6]/20 bg-[#eef0f4] transition-all ${
            sidebarCollapsed ? "w-16" : "w-64"
          }`}
        >
          <div className="p-4 flex justify-end">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="text-[#030303] hover:text-slate-700"
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {sidebarCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
            </button>
          </div>

          <nav className="flex-1 px-3 space-y-1">
            <NavButtons
              navItems={navItems}
              activeNav={activeNav}
              onNavChange={onNavChange}
              collapsed={sidebarCollapsed}
            />
          </nav>
        </aside>

        {mobileNavOpen ? (
          <div className="lg:hidden fixed inset-0 z-[60]">
            <button
              type="button"
              className="absolute inset-0 bg-black/40"
              aria-label="Close navigation menu"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="absolute left-0 top-0 h-full w-[min(18rem,85vw)] bg-[#eef0f4] shadow-2xl flex flex-col">
              <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200">
                <p className="text-sm font-semibold text-slate-900">Menu</p>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="rounded-xl p-2 text-slate-700 hover:bg-white"
                  aria-label="Close navigation menu"
                >
                  <X size={20} />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                <NavButtons
                  navItems={navItems}
                  activeNav={activeNav}
                  onNavChange={onNavChange}
                  onNavigate={() => setMobileNavOpen(false)}
                />
              </nav>
              <div className="p-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    onLogout?.();
                  }}
                  className="w-full rounded-2xl bg-[#3B82F6] px-4 py-3 text-sm font-semibold text-white hover:bg-blue-600 flex items-center justify-center gap-2"
                >
                  <LogOut size={18} /> Logout
                </button>
              </div>
            </aside>
          </div>
        ) : null}

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 bg-[#F1F5F9]">
          <GreetingScreen />
          {children}
        </main>
      </div>
    </div>
  );
}
