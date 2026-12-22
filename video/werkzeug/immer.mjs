// Die Anzeige «Irgendwas ist immer» (IMMER.md): Bild rendern, Ton einlegen.
//   node werkzeug/immer.mjs ImmerTurnier|ImmerNacht            → out/immer/<name>.mp4 (Bild stumm, CRF 16)
//   node werkzeug/immer.mjs ImmerTurnier --bilder=0,75,140     → out/immer/<name>-<bild>.jpg
// Der Ton kommt danach über ton/immer-mischen.mjs dazu (mit und ohne Stimme).
// Chrome: $CHROME_SHELL, sonst der aus dem Playwright-Ordner der Umgebung.
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WURZEL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(WURZEL, "out", "immer");
mkdirSync(OUT, { recursive: true });
const SHELL = [process.env.CHROME_SHELL, "/opt/pw-browsers/chromium_headless_shell", "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe"].find((p) => p && existsSync(p));
const args = process.argv.slice(2);
const ids = args.filter((a) => !a.startsWith("--"));
const bilder = args.find((a) => a.startsWith("--bilder="))?.slice(9).split(",").map(Number);
const gl = process.platform === "win32" ? "angle" : "swangle";

const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
console.log(`gebuendelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const browser = await openBrowser("chrome", { browserExecutable: SHELL, chromiumOptions: { gl } });
for (const id of ids) {
  const t1 = Date.now();
  const composition = await selectComposition({ serveUrl, id, puppeteerInstance: browser });
  if (bilder) {
    for (const frame of bilder) await renderStill({ composition, serveUrl, frame, output: path.join(OUT, `${id}-${String(frame).padStart(3, "0")}.jpg`), imageFormat: "jpeg", jpegQuality: 90, puppeteerInstance: browser, timeoutInMilliseconds: 120000 });
  } else {
    await renderMedia({
      composition, serveUrl, codec: "h264", outputLocation: path.join(OUT, `${id}.mp4`), puppeteerInstance: browser, crf: 16, muted: true,
      pixelFormat: "yuv420p", imageFormat: "jpeg", jpegQuality: 95, concurrency: 3, x264Preset: "medium", timeoutInMilliseconds: 120000,
    });
  }
  console.log(`${id}: ${((Date.now() - t1) / 1000).toFixed(0)} s`);
}
await browser.close({ silent: true });
