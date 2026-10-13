// Standbilder zum Ansehen: einmal buendeln, dann beliebig viele Bilder rendern
// und je Format einen Kontaktbogen schreiben.
//   node werkzeug/standbilder.mjs 60 170 260 [--nur=Quer|Hoch|Reel] [--breite=640]
// Der Reel (--nur=Reel) schreibt nach out/reel-standbilder und rendert ohne Ton.
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { createRequire } from "node:module";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const args = process.argv.slice(2);
const bilder = args.filter((a) => /^\d+$/.test(a)).map(Number);
const nur = args.find((a) => a.startsWith("--nur="))?.slice(6);
const breite = Number(args.find((a) => a.startsWith("--breite="))?.slice(9) ?? 640);
const OUT = path.join(WURZEL, "out", nur === "Reel" ? "reel-standbilder" : "standbilder");
mkdirSync(OUT, { recursive: true });
const SHELL = "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe";

const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
console.log(`gebuendelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

for (const id of nur ? [nur] : ["Quer", "Hoch"]) {
  const inputProps = id === "Reel" ? { ton: false } : {};
  const comp = await selectComposition({ serveUrl, id, browserExecutable: SHELL, inputProps });
  const dateien = [];
  for (const frame of bilder) {
    const aus = path.join(OUT, `${id}-${String(frame).padStart(4, "0")}.jpg`);
    await renderStill({ composition: comp, serveUrl, frame, output: aus, inputProps, imageFormat: "jpeg", jpegQuality: 88, browserExecutable: SHELL, chromiumOptions: { gl: "angle" } });
    dateien.push(aus);
  }
  // Kontaktbogen
  const w = id === "Quer" ? breite : Math.round(breite * 0.5625);
  const h = id === "Quer" ? Math.round(breite * 0.5625) : breite;
  const spalten = id === "Quer" ? Math.min(3, dateien.length) : Math.min(5, dateien.length);
  const zeilen = Math.ceil(dateien.length / spalten);
  const teile = [];
  for (let i = 0; i < dateien.length; i++) {
    teile.push({ input: await sharp(dateien[i]).resize(w, h).toBuffer(), left: (i % spalten) * (w + 6), top: Math.floor(i / spalten) * (h + 6) });
  }
  const bogen = path.join(OUT, `bogen-${id}.jpg`);
  await sharp({ create: { width: spalten * (w + 6), height: zeilen * (h + 6), channels: 3, background: "#777" } }).composite(teile).jpeg({ quality: 85 }).toFile(bogen);
  console.log(`${id}: ${dateien.length} Bilder -> ${bogen}`);
}
console.log(`fertig in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
