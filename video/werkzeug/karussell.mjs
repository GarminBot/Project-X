// Karussell-Folien im Bild des Reels (KARUSSELL.md): je Folie ein Standbild 1080×1350 als JPEG.
//
//   node werkzeug/karussell.mjs Ernaehrung                 alle Folien nach out/karussell-ernaehrung/ (+ bogen.jpg)
//   node werkzeug/karussell.mjs Ernaehrung --folien=1,3    nur diese Folien
//
// Die Kompositionen heissen Karussell-<Name>-<Nummer> (src/karussell/index.ts, src/Root.tsx).
// JPEG, weil Instagram nur JPEG nimmt.
import { bundle } from "@remotion/bundler";
import { getCompositions, renderStill } from "@remotion/renderer";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("C:/Users/fynnz/OneDrive/Dokumente/AI-Coach/web/node_modules/sharp");
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const SHELL = "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe";
const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith("--"));
if (!name) throw new Error("Aufruf: node werkzeug/karussell.mjs <Name> [--folien=1,2]");
const nur = args.find((a) => a.startsWith("--folien="))?.slice(9).split(",").map(Number);
const klein = name.toLowerCase();
const MUSTER = new RegExp(`^Karussell-${name}-(\\d+)$`);
const OUT = path.join(WURZEL, "out", `karussell-${klein}`);
mkdirSync(OUT, { recursive: true });

const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
console.log(`gebuendelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const opts = { serveUrl, browserExecutable: SHELL, chromiumOptions: { gl: "angle" }, timeoutInMilliseconds: 120000 };
const alle = (await getCompositions(serveUrl, { browserExecutable: SHELL }))
  .filter((c) => MUSTER.test(c.id))
  .sort((a, b) => Number(a.id.match(MUSTER)[1]) - Number(b.id.match(MUSTER)[1]));
if (!alle.length) throw new Error(`Keine Komposition Karussell-${name}-<n> gefunden`);
const dateien = [];
for (const composition of alle) {
  const nr = Number(composition.id.match(MUSTER)[1]);
  if (nur && !nur.includes(nr)) continue;
  const aus = path.join(OUT, `${klein}-folie-${nr}.jpg`);
  await renderStill({ ...opts, composition, frame: 0, output: aus, imageFormat: "jpeg", jpegQuality: 95 });
  dateien.push({ aus, nr });
  console.log(aus);
}
// Bogen zum Ansehen: alle Folien nebeneinander
const w = 432, h = Math.round((432 * alle[0].height) / alle[0].width);
const teile = [];
for (let i = 0; i < dateien.length; i++) teile.push({ input: await sharp(dateien[i].aus).resize(w, h).toBuffer(), left: (i % 4) * (w + 8), top: Math.floor(i / 4) * (h + 8) });
const bogen = path.join(OUT, "bogen.jpg");
await sharp({ create: { width: Math.min(4, dateien.length) * (w + 8), height: Math.ceil(dateien.length / 4) * (h + 8), channels: 3, background: "#777" } }).composite(teile).jpeg({ quality: 88 }).toFile(bogen);
console.log(`${dateien.length} Folien -> ${bogen}`);
