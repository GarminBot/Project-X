// Abgleich Remotion <-> ffmpeg: rendert Bilder einer Aufnahme ueber OffthreadVideo
// in Originalgroesse, damit man sie mit ffmpeg-Bildern vergleichen kann.
//   node werkzeug/gf-pruefbild.mjs gleiche-frage/f5/b.mp4 <modus> <bild> 27.5 28 29 30
// modus: freeze | sequenz; bild: auf welchem Bild der Pruef-Komposition gerendert wird.
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const SHELL = "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe";
const [datei, modus, bild, ...zeiten] = process.argv.slice(2);
const OUT = path.join(WURZEL, "out", "pruefbild");
mkdirSync(OUT, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
for (const t of zeiten.map(Number)) {
  const inputProps = { datei, t, modus };
  const composition = await selectComposition({ serveUrl, id: "GFPruefbild", browserExecutable: SHELL, inputProps });
  const aus = path.join(OUT, `${path.basename(datei, ".mp4")}-${modus}-${bild}-${t.toFixed(2)}.png`);
  await renderStill({ composition, serveUrl, frame: Number(bild), output: aus, inputProps, imageFormat: "png", browserExecutable: SHELL });
  console.log(aus);
}
