#!/usr/bin/env node
// Tiny static server for Bot Office: CORS on every response, no-store on status.json.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8787);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webp": "image/webp", ".md": "text/markdown; charset=utf-8", ".apk": "application/vnd.android.package-archive" };

http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  let p;
  try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400); return res.end(); }
  let file = path.normalize(path.join(ROOT, p));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) file = path.join(file, "index.html");
    fs.readFile(file, (err2, data) => {
      if (err2) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
      const ext = path.extname(file).toLowerCase();
      res.setHeader("Content-Type", TYPES[ext] || "application/octet-stream");
      if (path.basename(file) === "status.json") res.setHeader("Cache-Control", "no-store");
      res.writeHead(200);
      res.end(req.method === "HEAD" ? undefined : data);
    });
  });
}).listen(PORT, "0.0.0.0", () => console.log("Bot Office serving " + ROOT + " on http://0.0.0.0:" + PORT));
