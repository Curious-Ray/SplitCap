import http from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const root = resolve(process.cwd());
const port = Number(process.env.PORT || 4173);

const types = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".srt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8"
};

function filePathForUrl(url) {
  const parsed = new URL(url, "http://localhost");
  const pathname = decodeURIComponent(parsed.pathname);
  const target = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
  const fullPath = normalize(join(root, target));
  return fullPath.startsWith(root) ? fullPath : null;
}

const server = http.createServer((request, response) => {
  const parsed = new URL(request.url || "/", "http://localhost");
  if (parsed.pathname === "/") {
    response.writeHead(302, { location: "/web/", "cache-control": "no-store" });
    response.end();
    return;
  }

  const filePath = filePathForUrl(request.url || "/");
  if (!filePath || !existsSync(filePath) || !statSync(filePath).isFile()) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  response.writeHead(200, {
    "cache-control": "no-store",
    "content-type": types[extname(filePath)] || "application/octet-stream"
  });
  createReadStream(filePath).pipe(response);
});

server.listen(port, () => {
  console.log(`SplitCap web app: http://localhost:${port}/`);
});
