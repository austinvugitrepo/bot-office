/**
 * Roster overlay. Desktop: a panel in the top-left. Narrow viewports: a
 * bottom sheet that collapses to a handle (see css/style.css).
 * Tapping a row calls onFocus(id). Recenter and the status URL live here.
 */

import { loadStatusUrl, resetStatusUrl, saveStatusUrl } from "./settings.js";

function hueFromId(id) {
  let h = 2166136261;
  const s = String(id || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 360;
}

function initialsOf(name, id) {
  const parts = String(name || id || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatUpdated(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "updated —";
  const seconds = Math.max(0, Math.round((now - t) / 1000));
  if (seconds < 45) return "updated just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `updated ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `updated ${hours}h ago`;
  const days = Math.round(hours / 24);
  return `updated ${days}d ago`;
}

function formatFetched(ts) {
  if (!ts) return "";
  try {
    const clock = new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return `fetched ${clock}`;
  } catch {
    return "";
  }
}

function sourceLabel(source) {
  if (!source || source.kind === "bundled") return "Bundled";
  if (source.kind === "demo") return "Demo data";
  if (source.kind === "live") return `Live: ${source.host || "remote"}`;
  return "Bundled";
}

const GEAR_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M19.4 13.5a7.7 7.7 0 0 0 .1-1.5 7.7 7.7 0 0 0-.1-1.5l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.6-1.5l-.4-2.5h-4l-.4 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.4-1-2 3.4 2 1.6a7.7 7.7 0 0 0-.1 1.5 7.7 7.7 0 0 0 .1 1.5l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.4-2-1.6ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z"/></svg>`;

/**
 * @param {{
 *   onFocus: (id: string) => void,
 *   onRecenter: () => void,
 *   onWalk: () => void,
 *   onStatusUrlChange: (url: string) => void,
 * }} handlers
 */
export function createHud(handlers) {
  const { onFocus, onRecenter, onWalk, onFloor, onStatusUrlChange } = handlers;
  const root = document.createElement("aside");
  root.id = "hud";
  root.innerHTML = `
    <button type="button" class="sheet-handle" id="hud-handle" aria-expanded="true" aria-controls="hud-panel">
      <span class="handle-bar" aria-hidden="true"></span>
      <span class="visually-hidden">Hide roster</span>
    </button>
    <div class="hud-panel" id="hud-panel">
      <header>
        <h1>Bot Office</h1>
        <div class="header-actions">
          <button type="button" id="hud-recenter">Recenter</button>
          <button type="button" id="hud-walk" aria-pressed="false">Walk</button>
          <button type="button" id="hud-floor1" aria-pressed="true">Floor 1</button>
          <button type="button" id="hud-floor2" aria-pressed="false">Floor 2</button>
          <button type="button" id="hud-gear" aria-expanded="false" aria-controls="hud-settings" aria-label="Settings">${GEAR_SVG}</button>
          <button type="button" id="hud-toggle" aria-expanded="true" aria-controls="hud-body">Hide</button>
        </div>
      </header>
      <div class="hud-scroll">
        <div class="hud-meta" id="hud-meta">
          <span id="hud-source">Bundled</span>
          <span id="hud-fetched"></span>
        </div>
        <p class="offline" id="hud-offline" hidden>offline - showing demo data</p>
        <form class="settings" id="hud-settings" hidden>
          <label for="status-url">Status URL</label>
          <p class="hint">Blank uses the bundled ./status.json file.</p>
          <input id="status-url" name="statusUrl" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://example.com/status.json" />
          <p class="settings-note" id="status-note" hidden></p>
          <div class="settings-actions">
            <button type="submit" id="status-save">Save</button>
            <button type="button" id="status-reset">Reset</button>
          </div>
        </form>
        <div class="hud-body" id="hud-body"></div>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const handle = root.querySelector("#hud-handle");
  const handleText = handle.querySelector(".visually-hidden");
  const toggle = root.querySelector("#hud-toggle");
  const gear = root.querySelector("#hud-gear");
  const settings = root.querySelector("#hud-settings");
  const urlInput = root.querySelector("#status-url");
  const note = root.querySelector("#status-note");
  const sourceEl = root.querySelector("#hud-source");
  const fetchedEl = root.querySelector("#hud-fetched");
  const offlineEl = root.querySelector("#hud-offline");
  const body = root.querySelector("#hud-body");
  let bots = [];
  let collapsed = false;
  let fetchedAt = null;

  function setCollapsed(next) {
    collapsed = next;
    root.classList.toggle("collapsed", collapsed);
    const expanded = collapsed ? "false" : "true";
    toggle.textContent = collapsed ? "Show" : "Hide";
    toggle.setAttribute("aria-expanded", expanded);
    handle.setAttribute("aria-expanded", expanded);
    handleText.textContent = collapsed ? "Show roster" : "Hide roster";
  }

  function toggleCollapsed() {
    setCollapsed(!collapsed);
  }

  toggle.addEventListener("click", toggleCollapsed);
  handle.addEventListener("click", toggleCollapsed);
  root.querySelector("#hud-recenter").addEventListener("click", () => onRecenter());
  const walkBtn = root.querySelector("#hud-walk");
  walkBtn.addEventListener("click", () => onWalk());
  const floor1Btn = root.querySelector("#hud-floor1");
  const floor2Btn = root.querySelector("#hud-floor2");
  floor1Btn.addEventListener("click", () => onFloor?.(1));
  floor2Btn.addEventListener("click", () => onFloor?.(2));

  function setWalk(on) {
    walkBtn.setAttribute("aria-pressed", on ? "true" : "false");
    walkBtn.textContent = on ? "Overhead" : "Walk";
    walkBtn.classList.toggle("active", on);
    document.body.classList.toggle("walk-mode", on);
    if (on) setCollapsed(true);
  }

  function setNote(text) {
    note.hidden = !text;
    note.textContent = text || "";
  }

  function openSettings() {
    const open = settings.hidden;
    settings.hidden = !open;
    gear.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      urlInput.value = loadStatusUrl();
      setNote("");
      urlInput.focus();
    }
  }

  gear.addEventListener("click", openSettings);

  settings.addEventListener("submit", (event) => {
    event.preventDefault();
    const raw = urlInput.value.trim();
    if (raw) {
      try {
        // Accept absolute URLs and paths relative to this page.
        new URL(raw, window.location.href);
      } catch {
        setNote("Enter a full URL, or leave the field blank.");
        return;
      }
    }
    const saved = saveStatusUrl(raw);
    urlInput.value = loadStatusUrl();
    setNote(saved ? "Saved." : "Using bundled ./status.json.");
    onStatusUrlChange(saved);
  });

  root.querySelector("#status-reset").addEventListener("click", () => {
    resetStatusUrl();
    urlInput.value = loadStatusUrl();
    setNote("Reset to the default live status URL.");
    onStatusUrlChange(loadStatusUrl());
  });

  function render() {
    body.replaceChildren();
    if (bots.length === 0) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = "No bots yet.";
      body.appendChild(p);
      return;
    }
    for (const bot of bots) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "bot";
      row.dataset.id = bot.id;
      const state = bot.state || "idle";
      row.setAttribute(
        "aria-label",
        `${bot.name || bot.id}, ${bot.role || "bot"}, ${state}. ${bot.task || ""}`,
      );

      const img = document.createElement("img");
      img.className = "avatar";
      img.alt = "";
      img.width = 38;
      img.height = 38;
      attachAvatar(img, bot);

      const main = document.createElement("span");
      main.className = "bot-main";

      const nameRow = document.createElement("span");
      nameRow.className = "name-row";
      const dot = document.createElement("span");
      dot.className = `dot ${state}`;
      dot.setAttribute("aria-hidden", "true");
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = bot.name || bot.id;
      nameRow.append(dot, name);

      const role = document.createElement("div");
      role.className = "role";
      role.textContent = bot.role || "";

      const task = document.createElement("div");
      task.className = "task";
      task.textContent = bot.task || "";

      const when = document.createElement("div");
      when.className = "when";
      when.textContent = formatUpdated(bot.updatedAt);

      main.append(nameRow, role, task, when);
      row.append(img, main);
      row.addEventListener("click", () => onFocus(bot.id));
      body.appendChild(row);
    }
  }

  // Relative times drift even when the roster doesn't. Refresh only the
  // timestamps so avatar images are not re-requested every tick.
  const clock = window.setInterval(() => {
    const labels = body.querySelectorAll(".when");
    labels.forEach((label, i) => {
      if (bots[i]) label.textContent = formatUpdated(bots[i].updatedAt);
    });
    if (fetchedAt) fetchedEl.textContent = formatFetched(fetchedAt);
  }, 15000);

  return {
    setBots(next) {
      bots = next.slice();
      render();
    },
    setWalk,
    setFloor(floor) {
      floor1Btn.setAttribute("aria-pressed", floor === 1 ? "true" : "false");
      floor2Btn.setAttribute("aria-pressed", floor === 2 ? "true" : "false");
      floor1Btn.classList.toggle("active", floor === 1);
      floor2Btn.classList.toggle("active", floor === 2);
    },
    setCollapsed,
    setSource(meta) {
      const source = meta?.source;
      sourceEl.textContent = sourceLabel(source);
      fetchedAt = meta?.fetchedAt || null;
      fetchedEl.textContent = formatFetched(fetchedAt);
      const demo = source?.kind === "demo";
      offlineEl.hidden = !demo;
      if (demo) {
        sourceEl.title = "Status URL and bundled status.json both failed";
      } else if (source?.kind === "bundled" && source.remoteFailed) {
        sourceEl.title = "Status URL failed; showing bundled ./status.json";
      } else if (source?.kind === "live") {
        sourceEl.title = "Fetching the saved Status URL";
      } else {
        sourceEl.title = "Bundled ./status.json";
      }
    },
    dispose() {
      window.clearInterval(clock);
      root.remove();
    },
  };
}

function attachAvatar(img, bot) {
  const url = bot.avatar || "";
  const showFallback = () => {
    const fallback = document.createElement("span");
    fallback.className = "avatar fallback";
    fallback.style.background = `hsl(${hueFromId(bot.id)} 42% 42%)`;
    fallback.textContent = initialsOf(bot.name, bot.id);
    img.replaceWith(fallback);
    if (!url) return;
    window.setTimeout(() => {
      const retry = document.createElement("img");
      retry.className = "avatar";
      retry.alt = "";
      retry.width = 38;
      retry.height = 38;
      fallback.replaceWith(retry);
      attachAvatar(retry, bot);
    }, 15000);
  };
  if (!url) {
    showFallback();
    return;
  }
  img.addEventListener("error", showFallback, { once: true });
  const bust = `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
  img.src = bust;
}
