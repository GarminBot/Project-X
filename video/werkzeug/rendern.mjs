// Rendert die fertigen Videos: einmal buendeln, dann Quer und Hoch als MP4
// (H.264, CRF 16, AAC 320 kbit/s).
// Das Bild wird stumm gerendert, den Ton legt danach werkzeug/mischen.mjs
// ein: Remotions eigene Tonspur lag 2048 Proben (42.7 ms) hinter dem WAV
// (die AAC-Vorlaufproben blieben stehen, gemessen am Reel vom 13.10.2026);
// ueber mischen.mjs sind es 0.
//   node werkzeug/rendern.mjs [Quer|Hoch] [--bis=BILD]
// Der Reel nur auf Wunsch: out/sniixx-reel.mp4 und das Titelbild out/sniixx-reel-titel.jpg
//   node werkzeug/rendern.mjs Reel
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const OUT = path.join(WURZEL, "out");
mkdirSync(OUT, { recursive: true });
// Fehlt diese Playwright-Fassung, nimmt Remotion seinen eigenen Browser
const SHELL = ["C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe"].find((p) => existsSync(p));
const args = process.argv.slice(2);
const nur = args.find((a) => a === "Quer" || a === "Hoch" || a === "Reel");
const bis = args.find((a) => a.startsWith("--bis="));

const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
console.log(`gebuendelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

for (const id of nur ? [nur] : ["Quer", "Hoch"]) {
  const composition = await selectComposition({ serveUrl, id, browserExecutable: SHELL });
  const ziel = path.join(OUT, id === "Reel" ? "sniixx-reel.mp4" : `sniixx-launch-${id.toLowerCase()}.mp4`);
  if (id === "Reel") {
    const titel = await selectComposition({ serveUrl, id: "ReelTitel", browserExecutable: SHELL });
    const datei = path.join(OUT, "sniixx-reel-titel.jpg");
    await renderStill({ composition: titel, serveUrl, frame: 0, output: datei, imageFormat: "jpeg", jpegQuality: 95, browserExecutable: SHELL, chromiumOptions: { gl: "angle" } });
    console.log(`Titelbild: ${datei}`);
  }
  const t1 = Date.now();
  let zuletzt = -1;
  // timeoutInMilliseconds: am 18.10.2026 brach der Render bei Bild 1651 ab — fotos/triathlon.jpg
  // brauchte unter Last laenger als die vorgegebenen 28 s zum Laden.
  await renderMedia({
    composition, serveUrl, codec: "h264", outputLocation: ziel, browserExecutable: SHELL,
    crf: 16, muted: true, pixelFormat: "yuv420p", imageFormat: "jpeg", jpegQuality: 95,
    concurrency: 6, chromiumOptions: { gl: "angle" }, x264Preset: "slow", timeoutInMilliseconds: 120000,
    frameRange: bis ? [0, Number(bis.slice(6))] : undefined,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 10);
      if (p !== zuletzt) { zuletzt = p; process.stdout.write(`${id} ${p * 10}% (${((Date.now() - t1) / 1000).toFixed(0)} s)\n`); }
    },
  });
  const ton = path.join(WURZEL, "public", "ton", id === "Reel" ? "reel.wav" : "ton.wav");
  execFileSync(process.execPath, [path.join(HIER, "mischen.mjs"), ziel, `--ton=${ton}`], { stdio: "inherit" });
  const mb = statSync(ziel).size / 1024 / 1024;
  console.log(`${id}: ${ziel} — ${mb.toFixed(1)} MB in ${((Date.now() - t1) / 1000).toFixed(0)} s`);
}
