// Die Produkt-Anzeige (ANZEIGE.md): Bild rendern, der Ton kommt mit ton/anzeige-mischen.mjs dazu.
//   node werkzeug/anzeige.mjs LebenHoch                       → out/anzeige/<name>.mp4 (stumm, CRF 17)
//   node werkzeug/anzeige.mjs LebenHoch --bilder=0,75,140     → out/anzeige/<name>-<bild>.jpg
// Gebündelt wird nur, wenn sich eine Quelle geändert hat, und nur mit den eigenen Dateien aus public/
// (public/ ganz zu kopieren dauerte auf diesem Rechner eineinhalb Minuten).
import { execFileSync } from "node:child_process";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WURZEL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(WURZEL, "out", "anzeige");
mkdirSync(OUT, { recursive: true });
const BROWSER = path.join(process.env.LOCALAPPDATA ?? "", "ms-playwright");
const SHELL = [process.env.CHROME_SHELL, "/opt/pw-browsers/chromium_headless_shell", ...(existsSync(BROWSER) ? readdirSync(BROWSER).filter((d) => d.startsWith("chromium_headless_shell-")).map((d) => path.join(BROWSER, d, "chrome-headless-shell-win64", "chrome-headless-shell.exe")) : [])].find((p) => p && existsSync(p));
const args = process.argv.slice(2);
const ids = args.filter((a) => !a.startsWith("--"));
const bilder = args.find((a) => a.startsWith("--bilder="))?.slice(9).split(",").map(Number);
const TEILE = path.join(OUT, "teile");
const gleichzeitig = Number(args.find((a) => a.startsWith("--gleichzeitig="))?.slice(15) ?? 3);
const gl = process.platform === "win32" ? "angle" : "swangle";

const t0 = Date.now();
const oeffentlich = path.join(OUT, "public"), paket = path.join(OUT, "paket"), marke = path.join(OUT, "stand.json");
const dateien = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)) : []);
const quellen = [...["anzeige", "bausteine"].flatMap((d) => dateien(path.join(WURZEL, "src", d))), ...["marke.ts", "schrift.ts"].map((f) => path.join(WURZEL, "src", f)), ...["logo", "fonts", "anzeige"].flatMap((d) => dateien(path.join(WURZEL, "public", d)))];
const stand = JSON.stringify(quellen.map((q) => [path.relative(WURZEL, q), statSync(q).mtimeMs, statSync(q).size]));
if (!existsSync(path.join(paket, "index.html")) || !existsSync(marke) || readFileSync(marke, "utf8") !== stand) {
  for (const d of [oeffentlich, paket, TEILE]) rmSync(d, { recursive: true, force: true });
  for (const d of ["logo", "fonts", "anzeige"]) if (existsSync(path.join(WURZEL, "public", d))) cpSync(path.join(WURZEL, "public", d), path.join(oeffentlich, d), { recursive: true });
  await bundle({ entryPoint: path.join(WURZEL, "src", "anzeige", "index.tsx"), publicDir: oeffentlich, outDir: paket });
  writeFileSync(marke, stand);
  console.log(`gebündelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
const serveUrl = paket;
const browser = await openBrowser("chrome", { browserExecutable: SHELL, chromiumOptions: { gl } });
for (const id of ids) {
  const t1 = Date.now();
  const composition = await selectComposition({ serveUrl, id, puppeteerInstance: browser });
  if (bilder) {
    for (const frame of bilder) await renderStill({ composition, serveUrl, frame, output: path.join(OUT, `${id}-${String(frame).padStart(3, "0")}.jpg`), imageFormat: "jpeg", jpegQuality: 88, puppeteerInstance: browser, timeoutInMilliseconds: 60000 });
  } else {
    // Ab Bild 150 unterscheiden sich die zwei Einstiege nicht mehr: der Rest wird je Format einmal gerechnet und angehängt.
    const format = id.replace(/^(Leben|Montag)/, "");
    const teile = [[`${id}-anfang.mp4`, 0, 149], [`${format}-rest.mp4`, 150, composition.durationInFrames - 1]];
    for (const [name, von, bis] of teile) if (!existsSync(path.join(TEILE, name))) await renderMedia({
      composition, serveUrl, codec: "h264", outputLocation: path.join(TEILE, name), frameRange: [von, bis], puppeteerInstance: browser, crf: 17, muted: true,
      pixelFormat: "yuv420p", imageFormat: "jpeg", jpegQuality: 95, concurrency: gleichzeitig, x264Preset: "medium", colorSpace: "bt709", timeoutInMilliseconds: 120000,
    });
    const liste = path.join(TEILE, `${id}.txt`);
    writeFileSync(liste, teile.map(([name]) => `file '${path.join(TEILE, name).replaceAll("\\", "/")}'`).join("\n"));
    execFileSync(process.env.FFMPEG ?? "ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", liste, "-c", "copy", path.join(OUT, `${id}.mp4`)]);
  }
  console.log(`${id}: ${((Date.now() - t1) / 1000).toFixed(0)} s`);
}
// Das Schliessen des Browsers hing auf Windows, darum höchstens drei Sekunden warten
await Promise.race([browser.close({ silent: true }), new Promise((r) => setTimeout(r, 3000))]);
process.exit(0);
