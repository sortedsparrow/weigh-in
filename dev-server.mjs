// Local preview only: node dev-server.mjs, then open http://localhost:8080
import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("./", import.meta.url);
const types = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png", svg: "image/svg+xml", webmanifest: "application/manifest+json" };
http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    const file = new URL("." + (path === "/" ? "/index.html" : path), root);
    if (!file.href.startsWith(root.href)) throw new Error("outside project");
    const body = await readFile(fileURLToPath(file));
    res.writeHead(200, { "Content-Type": types[file.pathname.split(".").pop()] ?? "text/plain" }).end(body);
  } catch { res.writeHead(404).end("Not found"); }
}).listen(8080, "127.0.0.1");
