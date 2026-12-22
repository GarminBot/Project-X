// Liefert site/out (den statischen Export) unter http://localhost:3079 aus —
// so, wie Vercel es tut: /funktionen -> funktionen.html, sonst die Datei.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";

import { SITE } from "./pfade.mjs";
const OUT = path.join(SITE, "out");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain", ".xml": "application/xml", ".json": "application/json", ".mp4": "video/mp4" };

createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/") p = "/index.html";
  let datei = path.join(OUT, p);
  // Ohne Endung zuerst die .html-Datei (trailingSlash: false) — ein
  // gleichnamiges Verzeichnis darf sie nicht verdecken.
  if (!path.extname(p) && existsSync(datei + ".html")) datei += ".html";
  if (!existsSync(datei) || statSync(datei).isDirectory()) {
    // Wie Vercel: die gebaute 404-Seite, mit Status 404.
    const seite404 = path.join(OUT, "404.html");
    if (existsSync(seite404)) {
      res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
      res.end(readFileSync(seite404));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("404 " + p);
    return;
  }
  const typ = MIME[path.extname(datei)] ?? "application/octet-stream";
  const inhalt = readFileSync(datei);
  // Videos fragt der Browser stueckweise ab (Safari spielt ohne 206 gar nicht); Vercel antwortet ebenso.
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
  if (m && Number(m[1]) < inhalt.length) {
    const von = Number(m[1]);
    const bis = Math.min(m[2] ? Number(m[2]) : inhalt.length - 1, inhalt.length - 1);
    res.writeHead(206, { "content-type": typ, "accept-ranges": "bytes", "content-range": `bytes ${von}-${bis}/${inhalt.length}`, "content-length": bis - von + 1 });
    res.end(inhalt.subarray(von, bis + 1));
    return;
  }
  res.writeHead(200, { "content-type": typ, "accept-ranges": "bytes" });
  res.end(inhalt);
}).listen(3079, () => console.log("statik: http://localhost:3079"));
