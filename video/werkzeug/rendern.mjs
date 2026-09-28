// Rendert die fertigen Videos: einmal buendeln, dann Quer und Hoch als MP4
// (H.264, CRF 16, AAC 320 kbit/s).
//   node werkzeug/rendern.mjs [Quer|Hoch] [--bis=BILD]
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const OUT = path.join(WURZEL, "out");
mkdirSync(OUT, { recursive: true });
const SHELL = "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe";
const args = process.argv.slice(2);
const nur = args.find((a) => a === "Quer" || a === "Hoch");
const bis = args.find((a) => a.startsWith("--bis="));

const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
console.log(`gebuendelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

for (const id of ["Quer", "Hoch"]) {
  if (nur && nur !== id) continue;
  const composition = await selectComposition({ serveUrl, id, browserExecutable: SHELL });
  const ziel = path.join(OUT, `sniixx-launch-${id.toLowerCase()}.mp4`);
  const t1 = Date.now();
  let zuletzt = -1;
  await renderMedia({
    composition, serveUrl, codec: "h264", outputLocation: ziel, browserExecutable: SHELL,
    crf: 16, audioBitrate: "320k", pixelFormat: "yuv420p", imageFormat: "jpeg", jpegQuality: 95,
    concurrency: 6, chromiumOptions: { gl: "angle" }, x264Preset: "slow",
    frameRange: bis ? [0, Number(bis.slice(6))] : undefined,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 10);
      if (p !== zuletzt) { zuletzt = p; process.stdout.write(`${id} ${p * 10}% (${((Date.now() - t1) / 1000).toFixed(0)} s)\n`); }
    },
  });
  const mb = statSync(ziel).size / 1024 / 1024;
  console.log(`${id}: ${ziel} — ${mb.toFixed(1)} MB in ${((Date.now() - t1) / 1000).toFixed(0)} s`);
}
