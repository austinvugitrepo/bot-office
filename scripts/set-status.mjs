#!/usr/bin/env node
// Set a TTL status override ("heartbeat") for a Bot Office bot.
// Usage: node scripts/set-status.mjs <botId> <state> <task> [minutes]
//   minutes defaults to 15; 0 or "clear" removes the override for that bot.
// Writes /tmp/bot-office-heartbeats.json atomically ({ [botId]: { state, task, untilMs } }),
// which scripts/watch-status.mjs reads on every tick.
import fs from "node:fs";
import path from "node:path";

const HEARTBEATS = "/tmp/bot-office-heartbeats.json";
const BOT_IDS = ["grok", "coder", "job-hunter", "deals-finder", "google-guy", "tutor", "writer", "doomscroller", "system-admin", "assistant-coder", "artist"];
const STATES = ["working", "idle", "away"];
const USAGE = 'usage: node scripts/set-status.mjs <botId> <state> <task> [minutes]   (minutes default 15; 0 or "clear" removes the override)';

const [, , botId, state, task, minutesArg] = process.argv;

function fail(msg) {
  console.error(msg);
  console.error(USAGE);
  process.exit(2);
}

if (!botId) fail("missing <botId>");
if (!BOT_IDS.includes(botId)) fail("unknown botId " + JSON.stringify(botId) + " (expected one of: " + BOT_IDS.join(", ") + ")");

const clearing = state === "clear" || minutesArg === "clear" || (minutesArg !== undefined && Number(minutesArg) === 0);
if (!clearing) {
  if (!state || !STATES.includes(state)) fail("invalid <state> " + JSON.stringify(state) + " (expected working, idle, or away)");
  if (task === undefined || !String(task).trim()) fail("missing <task>");
}

let minutes = 15;
if (!clearing && minutesArg !== undefined) {
  minutes = Number(minutesArg);
  if (!Number.isFinite(minutes) || minutes <= 0) fail("invalid [minutes] " + JSON.stringify(minutesArg));
}

function readAll() {
  try {
    const j = JSON.parse(fs.readFileSync(HEARTBEATS, "utf8"));
    return j && typeof j === "object" && !Array.isArray(j) ? j : {};
  } catch {
    return {};
  }
}

const now = Date.now();
const all = readAll();
// Drop expired entries while we're here.
for (const [id, e] of Object.entries(all)) {
  if (!e || typeof e !== "object" || !(Number(e.untilMs) > now)) delete all[id];
}

if (clearing) {
  const had = Object.prototype.hasOwnProperty.call(all, botId);
  delete all[botId];
  writeAll(all);
  console.log("cleared heartbeat for " + botId + (had ? "" : " (none was active)"));
} else {
  const untilMs = now + Math.round(minutes * 60_000);
  all[botId] = { state, task: String(task).trim(), untilMs };
  writeAll(all);
  console.log("set " + botId + " -> " + state + " " + JSON.stringify(all[botId].task) + " for " + minutes + "m (until " + new Date(untilMs).toISOString().replace(/\.\d{3}Z$/, "Z") + ")");
}

function writeAll(obj) {
  const tmp = path.join(path.dirname(HEARTBEATS), "." + path.basename(HEARTBEATS) + "." + process.pid + ".tmp");
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n");
  fs.renameSync(tmp, HEARTBEATS);
}
