/**
 * After an update is published, a phone that still has the old page open
 * asks for page files that no longer exist. Loading them fails ("Failed to
 * fetch dynamically imported module"), which used to leave a blank page.
 * The cure is simply to reload, which brings the new version. Reload at most
 * once a minute so a real outage can't cause a reload loop.
 */
const KEY = "sathee_reloaded_for_update_at";

export const isNewVersionError = (error) =>
  /dynamically imported module|Importing a module script failed|error loading dynamically imported|Loading (CSS )?chunk|preload|Unable to preload|is not a valid JavaScript MIME type|Unexpected token '<'/i.test(
    String(error?.message || error || "")
  );

/** Reloads the page to get the new version. Returns false if it reloaded very recently. */
export const reloadForNewVersion = () => {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 60000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // storage blocked: still reload once
  }
  window.location.reload();
  return true;
};

/** Vite tells us when a page file fails to load: reload to the new version. */
export const initNewVersionReload = () => {
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadForNewVersion()) event.preventDefault();
  });
};

/**
 * Notices a new version published while the portal is open (an admin tab can
 * stay open for days): every few minutes, and when the tab is shown again,
 * compare the page file the live site serves with the one running here. On a
 * change, fire "sathee-new-version" so the app can offer Reload (no automatic
 * reload: someone may be typing).
 */
const VERSION_CHECK_MS = 5 * 60 * 1000;
const mainScriptOf = (html) => (String(html).match(/\/assets\/index-[\w-]+\.js/) || [])[0] || "";

export const initVersionWatch = () => {
  if (typeof document === "undefined") return;
  const running = [...document.scripts].map((s) => s.getAttribute("src") || "").find((src) => /\/assets\/index-/.test(src));
  if (!running) return; // development server: nothing to compare
  const runningFile = mainScriptOf(running);
  let told = false;
  const check = async () => {
    if (told || document.visibilityState === "hidden") return;
    try {
      const response = await fetch(`/?v=${Date.now()}`, { cache: "no-store" });
      const live = mainScriptOf(await response.text());
      if (live && live !== runningFile) {
        told = true;
        window.dispatchEvent(new Event("sathee-new-version"));
      }
    } catch {
      // offline: try again later
    }
  };
  setInterval(check, VERSION_CHECK_MS);
  document.addEventListener("visibilitychange", check);
};
