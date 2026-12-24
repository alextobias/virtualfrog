const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1";
const ROOT = __dirname;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8"
};

const ALLOWED_FILES = new Set([
  "/index.html",
  "/styles/main.css",
  "/src/state.js",
  "/src/audio.js",
  "/src/textures.js",
  "/src/frogMesh.js",
  "/src/environments.js",
  "/src/renderer.js",
  "/src/ui.js",
  "/src/main.js",
  "/vendor/materia-ui/mako.min.css",
  "/vendor/materia-ui/mako.css",
  "/vendor/materia-ui/tokens.css",
  "/vendor/materia-ui/fonts/Reactor7.woff",
  "/vendor/materia-ui/fonts/silkscreen-700.woff2",
  "/vendor/materia-ui/fonts/silkscreen-400.woff2",
  "/vendor/materia-ui/fonts/press-start-2p-400.woff2",
  "/vendor/materia-ui/fonts/encode-sans-condensed-400.woff2",
  "/vendor/materia-ui/fonts/encode-sans-condensed-500.woff2",
  "/vendor/sam-js/samjs.min.js"
]);

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }

  if (pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ok");
    return;
  }

  const normalized = pathname === "/" ? "/index.html" : path.posix.normalize(pathname);
  if (!ALLOWED_FILES.has(normalized)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const filePath = path.join(ROOT, normalized.slice(1));
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const cacheHeader = normalized.startsWith("/vendor/")
      ? "public, max-age=86400"
      : "no-cache";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": cacheHeader,
      "X-Content-Type-Options": "nosniff"
    });
    if (req.method === "HEAD") {
      res.end();
    } else {
      res.end(data);
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Digital Frog listening on http://localhost:${PORT}`);
});
