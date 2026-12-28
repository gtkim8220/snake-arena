// 꿈틀대전 서버: 화면 파일(public/)과 온라인 대결(/ws)을 함께 제공해요
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attach } from "./ws.js";
import { on, top, stat } from "./rooms.js";

const PORT = Number(process.env.PORT) || 8080, PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const json = (res, o) => { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  let p; try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400); return res.end(); }
  if (p === "/healthz") { res.writeHead(200, { "content-type": "text/plain" }); return res.end("ok"); }
  if (p === "/api/ranks") return json(res, top()); if (p === "/api/stat") return json(res, stat());
  if (p.includes("\0")) { res.writeHead(400); return res.end(); }
  const file = path.normalize(path.join(PUBLIC, p.endsWith("/") ? p + "index.html" : p)); if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (e, b) => { if (e) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); return res.end("없는 주소예요"); } res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache", "x-content-type-options": "nosniff" }); res.end(b); });
});
attach(server, on);
server.listen(PORT, () => console.log(`꿈틀대전 서버: http://localhost:${PORT}`));
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => process.exit(0));
