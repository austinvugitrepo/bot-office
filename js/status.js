/**
 * status.json access.
 *
 * The file is a flat array of bots:
 *   { id, name, role, avatar, state, task, updatedAt }
 * state is "working" | "idle" | "away".
 *
 * main.js owns the timer; this module fetches (cache-busted) and diffs.
 */

const STATUS_URL = new URL("../status.json", import.meta.url);

/**
 * Load the current bot list. `?t=` plus cache: "no-store" so a static server
 * cannot keep serving the copy from before bin/office-status ran.
 * @returns {Promise<object[]>}
 */
export async function fetchStatus() {
  const url = new URL(STATUS_URL.href);
  url.searchParams.set("t", String(Date.now()));
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`status.json responded ${res.status}`);
  }
  const data = await res.json();
  if (!Array.isArray(data)) {
    throw new Error("status.json must be an array");
  }
  return data;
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
 * Bots keep their desks across polls; only appearance, disappearance, and
 * field changes are reported. Reordering the file does not count as a move.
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
 * Poll status.json every 5s and hand the snapshot plus the diff to `onUpdate`.
 * Overlapping ticks are skipped. Fetch failures keep the last good snapshot
 * and are not logged — a static server blip should not spam the console.
 * @param {(bots: object[], diff: {added: object[], removed: object[], updated: object[]}) => void} onUpdate
 * @param {number} [intervalMs]
 * @returns {() => void} stop
 */
export function pollStatus(onUpdate, intervalMs = 5000) {
  let previous = [];
  let stopped = false;
  let busy = false;

  async function tick() {
    if (stopped || busy) return;
    busy = true;
    try {
      const next = await fetchStatus();
      if (stopped) return;
      const diff = diffStatus(previous, next);
      previous = next;
      onUpdate(next, diff);
    } catch {
      /* keep the previous snapshot */
    } finally {
      busy = false;
    }
  }

  tick();
  const id = setInterval(tick, intervalMs);
  return () => {
    stopped = true;
    clearInterval(id);
  };
}
