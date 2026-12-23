// Werbeclips (WERBUNG.md): einmal buendeln, dann Standbilder oder fertige Filme.
//   node werkzeug/werbung-rendern.mjs bogen ZweiWelten [schritt|b1,b2,...] [breite]   -> out/werbung/<id>-bogen.jpg
//   node werkzeug/werbung-rendern.mjs film ZweiWelten [BrichDenPlan ...]              -> out/werbung/<id>.mp4
//   node werkzeug/werbung-rendern.mjs ton ZweiWelten [...]      nur die Tonspur tauschen, Bild unveraendert
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const HIER = path.dirname(fileURLToPath(import.meta.url)), WURZEL = path.join(HIER, "..");
const SHELL = "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe";
const browserExecutable = existsSync(SHELL) ? SHELL : undefined;
const AUS = path.join(WURZEL, "out", "werbung"), BUND = path.join(WURZEL, "out", "werbung-bund");
mkdirSync(AUS, { recursive: true });
const [art, ...rest] = process.argv.slice(2);
const t0 = Date.now(), uhr = () => ((Date.now() - t0) / 1000).toFixed(1) + " s";

if (art === "ton") {
  const FF = path.join(WURZEL, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
  for (const id of rest) {
    const film = path.join(AUS, `${id}.mp4`), neu = path.join(AUS, `${id}.neu.mp4`);
    const r = spawnSync(FF, ["-v", "error", "-y", "-i", film, "-i", path.join(WURZEL, "public", "werbung", "ton", `${id}.wav`), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", neu], { encoding: "utf8" });
    if (r.status !== 0) { console.error(id, r.stderr); process.exit(1); }
    renameSync(neu, film); console.log(film, "Ton getauscht", uhr());
  }
  process.exit(0);
}

// Buendel wiederverwenden, solange sich der Code nicht geaendert hat. public/ wird nur verknuepft
// (Junction), nicht kopiert: das Kopieren der Clips dauerte laenger als das Rendern.
const juengste = (d) => Math.max(0, ...readdirSync(d, { withFileTypes: true }).map((e) => (e.isDirectory() ? juengste(path.join(d, e.name)) : statSync(path.join(d, e.name)).mtimeMs)));
const marke = String(juengste(path.join(WURZEL, "src", "werbung")));
const merk = path.join(BUND, "stand.txt");
if (!existsSync(merk) || readFileSync(merk, "utf8") !== marke) {
  const LINK = path.join(BUND, "public"), LEER = path.join(WURZEL, "out", "leer");
  mkdirSync(LEER, { recursive: true });
  if (existsSync(LINK) && lstatSync(LINK).isSymbolicLink()) unlinkSync(LINK); // nur die Verknuepfung, nie das Ziel
  if (existsSync(BUND)) rmSync(BUND, { recursive: true });
  await bundle({ entryPoint: path.join(WURZEL, "src", "werbung", "index.tsx"), outDir: BUND, publicDir: LEER });
  if (existsSync(LINK)) rmSync(LINK, { recursive: true });
  symlinkSync(path.join(WURZEL, "public"), LINK, "junction");
  writeFileSync(merk, marke);
  console.log("gebuendelt", uhr());
}
const browser = await openBrowser("chrome", { browserExecutable, chromiumOptions: { gl: "angle" } });
const basis = { serveUrl: BUND, puppeteerInstance: browser, browserExecutable, chromiumOptions: { gl: "angle" }, logLevel: "error" };
if (art === "bogen") {
  const sharp = createRequire("C:/Users/fynnz/dev/aicoach/agentur/site/package.json")("sharp");
  const [id, wahl = "12", br = "270"] = rest, W = Number(br), Hh = Math.round((W * 16) / 9);
  const composition = await selectComposition({ ...basis, id, inputProps: { ton: false } });
  const liste = wahl.includes(",") ? wahl.split(",").map(Number) : Array.from({ length: Math.ceil(composition.durationInFrames / Number(wahl)) }, (_, i) => i * Number(wahl));
  const bild = new Array(liste.length); let k = 0;
  await Promise.all([0, 1, 2].map(async () => { while (k < liste.length) { const i = k++; const { buffer } = await renderStill({ ...basis, composition, inputProps: { ton: false }, frame: liste[i], imageFormat: "jpeg", jpegQuality: 92, scale: Math.min(1, (W / 1080) * 1.0) }); bild[i] = await sharp(buffer).resize(W, Hh).toBuffer(); } }));
  const S = Math.max(1, Math.floor(2200 / (W + 4))), Z = Math.ceil(liste.length / S);
  const ziel = path.join(AUS, `${id}-bogen.jpg`);
  await sharp({ create: { width: Math.min(S, liste.length) * (W + 4), height: Z * (Hh + 4), channels: 3, background: "#28f" } }).composite(bild.map((input, i) => ({ input, left: (i % S) * (W + 4), top: Math.floor(i / S) * (Hh + 4) }))).jpeg({ quality: 88 }).toFile(ziel);
  console.log(ziel, liste.length, "Bilder", uhr());
} else {
  for (const id of rest) {
    const composition = await selectComposition({ ...basis, id, inputProps: { ton: true } });
    const ziel = path.join(AUS, `${id}.mp4`);
    await renderMedia({ ...basis, composition, inputProps: { ton: true }, codec: "h264", crf: 22, x264Preset: "veryfast", pixelFormat: "yuv420p", colorSpace: "bt709", imageFormat: "jpeg", jpegQuality: 96, audioCodec: "aac", audioBitrate: "256k", concurrency: 3, outputLocation: ziel });
    console.log(ziel, composition.durationInFrames, "Bilder", uhr());
  }
}
await browser.close({ silent: true }).catch(() => {});
process.exit(0);
