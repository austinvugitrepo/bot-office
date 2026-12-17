/** Status URL persisted for the page. */

/** Default live status feed (public GitHub Gist raw status.json). Bundled ./status.json stays the fallback. */
export const DEFAULT_STATUS_URL = "https://gist.githubusercontent.com/austinvugitrepo/b1c5795d834443e72e5a027e02c450bf/raw/status.json";
/** Stored value meaning "use the bundled ./status.json". */
const BUNDLED = "bundled";

export const STATUS_URL_KEY = "botOffice.statusUrl";

export function loadStatusUrl() {
  try {
    const value = localStorage.getItem(STATUS_URL_KEY);
    if (value == null) return DEFAULT_STATUS_URL; // never set: live by default
    if (value === BUNDLED) return "";
    return String(value).trim() || DEFAULT_STATUS_URL;
  } catch {
    return "";
  }
}

/** @param {string} url trimmed URL, or "" to use the bundled file */
export function saveStatusUrl(url) {
  const value = String(url ?? "").trim();
  try {
    if (value) localStorage.setItem(STATUS_URL_KEY, value);
    else localStorage.setItem(STATUS_URL_KEY, BUNDLED); // blank = bundled, explicitly chosen
  } catch {
    /* private mode or a blocked storage partition */
  }
  return value;
}

export function resetStatusUrl() {
  try {
    localStorage.removeItem(STATUS_URL_KEY);
  } catch {
    /* private mode or a blocked storage partition */
  }
}
