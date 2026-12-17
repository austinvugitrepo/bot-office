/**
 * 2D roster. Desktop: a panel in the top-left. Narrow viewports: the same
 * panel is a bottom sheet (see css/style.css). Tapping a row calls onFocus(id).
 */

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

/**
 * @param {(id: string) => void} onFocus
 */
export function createHud(onFocus) {
  const root = document.createElement("aside");
  root.id = "hud";
  root.innerHTML = `
    <div class="sheet-handle" aria-hidden="true"></div>
    <header>
      <h1>Bot Office</h1>
      <button type="button" id="hud-toggle" aria-expanded="true" aria-controls="hud-body">Hide</button>
    </header>
    <div class="hud-body" id="hud-body"></div>
  `;
  document.body.appendChild(root);

  const toggle = root.querySelector("#hud-toggle");
  const body = root.querySelector("#hud-body");
  let bots = [];
  let collapsed = false;

  toggle.addEventListener("click", () => {
    collapsed = !collapsed;
    root.classList.toggle("collapsed", collapsed);
    toggle.textContent = collapsed ? "Show" : "Hide";
    toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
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

  // Relative times drift even when status.json doesn't. Refresh only the
  // timestamps so avatar images are not re-requested every tick.
  const clock = window.setInterval(() => {
    const labels = body.querySelectorAll(".when");
    labels.forEach((label, i) => {
      if (bots[i]) label.textContent = formatUpdated(bots[i].updatedAt);
    });
  }, 15000);

  return {
    setBots(next) {
      bots = next.slice();
      render();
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
    // The file may show up later (same 15s cadence as the 3D face).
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
