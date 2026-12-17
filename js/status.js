/**
 * Status loading.
 *
 * Each poll tries, in order:
 *   1. the URL saved in localStorage (botOffice.statusUrl), if one is set
 *   2. the bundled ./status.json next to this page
 *   3. the embedded demo roster in demo-data.js
 *
 * Payloads may be a plain array or {"bots":[...]}. Requests are cache-busted,
 * sent with cache: "no-store", and aborted after 4 seconds.
 */

import { DEMO_BOTS } from "./demo-data.js";

const BUNDLED_URL = new URL("../status.json", import.meta.url);
const TIMEOUT_MS = 4000;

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

function hostOf(url) {
  try {
    const host = new URL(url, window.location.href).host;
    return host || url;
  } catch {
    return url;
  }
}

async function fetchStatusAt(url) {
  const busted = new URL(url, window.location.href);
  busted.searchParams.set("t", String(Date.now()));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // Inside the Android app, use Capacitor's native HTTP so cross-origin requests
    // skip WebView CORS and the free Pinggy tunnel's browser warning page.
    const native = nativeHttp();
    let res;
    if (native && /^https?:$/.test(busted.protocol) && busted.origin !== window.location.origin) {
      const r = await native.get({ url: busted.href, responseType: "text", connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
      res = { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => (typeof r.data === "string" ? JSON.parse(r.data) : r.data) };
    } else {
      res = await fetch(busted, { cache: "no-store", signal: ctrl.signal });
    }
    if (!res.ok) {
      throw new Error(`status responded ${res.status}`);
    }
    return parseStatus(await res.json());
  } finally {
    clearTimeout(timer);
  }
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
    try {
      const bots = await fetchStatusAt(remote);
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
    const bots = await fetchStatusAt(BUNDLED_URL.href);
    return {
      bots,
      source: { kind: "bundled", remoteFailed: Boolean(remote) },
      fetchedAt: Date.now(),
    };
  } catch {
    return {
      bots: DEMO_BOTS.map((bot) => ({ ...bot })),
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
