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
