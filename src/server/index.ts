import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const ROOT_DIR = join(__dirname, "../..");
const DIST_DIR = join(ROOT_DIR, "dist");

const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".webm": "audio/webm",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

function serveStatic(req: IncomingMessage, res: ServerResponse): void {
  const rawUrl = req.url?.split("?")[0] || "/";
  if (rawUrl === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  let urlPath = decodeURIComponent(rawUrl);
  if (urlPath === "/" || (!extname(urlPath) && !urlPath.includes("."))) {
    urlPath = "/index.html";
  }

  // Prevent path traversal outside dist/
  const safePath = normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(DIST_DIR, safePath);
  const ext = extname(filePath);
  const mime = MIME[ext] || "application/octet-stream";

  readFile(filePath, (err, data) => {
    if (!err) {
      res.writeHead(200, {
        "Content-Type": mime,
        "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=31536000",
      });
      res.end(data);
      return;
    }

    if (ext && ext !== ".html") {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }

    readFile(join(DIST_DIR, "index.html"), (err2, html) => {
      if (err2) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-cache" });
      res.end(html);
    });
  });
}

const PORT = Number(process.env.PORT) || 3001;
const httpServer = createServer(serveStatic);
httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
