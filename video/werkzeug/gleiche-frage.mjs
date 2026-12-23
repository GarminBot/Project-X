// Rendert ein Reel «Gleiche Frage» (GLEICHE-FRAGE.md): Standbilder zum
// Ansehen oder das fertige Video (stumm gerendert, Ton danach ueber
// mischen.mjs wie beim Launch-Reel).
//   node werkzeug/gleiche-frage.mjs 5 --standbilder=0,28,120,400
//   node werkzeug/gleiche-frage.mjs 5 --video [--bis=BILD]
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("C:/Users/fynnz/OneDrive/Dokumente/AI-Coach/web/node_modules/sharp");
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
// Fehlt diese Playwright-Fassung, nimmt Remotion seinen eigenen Browser
const SHELL = ["C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe"].find((p) => existsSync(p));
const args = process.argv.slice(2);
// "1" = langer Schnitt, "1kurz" = Kurzschnitt (folge1kurz.ts)
const nr = args.find((a) => /^\d+(kurz)?$/.test(a)) ?? "5";
const id = `GleicheFrage${nr.replace("kurz", "Kurz")}`;
const standbilder = args.find((a) => a.startsWith("--standbilder="))?.slice(14).split(",").map(Number);
const video = args.includes("--video");
const bis = args.find((a) => a.startsWith("--bis="));
const OUT = path.join(WURZEL, "out", `gleiche-frage-${nr}`);
mkdirSync(OUT, { recursive: true });

const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
console.log(`gebuendelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const inputProps = { ton: false };
const composition = await selectComposition({ serveUrl, id, browserExecutable: SHELL, inputProps });

if (standbilder) {
  const dateien = [];
  for (const frame of standbilder) {
    const aus = path.join(OUT, `bild-${String(frame).padStart(4, "0")}.jpg`);
    await renderStill({ composition, serveUrl, frame, output: aus, inputProps, imageFormat: "jpeg", jpegQuality: 90, browserExecutable: SHELL, chromiumOptions: { gl: "angle" }, timeoutInMilliseconds: 120000 });
    dateien.push({ aus, frame });
  }
  const w = 360, h = 640, spalten = Math.min(6, dateien.length), zeilen = Math.ceil(dateien.length / spalten);
  const teile = [];
  for (let i = 0; i < dateien.length; i++) {
    const label = Buffer.from(`<svg width="${w}" height="34"><rect width="${w}" height="34" fill="#000"/><text x="8" y="25" font-size="22" fill="#ff0" font-family="Arial">Bild ${dateien[i].frame} · ${(dateien[i].frame / 30).toFixed(2)} s</text></svg>`);
    const x = (i % spalten) * (w + 6), y = Math.floor(i / spalten) * (h + 40);
    teile.push({ input: label, left: x, top: y }, { input: await sharp(dateien[i].aus).resize(w, h).toBuffer(), left: x, top: y + 34 });
  }
  const bogen = path.join(OUT, "bogen.jpg");
  await sharp({ create: { width: spalten * (w + 6), height: zeilen * (h + 40), channels: 3, background: "#777" } }).composite(teile).jpeg({ quality: 86 }).toFile(bogen);
  console.log(`${dateien.length} Standbilder -> ${bogen}`);
}

if (video) {
  const ziel = path.join(WURZEL, "out", `gleiche-frage-${nr}.mp4`);
  const t1 = Date.now();
  let zuletzt = -1;
  await renderMedia({
    composition, serveUrl, codec: "h264", outputLocation: ziel, browserExecutable: SHELL, inputProps,
    crf: 16, muted: true, pixelFormat: "yuv420p", imageFormat: "jpeg", jpegQuality: 95,
    concurrency: 6, chromiumOptions: { gl: "angle" }, x264Preset: "slow", timeoutInMilliseconds: 120000,
    // BT.709 ausdruecklich (Launch-Video: sonst wird Weiss rosa, Farben kippen in manchen Spielern)
    colorSpace: "bt709",
    frameRange: bis ? [0, Number(bis.slice(6))] : undefined,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 10);
      if (p !== zuletzt) { zuletzt = p; process.stdout.write(`${id} ${p * 10}% (${((Date.now() - t1) / 1000).toFixed(0)} s)\n`); }
    },
  });
  const ton = path.join(WURZEL, "public", "ton", `gleiche-frage-${nr}.wav`);
  if (existsSync(ton)) execFileSync(process.execPath, [path.join(HIER, "mischen.mjs"), ziel, `--ton=${ton}`], { stdio: "inherit" });
  else console.log(`Kein Ton (${ton} fehlt): node ton/baue-ton.mjs --gleiche-frage=${nr}`);
  console.log(`${id}: ${ziel} — ${(statSync(ziel).size / 1024 / 1024).toFixed(1)} MB in ${((Date.now() - t1) / 1000).toFixed(0)} s`);
}
