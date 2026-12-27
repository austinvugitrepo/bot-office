#!/usr/bin/env node
// Bot Office live status watcher.
// Polls real bot activity on the box every 5s, rewrites status.json atomically when
// any bot's state/task changes, and pushes it to the public GitHub Gist (debounced).
// GITHUB_TOKEN is read from process.env only and is never logged or written anywhere.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

const ROOT = "/workspace/bot-office";
const STATUS = path.join(ROOT, "status.json");
const AGENTS = "/home/box/agent-data/agents";
const STORE_AGENTS = "/cursor/stores/user/grok-bot/agents";
const STORES = "/cursor/stores";
const WINDOW_ASSIGNMENTS = "/home/box/.sand-window-assignments.json";
const WINDOW_USED = "/tmp/sand-window-used.d";
const MONITOR_BUSY = "/tmp/sand-monitor-busy-";
const SEARCH_INDEX = "/home/box/agent-data/search-index.db";
const SEARCH_INDEX_DISABLED = "/home/box/agent-data/search-index.db.disabled.json";
const HEARTBEATS = "/tmp/bot-office-heartbeats.json";
const PROMPTS = path.join(ROOT, ".prompts");
const GIST_ID_FILE = path.join(ROOT, ".gist-id");
const SNAPSHOT = "/tmp/bot-office-watcher-state.json";
const PIDFILE = "/tmp/bot-office-watcher.pid";
const LOG = "/tmp/bot-office-watcher.log";

const POLL_MS = 5000;
const PUSH_MIN_GAP_MS = 18000;
const WORKING_MS = 5 * 60 * 1000;
const BUILD_HOLD_MS = 90 * 1000;
const MANUAL_HOLD_MS = 5 * 60 * 1000;
const WORKING_REFRESH_MS = 90 * 1000;
const VALID_STATES = new Set(["working", "idle", "away"]);
const BULK_SYNC_WINDOW_MS = 15 * 1000;
const BULK_SYNC_MIN_BOTS = 3;
const CLOCK_SKEW_MS = 60 * 1000;
// Only user/bot content counts. The host periodically opens every agent's store.db,
// which updates store.db-shm even when no bot is doing anything.
const CONTENT_DIRS = ["attachments", "assets", "voice-calls"];

const BOTS = [
  { id: "grok", uuid: "ba491817-c539-48b0-bca1-4693b86b736b" },
  { id: "coder", uuid: "c1afaee5-5235-4fe2-af67-9319270057e6" },
  { id: "job-hunter", uuid: "2d45023b-9a1f-4f64-bf31-3010aa383051" },
  { id: "deals-finder", uuid: "38280d15-7619-4566-bd05-8303c47c63a2" },
  { id: "google-guy", uuid: "420ad1bf-41b1-4b54-bcc3-ae4367a6058b" },
  { id: "tutor", uuid: "55aac6db-fe11-4469-836c-4b36fa43c140" },
  { id: "writer", uuid: "be8312b5-b154-4e09-b1cc-330bc8859448" },
  { id: "doomscroller", uuid: "ce1aaa37-e268-4b7b-bae8-8b43753e6ded" },
  { id: "system-admin", uuid: "d8090094-936f-4e6a-81f4-e0409c6f5caa" },
  { id: "assistant-coder", uuid: "474b88d3-774b-4bc1-bda9-bae8803d86ac" },
  { id: "artist", uuid: "ab8b2095-5e29-400c-a1f1-6e4c7418fdac" },
];

const ROLE_TEXT = {
  "grok": { working: "Coordinating tasks for Austin", idle: "Standing by for Austin", away: "Away from the office" },
  "coder": { working: "Working on Bot Office", idle: "Reviewing Bot Office code", away: "Away from the office" },
  "job-hunter": { working: "Scanning job openings", idle: "Ready to scan openings", away: "Away from the office" },
  "deals-finder": { working: "Hunting for deals and price drops", idle: "Watching for price drops", away: "Away from the office" },
  "google-guy": { working: "Working in Google Drive and Gmail", idle: "Standing by for Drive and Gmail", away: "Away from the office" },
  "tutor": { working: "Helping Austin study", idle: "Ready for C++ and bio review", away: "Away from the office" },
  "writer": { working: "Drafting and editing", idle: "Ready to draft and edit", away: "Away from the office" },
  "doomscroller": { working: "Scanning OpenBSD and gaming news", idle: "Catching up on news feeds", away: "Away from the office" },
  "system-admin": { working: "Monitoring tailnet and box", idle: "Monitoring systems", away: "Away from the office" },
  "assistant-coder": { working: "Streaming live bot statuses to GitHub", idle: "Standing by for Coder's next task", away: "Away from the office" },
  "artist": { working: "Creating artwork and visual designs", idle: "Ready for creative & art requests", away: "Away from the office" },
};

// Display fields used when a known bot is missing from status.json (e.g. before the web
// sync adds it). Missing bots are appended so the Gist payload always has all 11 bots.
const BOT_META = {
  "grok": { name: "Grok", role: "Personal Assistant", avatar: "assets/avatars/grok.png" },
  "coder": { name: "Coder", role: "Head Coder", avatar: "assets/avatars/coder.png" },
  "job-hunter": { name: "Job Hunter", role: "Job Search", avatar: "assets/avatars/job-hunter.png" },
  "deals-finder": { name: "Deals Finder", role: "Deals & Shopping", avatar: "assets/avatars/deals-finder.png" },
  "google-guy": { name: "Google Guy", role: "Google Workspace", avatar: "assets/avatars/google-guy.png" },
  "tutor": { name: "Tutor", role: "Study Helper", avatar: "assets/avatars/tutor.png" },
  "writer": { name: "Writer", role: "Writing Assistant", avatar: "assets/avatars/writer.png" },
  "doomscroller": { name: "Doomscroller", role: "News & Search", avatar: "assets/avatars/doomscroller.png" },
  "system-admin": { name: "System admin", role: "Sysadmin", avatar: "assets/avatars/system-admin.png" },
  "assistant-coder": { name: "Assistant Coder", role: "Assistant Coder", avatar: "assets/avatars/assistant-coder.png" },
  "artist": { name: "Artist", role: "Visual Art & Design", avatar: "assets/avatars/artist.png" },
};

function log(msg) {
  const line = new Date().toISOString() + " " + msg + "\n";
  try { fs.appendFileSync(LOG, line); } catch { /* ignore */ }
}

function sh(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "ignore"], ...opts });
  } catch { return ""; }
}

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
}

function writeAtomic(p, text) {
  const tmp = path.join(path.dirname(p), "." + path.basename(p) + ".watcher." + process.pid + ".tmp");
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, p);
}

// ---------- activity ----------
function newestFileMtime(dir) {
  let newest = 0;
  const walk = (d, depth) => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 8) walk(p, depth + 1); continue; }
      if (depth === 0 && (e.name === "profile.json" || e.name === "settings.json")) continue;
      try { const m = fs.statSync(p).mtimeMs; if (m > newest) newest = m; } catch { /* ignore */ }
    }
  };
  walk(dir, 0);
  return newest;
}

function newestPathMtime(paths) {
  let newest = 0;
  for (const p of paths) {
    try {
      const st = fs.statSync(p);
      if (st.isDirectory()) {
        const m = newestFileMtime(p);
        if (m > newest) newest = m;
      } else if (st.mtimeMs > newest) {
        newest = st.mtimeMs;
      }
    } catch { /* ignore */ }
  }
  return newest;
}

let searchDb = null;
let searchDbIno = null;
function closeSearchDb() {
  if (searchDb) { try { searchDb.close(); } catch { /* ignore */ } }
  searchDb = null;
  searchDbIno = null;
}

function validTime(t, now) {
  return Number.isFinite(t) && t > 0 && t <= now + CLOCK_SKEW_MS;
}

function lastMessageTimes(now) {
  const out = {};
  // search-index.db.disabled.json is a per-agent list, not a global off switch.
  // Disabled agents are purged from the index by the host. Honor the list when it
  // is readable (the host normally keeps it private), and read only timestamps.
  const disabled = new Set();
  try {
    const raw = JSON.parse(fs.readFileSync(SEARCH_INDEX_DISABLED, "utf8"));
    if (Array.isArray(raw)) {
      for (const item of raw) if (Array.isArray(item) && typeof item[0] === "string") disabled.add(item[0]);
    }
  } catch { /* missing or private marker */ }
  try {
    const st = fs.statSync(SEARCH_INDEX);
    if (searchDb && searchDbIno !== st.ino) closeSearchDb();
    if (!searchDb) {
      searchDb = new DatabaseSync(SEARCH_INDEX, { readOnly: true });
      searchDbIno = st.ino;
    }
    const since = now - WORKING_MS;
    const until = now + CLOCK_SKEW_MS;
    const add = (rows) => {
      for (const r of rows) {
        const t = Number(r.t) || 0;
        if (!disabled.has(r.agent_id) && validTime(t, now)) out[r.agent_id] = Math.max(out[r.agent_id] || 0, t);
      }
    };
    add(searchDb.prepare("select agent_id, max(timestamp_ms) t from messages where timestamp_ms > ? and timestamp_ms <= ? group by agent_id").all(since, until));
    try {
      add(searchDb.prepare("select agent_id, max(timestamp_ms) t from media where timestamp_ms > ? and timestamp_ms <= ? group by agent_id").all(since, until));
    } catch { /* older index without media table */ }
  } catch {
    closeSearchDb();
  }
  return out;
}

function fileTime(p, now) {
  try {
    const st = fs.lstatSync(p);
    return st.isFile() && validTime(st.mtimeMs, now) ? st.mtimeMs : 0;
  } catch { return 0; }
}

function contentFileTimes(dir, now, out = []) {
  const walk = (d, depth) => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 8) walk(p, depth + 1); continue; }
      if (!e.isFile()) continue;
      if (/(?:\.db(?:-(?:wal|shm|journal))?|\.sqlite3?(?:-(?:wal|shm|journal))?|\.tmp|\.lock|\.part)$/i.test(e.name)) continue;
      if (["profile.json", "settings.json", "group.json"].includes(e.name)) continue;
      const t = fileTime(p, now);
      if (t && now - t < WORKING_MS) out.push(t);
    }
  };
  try { if (!fs.lstatSync(dir).isDirectory()) return out; } catch { return out; }
  walk(dir, 0);
  return out;
}

function agentStoreRoots() {
  const roots = [AGENTS, STORE_AGENTS];
  try {
    for (const name of fs.readdirSync(STORES)) {
      if (name.startsWith("store-")) roots.push(path.join(STORES, name, "grok-bot", "agents"));
    }
  } catch { /* stores not mounted */ }
  return roots;
}

// A host sync/restore can rewrite content for many bots at once. Suppress those
// file events, while leaving independent chat, command, and heartbeat signals intact.
function filterBulkSync(events, category, now) {
  const sorted = events.slice().sort((a, b) => a.t - b.t);
  const suppressed = new Set();
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    const bots = new Set();
    while (j < sorted.length && sorted[j].t - sorted[i].t <= BULK_SYNC_WINDOW_MS) {
      bots.add(sorted[j].bot);
      j++;
    }
    if (bots.size >= BULK_SYNC_MIN_BOTS) {
      for (let k = i; k < j; k++) suppressed.add(sorted[k].bot + ":" + sorted[k].t);
    }
  }
  snapshot.suppressed ||= {};
  const saved = snapshot.suppressed[category] ||= {};
  for (const [key, t] of Object.entries(saved)) {
    if (now - t >= WORKING_MS) delete saved[key];
  }
  let newly = 0;
  for (const e of sorted) {
    const key = e.bot + ":" + e.t;
    if (suppressed.has(key) && !saved[key]) { saved[key] = e.t; newly++; }
  }
  if (newly) {
    const bots = [...new Set(sorted.filter((e) => suppressed.has(e.bot + ":" + e.t)).map((e) => e.bot))];
    log("ignored bulk " + category + " sync across " + bots.length + " bots: " + bots.join(", "));
  }
  const out = {};
  for (const e of sorted) {
    if (!saved[e.bot + ":" + e.t]) out[e.bot] = Math.max(out[e.bot] || 0, e.t);
  }
  return out;
}

function windowMap() {
  // Read only the assignments mapping; never publish or log the rest of this file.
  const raw = readJson(WINDOW_ASSIGNMENTS);
  const assignments = raw && raw.assignments && typeof raw.assignments === "object" ? raw.assignments : {};
  const byWindow = new Map();
  const byBot = new Map();
  for (const bot of BOTS) {
    const n = Number(assignments[bot.uuid]);
    if (!Number.isInteger(n) || n < 2) continue;
    byWindow.set(String(n), bot.id);
    byBot.set(bot.id, String(n));
  }
  return { byWindow, byBot };
}

// Commands launched by the execution daemon carry CURSOR_CONVERSATION_ID and the
// owning bot's DISPLAY, including commands from its subagents. Detached daemons
// inherit those variables too, so only count processes still under an exec daemon.
function detectAgentProcesses(windows) {
  const out = {};
  const procs = new Map();
  let pids = [];
  try { pids = fs.readdirSync("/proc").filter((x) => /^\d+$/.test(x)); } catch { return out; }
  const daemons = new Set();
  for (const pid of pids) {
    try {
      const st = fs.readFileSync("/proc/" + pid + "/stat", "utf8");
      const fields = st.slice(st.lastIndexOf(")") + 2).split(" ");
      procs.set(pid, { state: fields[0], ppid: fields[1] });
      if (fields[0] === "Z") continue;
      const exe = fs.readlinkSync("/proc/" + pid + "/exe");
      if (exe === "/exec-daemon/node") {
        const args = fs.readFileSync("/proc/" + pid + "/cmdline", "utf8").split("\0");
        if (args[1] === "/exec-daemon/index.js" && args[2] === "serve") daemons.add(pid);
      }
    } catch { /* process exited or belongs to another user */ }
  }
  const byUuid = new Map(BOTS.map((b) => [b.uuid, b.id]));
  for (const [pid, info] of procs) {
    if (info.state === "Z" || info.state === "X" || Number(pid) === process.pid || daemons.has(pid)) continue;
    let parent = info.ppid;
    let attached = false;
    for (let i = 0; i < 64 && parent && parent !== "0"; i++) {
      if (daemons.has(parent)) { attached = true; break; }
      const up = procs.get(parent);
      if (!up) break;
      parent = up.ppid;
    }
    if (!attached) continue;
    try {
      let conversation = "";
      let display = "";
      for (const item of fs.readFileSync("/proc/" + pid + "/environ", "utf8").split("\0")) {
        if (item.startsWith("CURSOR_CONVERSATION_ID=")) conversation = item.slice("CURSOR_CONVERSATION_ID=".length);
        else if (item.startsWith("DISPLAY=")) display = item.slice("DISPLAY=".length);
      }
      if (!conversation) continue;
      const bot = byUuid.get(conversation) || windows.byWindow.get(display.replace(/^:/, "").split(".")[0]);
      if (bot) out[bot] = true;
    } catch { /* process exited or unreadable */ }
  }
  return out;
}

function collectActivity(now) {
  const roots = agentStoreRoots();
  const files = [];
  const tools = [];
  const windows = windowMap();
  const messages = lastMessageTimes(now);
  const processes = detectAgentProcesses(windows);
  const inflight = {};
  for (const bot of BOTS) {
    for (const root of roots) {
      for (const dir of CONTENT_DIRS) {
        for (const t of contentFileTimes(path.join(root, bot.uuid, dir), now)) files.push({ bot: bot.id, t });
      }
    }
    const n = windows.byBot.get(bot.id);
    if (!n) continue;
    for (const p of [path.join(WINDOW_USED, n), MONITOR_BUSY + n]) {
      const t = fileTime(p, now);
      if (t && now - t < WORKING_MS) tools.push({ bot: bot.id, t });
    }
    try {
      if (fs.lstatSync(path.join(WINDOW_USED, n + ".inflight")).isFile()) inflight[bot.id] = true;
    } catch { /* no request in flight */ }
  }
  const fileActivity = filterBulkSync(files, "file", now);
  const processMemory = snapshot.processActivity ||= {};
  const out = {};
  const toolActivity = {};
  for (const e of tools) toolActivity[e.bot] = Math.max(toolActivity[e.bot] || 0, e.t);
  for (const bot of BOTS) {
    if (processes[bot.id]) processMemory[bot.id] = now;
    if (processMemory[bot.id] && now - processMemory[bot.id] >= WORKING_MS) delete processMemory[bot.id];
    const sources = [];
    const recent = (t) => validTime(t, now) && now - t < WORKING_MS;
    if (recent(messages[bot.uuid])) sources.push("chat");
    if (recent(fileActivity[bot.id])) sources.push("files");
    if (recent(toolActivity[bot.id]) || inflight[bot.id]) sources.push("tools");
    if (recent(processMemory[bot.id])) sources.push("process");
    out[bot.id] = { active: sources.length > 0, sources };
  }
  return out;
}

// ---------- heartbeats (/tmp/bot-office-heartbeats.json) ----------
// Schema: { [botId]: { state, task, untilMs } }. Written atomically by scripts/set-status.mjs.
// Missing, unreadable, or half-written files are treated as "no heartbeats".
function readHeartbeats(now) {
  const out = {};
  const raw = readJson(HEARTBEATS);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, e] of Object.entries(raw)) {
    if (!e || typeof e !== "object") continue;
    const until = Number(e.untilMs);
    if (!Number.isFinite(until) || until <= now) continue;
    if (!VALID_STATES.has(e.state)) continue;
    const task = typeof e.task === "string" && e.task.trim() ? e.task.trim() : null;
    out[id] = { state: e.state, task };
  }
  return out;
}

// ---------- live process / build detection ----------
function detectProcesses() {
  const ps = sh("ps", ["-eo", "pid=,args="]);
  const lines = ps.split("\n").filter((l) => l.trim() && !l.includes("watch-status"));
  const grokLines = lines.filter((l) => /(^|\s|\/)grok\s+-p\b/.test(l) || /\.local\/bin\/grok\b.*\s-p\b/.test(l));
  const gradle = lines.some((l) => /gradlew|GradleWrapperMain|build-apk\.sh|build-web\.sh|esbuild|cap(acitor)?\s+sync|@capacitor\/cli/.test(l) && !/grep/.test(l));
  const shots = lines.some((l) => /playwright|screenshot/i.test(l) && !/grep/.test(l));
  return { grokRunning: grokLines.length > 0, grokArgs: grokLines.join("\n"), gradle, shots };
}

function latestPrompt() {
  let best = null;
  let ents = [];
  try { ents = fs.readdirSync(PROMPTS); } catch { return null; }
  for (const f of ents) {
    if (!f.endsWith(".md")) continue;
    const p = path.join(PROMPTS, f);
    try { const m = fs.statSync(p).mtimeMs; if (!best || m > best.mtime) best = { file: f, mtime: m, path: p }; } catch { /* ignore */ }
  }
  if (!best) return null;
  try { best.text = fs.readFileSync(best.path, "utf8"); } catch { best.text = ""; }
  const log = best.path.replace(/\.md$/, ".log");
  try { best.logMtime = fs.statSync(log).mtimeMs; } catch { best.logMtime = 0; }
  return best;
}

function describeGrokPass(proc, prompt) {
  const hay = ((proc.grokArgs || "") + "\n" + (prompt ? prompt.file + "\n" + (prompt.text || "") : "")).toLowerCase();
  if (/camera|framing|animat|couch|stroll|hangout|lounge/.test(hay) && /office|bot/.test(hay)) return "Upgrading office camera and bot animations";
  if (/detailed|richer|rich,|decorat|office\.js|cutaway office/.test(hay) && /office/.test(hay)) return "Building richer 3D office environment";
  if (/avatar|pfp|eyes/.test(hay)) return "Polishing bot avatars and 3D models";
  if (/character|model|bots/.test(hay) && /3d|model/.test(hay)) return "Modeling Bot Office characters";
  if (/android|apk|capacitor/.test(hay)) return "Working on the Bot Office Android build";
  if (prompt) {
    const name = prompt.file.replace(/^\d+[a-z]?-/, "").replace(/\.md$/, "").replace(/-/g, " ");
    return "Grok Build pass: " + name;
  }
  return "Running a Grok Build pass on Bot Office";
}

function latestCommit() {
  return sh("git", ["-C", ROOT, "log", "-1", "--pretty=%s"]).trim();
}

// ---------- main loop ----------
let snapshot = readJson(SNAPSHOT) || { bots: {}, pushed: null, lastPushAt: 0, dirtySince: 0 };
snapshot.bots ||= {};
let lastPushAt = 0; // force one push on startup so the Gist matches
let pushPending = true;
let pushing = false;
let trailingTimer = null;
let stopping = false;
// Exact status.json text last known to be on the Gist (successful push by this watcher).
// Any difference on disk (e.g. an external "office-status --no-push" override) schedules a push.
let lastPushedContent = null;

function gistId() {
  const env = (process.env.BOT_OFFICE_GIST_ID || "").trim();
  if (env) return env;
  try { return fs.readFileSync(GIST_ID_FILE, "utf8").trim(); } catch { return ""; }
}

async function pushGist(reason) {
  const id = gistId();
  const token = process.env.GITHUB_TOKEN;
  if (!id || !token) { log("push skipped (" + (!id ? "no gist id" : "no GITHUB_TOKEN in env") + ")"); pushPending = false; return; }
  if (pushing) { pushPending = true; return; }
  pushing = true;
  pushPending = false;
  lastPushAt = Date.now();
  try {
    const content = fs.readFileSync(STATUS, "utf8");
    const res = await fetch("https://api.github.com/gists/" + id, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "bot-office-watcher",
      },
      body: JSON.stringify({ files: { "status.json": { content } } }),
    });
    if (res.ok) {
      lastPushedContent = content;
      let ver = "";
      try { const j = await res.json(); const raw = j?.history?.[0]?.version || ""; ver = raw ? " rev " + raw.slice(0, 8) : ""; } catch { /* ignore */ }
      log("PATCH gist " + id + " -> " + res.status + ver + " (" + reason + ")");
    } else {
      log("PATCH gist " + id + " FAILED -> HTTP " + res.status + " (" + reason + ")");
      pushPending = true;
    }
  } catch (e) {
    log("PATCH gist error: " + String(e && e.message || e).replace(/Bearer\s+\S+/g, "Bearer [redacted]"));
    pushPending = true;
  } finally {
    pushing = false;
    if (pushPending) schedulePush("retry/trailing");
  }
}

function schedulePush(reason) {
  pushPending = true;
  const wait = Math.max(0, PUSH_MIN_GAP_MS - (Date.now() - lastPushAt));
  if (trailingTimer) return;
  trailingTimer = setTimeout(() => {
    trailingTimer = null;
    if (pushPending) pushGist(reason);
  }, wait + 50);
}

function botsOf(doc) {
  if (Array.isArray(doc)) return doc;
  if (doc && Array.isArray(doc.bots)) return doc.bots;
  return null;
}

function tick() {
  if (stopping) return;
  try { runTick(); } catch (e) { log("tick error: " + (e && e.stack || e)); }
}

function runTick() {
  const now = Date.now();
  const doc = readJson(STATUS);
  const list = botsOf(doc);
  if (!list) { log("status.json unreadable or unexpected shape; skipping tick"); return; }

  const activity = collectActivity(now);
  const heartbeats = readHeartbeats(now);
  const proc = detectProcesses();
  const prompt = latestPrompt();
  const commit = latestCommit();

  // Active workspace signals so coder / assistant-coder stay working promptly during edits, subagents, and builds.
  const coderWorkM = Math.max(
    newestPathMtime([
      path.join(ROOT, "js"), path.join(ROOT, "css"), path.join(ROOT, "index.html"), path.join(ROOT, "style.css"),
      path.join(ROOT, "android", "app", "build.gradle"), path.join(ROOT, "package.json"),
      path.join(ROOT, ".git", "logs", "HEAD"),
    ]),
    prompt ? Math.max(prompt.mtime || 0, prompt.logMtime || 0) : 0
  );
  const coderRepoActive = coderWorkM > 0 && (now - coderWorkM) < WORKING_MS;
  const grokLive = proc.grokRunning || (prompt && prompt.logMtime > 0 && (now - prompt.logMtime) < BUILD_HOLD_MS);
  const apkM = newestPathMtime([path.join(ROOT, "release", "bot-office.apk")]);
  const shotsM = newestPathMtime([path.join(ROOT, "screenshots-out")]);
  const assistantBuildRecent = (apkM > 0 && (now - apkM) < BUILD_HOLD_MS) || (shotsM > 0 && (now - shotsM) < BUILD_HOLD_MS);

  const byId = new Map(list.map((b) => [b && b.id, b]));
  const changes = [];
  const refreshed = [];
  const added = [];

  // Make sure every known bot (all 11, including artist) is present in status.json.
  for (const bot of BOTS) {
    if (byId.has(bot.id)) continue;
    const meta = BOT_META[bot.id];
    if (!meta) continue;
    const entry = {
      id: bot.id,
      name: meta.name,
      role: meta.role,
      avatar: meta.avatar,
      state: "idle",
      task: ROLE_TEXT[bot.id].idle,
      updatedAt: new Date(now).toISOString().replace(/\.\d{3}Z$/, "Z"),
    };
    list.push(entry);
    byId.set(bot.id, entry);
    added.push(bot.id);
  }
  if (added.length) changes.push("added missing bot entries: " + added.join(", "));

  for (const bot of BOTS) {
    const entry = byId.get(bot.id);
    if (!entry) continue;

    // Default inactive bots to idle (no away cliff) so unused bots stay lively in the office.
    let state = activity[bot.id].active ? "working" : "idle";

    let forced = null;
    if (bot.id === "coder") {
      if (grokLive) { state = "working"; forced = describeGrokPass(proc, prompt); }
      else if (coderRepoActive) { state = "working"; }
    }
    if (bot.id === "assistant-coder") {
      if (proc.gradle) { state = "working"; forced = "Rebuilding Bot Office APK"; }
      else if (proc.shots) { state = "working"; forced = "Capturing 10-bot screenshots"; }
      else if (assistantBuildRecent) { state = "working"; }
    }

    let task;
    if (forced) task = forced;
    else if (state === "working" && bot.id === "coder") task = commit ? "Working on Bot Office (" + commit + ")" : ROLE_TEXT.coder.working;
    else task = ROLE_TEXT[bot.id][state];

    // Manual override detection: status.json differs from what the watcher last wrote.
    const snap = snapshot.bots[bot.id];
    let manual = snap && snap.manual;
    const updatedMs = Date.parse(entry.updatedAt || "") || 0;
    if (snap && (entry.task !== snap.task || entry.state !== snap.state)) {
      // changed externally since our last write
      if (now - updatedMs < MANUAL_HOLD_MS) manual = { task: entry.task, state: entry.state, at: now, updatedMs };
    }
    if (manual && now - (manual.updatedMs || manual.at) >= MANUAL_HOLD_MS) manual = null;

    if (manual) { task = manual.task; state = manual.state; }

    // Explicit heartbeat override (TTL) wins over detection and manual edits while active.
    const hb = heartbeats[bot.id];
    if (hb) {
      state = hb.state;
      task = hb.task || ROLE_TEXT[bot.id][state] || entry.task;
    }

    const changed = entry.state !== state || entry.task !== task;
    // Keep "updated Xm ago" fresh while a bot is working (throttled to ~90s).
    const refresh = !changed && state === "working" && now - updatedMs >= WORKING_REFRESH_MS;
    if (changed || refresh) {
      if (changed) changes.push(bot.id + ": " + entry.state + "/" + JSON.stringify(entry.task) + " -> " + state + "/" + JSON.stringify(task) + (hb ? " (heartbeat)" : manual ? " (manual)" : ""));
      entry.state = state;
      entry.task = task;
      entry.updatedAt = new Date(now).toISOString().replace(/\.\d{3}Z$/, "Z");
      if (refresh) refreshed.push(bot.id);
    }
    snapshot.bots[bot.id] = { state: entry.state, task: entry.task, manual: manual || undefined };
  }

  if (changes.length || refreshed.length) {
    writeAtomic(STATUS, JSON.stringify(doc, null, 2) + "\n");
    if (changes.length) log("status.json updated: " + changes.join("; "));
    if (refreshed.length) log("working updatedAt refresh: " + refreshed.join(", "));
    schedulePush(changes.length ? "status change" : "working refresh");
  }
  try { writeAtomic(SNAPSHOT, JSON.stringify(snapshot)); } catch { /* ignore */ }

  // Catch changes made outside this watcher (e.g. office-status --no-push).
  if (!pushPending && !pushing && lastPushedContent !== null) {
    try {
      if (fs.readFileSync(STATUS, "utf8") !== lastPushedContent) {
        log("status.json on disk differs from last Gist push; scheduling push");
        schedulePush("external status.json change");
      }
    } catch { /* ignore */ }
  }
}

// ---------- lifecycle ----------
function alreadyRunning() {
  try {
    const pid = parseInt(fs.readFileSync(PIDFILE, "utf8").trim(), 10);
    if (pid && pid !== process.pid) { process.kill(pid, 0); return pid; }
  } catch { /* not running */ }
  return 0;
}

const other = alreadyRunning();
if (other) { log("another watcher already running (pid " + other + "); exiting"); process.exit(1); }
fs.writeFileSync(PIDFILE, String(process.pid) + "\n");
log("watcher started pid " + process.pid);

let timer = setInterval(tick, POLL_MS);
// On startup, push current file once after the first tick.
function shutdown(sig) {
  stopping = true;
  clearInterval(timer);
  if (trailingTimer) clearTimeout(trailingTimer);
  log("watcher stopping on " + sig);
  try { if (fs.readFileSync(PIDFILE, "utf8").trim() === String(process.pid)) fs.unlinkSync(PIDFILE); } catch { /* ignore */ }
  process.exit(0);
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

tick();
try {
  const initial = collectActivity(Date.now());
  log("initial activity: " + BOTS.map((b) => b.id + "=" + (initial[b.id].sources.join("+") || "none")).join(", "));
} catch (e) { log("initial activity error: " + (e && e.message || e)); }
setTimeout(() => { if (!stopping) schedulePush("startup sync"); }, 1000);
