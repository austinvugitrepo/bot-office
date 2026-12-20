/**
 * Status loading.
 *
 * Each poll tries, in order:
 *   1. the URL saved in localStorage (botOffice.statusUrl), if one is set
 *   2. the bundled ./status.json next to this page
 *   3. the embedded demo roster in demo-data.js
 *
 * GitHub Gist URLs (gist.githubusercontent.com/<user>/<id>/raw/... or
 * api.github.com/gists/<id>) are read through the GitHub Gist API first, using
 * If-None-Match / ETag conditional requests: a 304 Not Modified reuses the
 * cached bots and does not count against the unauthenticated rate limit. If the
 * API fails (rate limit, network, parse error), the original raw URL is tried.
 *
 * Payloads may be a plain array or {"bots":[...]}. Raw requests are
 * cache-busted, sent with cache: "no-store", and aborted after 4 seconds.
 */

import { ARTIST_BOT, DEMO_BOTS } from "./demo-data.js";

const BUNDLED_URL = new URL("../status.json", import.meta.url);
const TIMEOUT_MS = 4000;
const GITHUB_ACCEPT = "application/vnd.github+json";

function nativeHttp() {
  const c = typeof window !== "undefined" ? window.Capacitor : null;
  if (c && typeof c.isNativePlatform === "function" && c.isNativePlatform() && c.Plugins && c.Plugins.CapacitorHttp) return c.Plugins.CapacitorHttp;
  return null;
}

/**
 * @param {unknown} data
 * @returns {object[]}
 */
export function parseStatus(data) {
  const list = Array.isArray(data)
    ? data
    : (data && typeof data === "object" && Array.isArray(data.bots) ? data.bots : null);
  if (!list) {
    throw new Error("status must be an array or {bots: [...]}");
  }
  return list.filter((bot) => bot && typeof bot === "object" && bot.id != null);
}

/**
 * The live gist still lists the original ten bots. Keep Artist on the roster
 * until that feed includes an artist entry of its own.
 * @param {object[]} bots
 * @returns {object[]}
 */
export function withArtist(bots) {
  if (bots.some((bot) => String(bot.id) === "artist")) return bots;
  return bots.concat([{ ...ARTIST_BOT }]);
}

function hostOf(url) {
  try {
    const host = new URL(url, window.location.href).host;
    return host || url;
  } catch {
    return url;
  }
}

/**
 * GET a URL with optional headers. Uses CapacitorHttp inside the Android app so
 * cross-origin requests skip WebView CORS; otherwise browser fetch.
 * @returns {Promise<{ status: number, text: string, header: (name: string) => string | null }>}
 */
async function httpGet(href, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // Inside the Android app, use Capacitor's native HTTP so cross-origin requests
    // skip WebView CORS and the free Pinggy tunnel's browser warning page.
    const native = nativeHttp();
    const protocol = new URL(href).protocol;
    if (native && /^https?:$/.test(protocol) && new URL(href).origin !== window.location.origin) {
      const r = await native.get({ url: href, headers, responseType: "text", connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
      const h = r.headers || {};
      const text = typeof r.data === "string" ? r.data : (r.data == null ? "" : JSON.stringify(r.data));
      return {
        status: r.status,
        text,
        // CapacitorHttp header names may be any case.
        header: (name) => {
          const want = name.toLowerCase();
          for (const key of Object.keys(h)) {
            if (key.toLowerCase() === want) return h[key] == null ? null : String(h[key]);
          }
          return null;
        },
      };
    }
    const res = await fetch(href, { cache: "no-store", headers, signal: ctrl.signal });
    return { status: res.status, text: await res.text(), header: (name) => res.headers.get(name) };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchStatusAt(url) {
  const busted = new URL(url, window.location.href);
  busted.searchParams.set("t", String(Date.now()));
  const res = await httpGet(busted.href);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`status responded ${res.status}`);
  }
  return parseStatus(JSON.parse(res.text));
}

/**
 * Recognize GitHub Gist URLs.
 * @param {string} url
 * @returns {{ apiUrl: string, filename: string } | null}
 */
export function gistApiTarget(url) {
  let u;
  try {
    u = new URL(String(url || "").trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (u.hostname === "gist.githubusercontent.com") {
    // /<user>/<gistId>/raw[/<rev>]/[<filename>]
    const rawIdx = parts.indexOf("raw");
    if (rawIdx < 2 || !/^[0-9a-f]+$/i.test(parts[1])) return null;
    let rest = parts.slice(rawIdx + 1);
    if (rest.length > 1 && /^[0-9a-f]{40}$/i.test(rest[0])) rest = rest.slice(1);
    const filename = rest.length ? decodeURIComponent(rest[rest.length - 1]) : "status.json";
    return { apiUrl: `https://api.github.com/gists/${parts[1]}`, filename };
  }
  if (u.hostname === "api.github.com" && parts[0] === "gists" && parts.length === 2 && /^[0-9a-f]+$/i.test(parts[1])) {
    return { apiUrl: `https://api.github.com/gists/${parts[1]}`, filename: "status.json" };
  }
  return null;
}

// apiUrl -> { etag: string | null, bots: object[] | null }
const gistCache = new Map();

async function fetchGistApi(target) {
  const cached = gistCache.get(target.apiUrl) || { etag: null, bots: null };
  const headers = { Accept: GITHUB_ACCEPT };
  if (cached.etag && cached.bots) headers["If-None-Match"] = cached.etag;
  // No ?t= here: If-None-Match + cache: "no-store" keeps it fresh without breaking ETag matching.
  const res = await httpGet(target.apiUrl, headers);
  if (res.status === 304 && cached.bots) {
    const etag = res.header("etag");
    if (etag) cached.etag = etag;
    gistCache.set(target.apiUrl, cached);
    return cached.bots;
  }
  if (res.status !== 200) {
    throw new Error(`gist api responded ${res.status}`);
  }
  const data = JSON.parse(res.text);
  const files = data && typeof data === "object" && data.files && typeof data.files === "object" ? data.files : {};
  let file = files[target.filename];
  if (!file) {
    const jsonName = Object.keys(files).find((name) => name.toLowerCase().endsWith(".json"));
    file = jsonName ? files[jsonName] : null;
  }
  if (!file || typeof file.content !== "string") {
    throw new Error("gist has no status file content");
  }
  const bots = parseStatus(JSON.parse(file.content));
  gistCache.set(target.apiUrl, { etag: res.header("etag") || null, bots });
  return bots;
}

/**
 * @param {string} configuredUrl blank uses the bundled file only
 * @returns {Promise<{
 *   bots: object[],
 *   source: { kind: "live" | "bundled" | "demo", host?: string, remoteFailed?: boolean },
 *   fetchedAt: number | null,
 * }>}
 */
export async function loadStatus(configuredUrl) {
  const remote = String(configuredUrl || "").trim();
  if (remote) {
    const gist = gistApiTarget(remote);
    if (gist) {
      try {
        const bots = withArtist(await fetchGistApi(gist));
        return {
          bots,
          source: { kind: "live", host: "api.github.com" },
          fetchedAt: Date.now(),
        };
      } catch {
        /* fall through to the original raw URL */
      }
    }
    try {
      const bots = withArtist(await fetchStatusAt(remote));
      return {
        bots,
        source: { kind: "live", host: hostOf(remote) },
        fetchedAt: Date.now(),
      };
    } catch {
      /* fall through to the bundled file */
    }
  }
  try {
    const bots = withArtist(await fetchStatusAt(BUNDLED_URL.href));
    return {
      bots,
      source: { kind: "bundled", remoteFailed: Boolean(remote) },
      fetchedAt: Date.now(),
    };
  } catch {
    return {
      bots: withArtist(DEMO_BOTS.map((bot) => ({ ...bot }))),
      source: { kind: "demo", remoteFailed: Boolean(remote) },
      fetchedAt: null,
    };
  }
}
function sameBot(a, b) {
  return a.name === b.name
    && a.role === b.role
    && a.avatar === b.avatar
    && a.state === b.state
    && a.task === b.task
    && a.updatedAt === b.updatedAt;
}

/**
 * Compare two snapshots by id. Order in `added` follows `next`.
 * Reordering the file does not count as a move.
 * @param {object[]} previous
 * @param {object[]} next
 * @returns {{ added: object[], removed: object[], updated: object[] }}
 */
export function diffStatus(previous, next) {
  const prevById = new Map(previous.map((bot) => [bot.id, bot]));
  const nextIds = new Set(next.map((bot) => bot.id));
  const added = [];
  const updated = [];
  const removed = [];

  for (const bot of next) {
    const prev = prevById.get(bot.id);
    if (!prev) added.push(bot);
    else if (!sameBot(prev, bot)) updated.push(bot);
  }
  for (const bot of previous) {
    if (!nextIds.has(bot.id)) removed.push(bot);
  }
  return { added, removed, updated };
}

/**
 * Poll every 5s. Overlapping ticks collapse into one follow-up.
 * Fetch failures are handled inside loadStatus (bundled, then demo) and
 * are not logged — a blip should not spam the console.
 *
 * @param {(
 *   bots: object[],
 *   diff: { added: object[], removed: object[], updated: object[] },
 *   meta: { source: { kind: string, host?: string, remoteFailed?: boolean }, fetchedAt: number | null },
 * ) => void} onUpdate
 * @param {() => string} getUrl
 * @param {number} [intervalMs]
 * @returns {{ stop: () => void, refresh: () => Promise<void> }}
 */
export function pollStatus(onUpdate, getUrl, intervalMs = 5000) {
  let previous = [];
  let stopped = false;
  let busy = false;
  let again = false;
  let lastFetchedAt = null;

  async function tick() {
    if (stopped) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      do {
        again = false;
        let configured = "";
        try {
          configured = getUrl() || "";
        } catch {
          configured = "";
        }
        const result = await loadStatus(configured);
        if (stopped) return;
        if (result.fetchedAt) lastFetchedAt = result.fetchedAt;
        const diff = diffStatus(previous, result.bots);
        previous = result.bots;
        onUpdate(result.bots, diff, {
          source: result.source,
          fetchedAt: lastFetchedAt,
        });
      } while (again && !stopped);
    } finally {
      busy = false;
    }
  }

  tick();
  const id = setInterval(tick, intervalMs);
  return {
    stop() {
      stopped = true;
      clearInterval(id);
    },
    refresh() {
      return tick();
    },
  };
}
