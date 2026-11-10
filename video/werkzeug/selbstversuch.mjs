// Reel «Selbstversuch» (SELBSTVERSUCH.md): Aufnahmen umwandeln, Standbilder, Titelbild, Video.
//
//   node werkzeug/selbstversuch.mjs --vorbereiten=<ordner>     die Aufnahmen vom Handy nach public/selbstversuch/ umwandeln
//   node werkzeug/selbstversuch.mjs --standbilder=0,40,120     Bilder aus dem Reel nach out/selbstversuch/ (+ bogen.jpg)
//   node werkzeug/selbstversuch.mjs --titel                    out/sniixx-selbstversuch-titel.jpg
//   node werkzeug/selbstversuch.mjs --video [--von=0 --bis=200] out/selbstversuch-stumm.mp4, mit Ton out/sniixx-selbstversuch.mp4
//   node werkzeug/selbstversuch.mjs --nur-ton                  nur den Ton neu unter das stumme Video legen
//   node werkzeug/selbstversuch.mjs --netz                     kleinere Fassungen fuer den Postingplan nach out/netz/ (H.264, hoechstens 2.7 Mbit/s: eine Datei dort darf hoechstens 15 MB haben)
//   (Ton vorher: node ton/baue-ton.mjs --selbstversuch  und  node ton/baue-ton.mjs --selbstversuch --ohne-musik)
//
// Das Bild entsteht stumm (REEL.md: Remotions Tonspur lag 42.7 ms daneben); den Ton legt ffmpeg danach darunter.
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const OUT = path.join(WURZEL, "out");
const ZIEL = path.join(WURZEL, "public", "selbstversuch");
mkdirSync(OUT, { recursive: true });

const SHELL = "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe";
const FFMPEG = path.join(WURZEL, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
const ff = (args) => execFileSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
const args = process.argv.slice(2);
const wert = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const hat = (n) => args.includes(`--${n}`);

// Die neun Aufnahmen vom 8. bis 10.11.2026 und ihr Name im Schnitt. Die vierte vom 10.11.
// (18-48-58) kommt nicht in den Schnitt: sie zeigt die Antwort nach «Verwende den garmin
// konnektor nie mehr.» (SELBSTVERSUCH.md).
const AUFNAHMEN = [
  ["ScreenRecording_11-08-2026 17-42-59_1.MP4", "a1.mp4"],
  ["ScreenRecording_11-09-2026 06-17-30_1.MP4", "a2.mp4"],
  ["ScreenRecording_11-09-2026 06-19-24_1.MP4", "b2plan.mp4"],
  ["ScreenRecording_11-09-2026 06-20-09_1.MP4", "b2tg.mp4"],
  ["ScreenRecording_11-10-2026 18-46-17_1.MP4", "a3a.mp4"],
  ["ScreenRecording_11-10-2026 18-47-18_1.MP4", "a3b.mp4"],
  ["ScreenRecording_11-10-2026 18-48-07_1.MP4", "a3c.mp4"],
];
// H.264 ohne B-Frames und mit kurzer GOP (sonst findet Remotions Compositor einzelne Bilder nicht),
// 30 Bilder fest, BT.709 im begrenzten Bereich mit allen Angaben im Datenstrom.
const KODIERUNG = ["-r", "30", "-fps_mode", "cfr", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-bf", "0", "-g", "15",
  "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-an"];

const vorbereiten = wert("vorbereiten");
if (vorbereiten) {
  mkdirSync(ZIEL, { recursive: true });
  for (const [quelle, name] of AUFNAHMEN) {
    ff(["-i", path.join(vorbereiten, quelle), "-vf", "scale=1180:2556:in_range=pc:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p", ...KODIERUNG, path.join(ZIEL, name)]);
    console.log(name);
  }
  // Das Video der Uhr ist HDR (HLG, BT.2020, 10 Bit): nach SDR BT.709 umrechnen
  ff(["-i", path.join(vorbereiten, "IMG_1284.MOV"), "-vf", "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p", ...KODIERUNG, path.join(ZIEL, "uhr.mp4")]);
  console.log("uhr.mp4");
}

const TON = path.join(WURZEL, "public", "ton", "selbstversuch.wav");
const STUMM = path.join(OUT, "selbstversuch-stumm.mp4");
const FERTIG = path.join(OUT, "sniixx-selbstversuch.mp4");
// Zwei Fassungen, derselbe Schnitt: mit der ruhigen Musik und nur mit den Klaengen der Bild-Ereignisse
// (darunter legt man in Instagram einen Titel der Sound Collection).
const FASSUNGEN = [[TON, FERTIG], [path.join(WURZEL, "public", "ton", "selbstversuch-klaenge.wav"), path.join(OUT, "sniixx-selbstversuch-ohne-musik.mp4")]];
function mische() {
  for (const [ton, ziel] of FASSUNGEN) {
    if (!existsSync(ton)) { console.log(`Kein Ton (${path.relative(WURZEL, ton)} fehlt): node ton/baue-ton.mjs --selbstversuch [--ohne-musik]`); continue; }
    ff(["-i", STUMM, "-i", ton, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "libfdk_aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", ziel]);
    console.log(`mit Ton: ${ziel} — ${(statSync(ziel).size / 1024 / 1024).toFixed(1)} MB`);
  }
}
/** Kleinere Fassungen fuer den Postingplan (eine Datei dort hoechstens 15 MB): Bild neu kodiert, Ton AAC 160 kbit/s. */
function netz() {
  mkdirSync(path.join(OUT, "netz"), { recursive: true });
  for (const [, quelle] of FASSUNGEN) {
    if (!existsSync(quelle)) continue;
    const ziel = path.join(OUT, "netz", path.basename(quelle));
    ff(["-i", quelle, "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-maxrate", "2700k", "-bufsize", "5400k", "-profile:v", "high", "-level", "4.1", "-pix_fmt", "yuv420p",
      "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
      "-c:a", "libfdk_aac", "-b:a", "160k", "-movflags", "+faststart", ziel]);
    console.log(`Netz: ${ziel} — ${(statSync(ziel).size / 1024 / 1024).toFixed(1)} MB`);
  }
}

if (wert("standbilder") || hat("titel") || hat("video")) {
  const t0 = Date.now();
  const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
  console.log(`gebuendelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const opts = { serveUrl, browserExecutable: SHELL, chromiumOptions: { gl: "angle" }, timeoutInMilliseconds: 180000 };

  if (wert("standbilder")) {
    const sharp = require("C:/Users/fynnz/OneDrive/Dokumente/AI-Coach/web/node_modules/sharp");
    const composition = await selectComposition({ ...opts, id: "Selbstversuch" });
    const ordner = path.join(OUT, "selbstversuch");
    mkdirSync(ordner, { recursive: true });
    const dateien = [];
    for (const frame of wert("standbilder").split(",").map(Number)) {
      const aus = path.join(ordner, `bild-${String(frame).padStart(4, "0")}.jpg`);
      await renderStill({ ...opts, composition, frame: Math.min(composition.durationInFrames - 1, frame), output: aus, imageFormat: "jpeg", jpegQuality: 90 });
      dateien.push({ aus, frame });
    }
    const w = 405, h = 720, spalten = Math.min(Number(wert("spalten") ?? 6), dateien.length), zeilen = Math.ceil(dateien.length / spalten);
    const teile = [];
    for (let i = 0; i < dateien.length; i++) {
      const label = Buffer.from(`<svg width="${w}" height="34"><rect width="${w}" height="34" fill="#000"/><text x="8" y="25" font-size="22" fill="#ff0" font-family="Arial">Bild ${dateien[i].frame} · ${(dateien[i].frame / 30).toFixed(2)} s</text></svg>`);
      const x = (i % spalten) * (w + 6), y = Math.floor(i / spalten) * (h + 40);
      teile.push({ input: label, left: x, top: y }, { input: await sharp(dateien[i].aus).resize(w, h).toBuffer(), left: x, top: y + 34 });
    }
    const bogen = path.join(ordner, `bogen${wert("name") ? `-${wert("name")}` : ""}.jpg`);
    await sharp({ create: { width: spalten * (w + 6), height: zeilen * (h + 40), channels: 3, background: "#777" } }).composite(teile).jpeg({ quality: 86 }).toFile(bogen);
    console.log(`${dateien.length} Standbilder -> ${bogen}`);
  }

  if (hat("titel")) {
    const composition = await selectComposition({ ...opts, id: "SelbstversuchTitel" });
    const datei = path.join(OUT, "sniixx-selbstversuch-titel.jpg");
    await renderStill({ ...opts, composition, frame: 0, output: datei, imageFormat: "jpeg", jpegQuality: 95 });
    console.log(`Titelbild: ${datei}`);
  }

  if (hat("video")) {
    const composition = await selectComposition({ ...opts, id: "Selbstversuch" });
    const von = Number(wert("von") ?? 0), bis = Number(wert("bis") ?? composition.durationInFrames - 1);
    const teil = von > 0 || bis < composition.durationInFrames - 1;
    const ziel = teil ? path.join(OUT, `selbstversuch-teil-${von}-${bis}.mp4`) : STUMM;
    let zuletzt = -1;
    const t1 = Date.now();
    await renderMedia({
      ...opts, composition, codec: "h264", outputLocation: ziel, crf: 16, muted: true, pixelFormat: "yuv420p",
      // BT.709 ausdruecklich (Launch-Video: sonst kippen die Farben in manchen Spielern)
      colorSpace: "bt709", imageFormat: "jpeg", jpegQuality: 96, concurrency: Math.min(6, os.cpus().length), x264Preset: "slow", frameRange: [von, bis],
      onProgress: ({ progress }) => {
        const p = Math.floor(progress * 10);
        if (p !== zuletzt) { zuletzt = p; process.stdout.write(`Selbstversuch ${p * 10}% (${((Date.now() - t1) / 1000).toFixed(0)} s)\n`); }
      },
    });
    console.log(`${ziel} — ${(statSync(ziel).size / 1024 / 1024).toFixed(1)} MB in ${((Date.now() - t1) / 1000).toFixed(0)} s`);
    if (!teil) mische();
  }
}
if (hat("nur-ton")) mische();
if (hat("netz")) netz();
