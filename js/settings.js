/** Status URL persisted for the page. Blank means bundled ./status.json. */

export const STATUS_URL_KEY = "botOffice.statusUrl";

export function loadStatusUrl() {
  try {
    const value = localStorage.getItem(STATUS_URL_KEY);
    return value == null ? "" : String(value).trim();
  } catch {
    return "";
  }
}

/** @param {string} url trimmed URL, or "" to use the bundled file */
export function saveStatusUrl(url) {
  const value = String(url ?? "").trim();
  try {
    if (value) localStorage.setItem(STATUS_URL_KEY, value);
    else localStorage.removeItem(STATUS_URL_KEY);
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
