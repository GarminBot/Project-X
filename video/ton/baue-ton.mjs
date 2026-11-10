// Baut den Ton des Videos: Ereignisse aus src/cues.ts, Musik und Klaenge aus
// ton/synth.js, offline gerendert in Chromium. Ergebnis: public/ton/ton.wav
//   node ton/baue-ton.mjs
// Der Reel (REEL.md): Ereignisse aus src/reel/cues.ts, Arrangement aus
// ton/reel.js, eigenes Tempo. Ergebnis: public/ton/reel.wav
//   node ton/baue-ton.mjs --reel [--spitze=-1.6]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
// Playwright: bei Fynn aus dem Skill-Ordner, sonst die Installation der Umgebung (global)
const { chromium } = (() => {
  try {
    return require("C:/Users/fynnz/.claude/skills/playwright-skill/node_modules/playwright");
  } catch {
    const { execSync } = require("node:child_process");
    return createRequire(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "noop.js"))("playwright");
  }
})();
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const reel = process.argv.includes("--reel");
// Der erste Motocross-Reel (MX.md): eigener Phonk im Raster des Videos -> public/ton/mx-phonk.wav
const mx = process.argv.includes("--mx");
// Reel «Selbstversuch» (SELBSTVERSUCH.md): ruhige Musik im Raster des Bildes -> public/ton/selbstversuch.wav
const sv = process.argv.includes("--selbstversuch");
// Ein Reel «Gleiche Frage» (GLEICHE-FRAGE.md): --gleiche-frage=5 [--ohne-musik]
// --ohne-musik: nur die Klaenge ohne Tonhoehe (Song kommt in Instagram dazu) -> gleiche-frage-5-klaenge.wav
const folge = process.argv.find((a) => a.startsWith("--gleiche-frage="))?.slice(16);
const ohneMusik = process.argv.includes("--ohne-musik");
// --stil=dembow|phonk: ein eigener Song im Trend-Stil (ton/gleiche-frage-stile.js) -> gleiche-frage-5-dembow.wav
// --stil=signatur: ab Folge 1 kein Song, sondern die Ton-Signatur der Serie (ton/gleiche-frage-signatur.js)
const stil = process.argv.find((a) => a.startsWith("--stil="))?.slice(7);
// Die Reels auf -1.6 dBFS Spitze: so liegen sie bei -14 LUFS (REEL.md); nur Klaenge leiser (-4), der Song liegt darueber
const spitze = Number(process.argv.find((a) => a.startsWith("--spitze="))?.slice(9) ?? (ohneMusik ? -4 : reel || folge || mx || sv ? -1.6 : -1.0));

let cues, sekunden, opt, name, ausgleich = 0;
if (folge) {
  const daten = await import(new URL(`../src/gleiche-frage/folge${folge}.ts`, import.meta.url).href);
  const { FPS, BPM } = await import(new URL("../src/gleiche-frage/takt.ts", import.meta.url).href);
  cues = daten.cues();
  sekunden = daten.DAUER / FPS;
  const arrangement = stil ? `gleicheFrage${stil[0].toUpperCase()}${stil.slice(1)}` : "gleicheFrageArrangement";
  opt = { bpm: BPM, arrangement, szenen: daten.SZENEN, schlaege: daten.SCHLAEGE, ohneMusik };
  name = `gleiche-frage-${folge}${stil ? `-${stil}` : ohneMusik ? "-klaenge" : ""}.wav`;
  ausgleich = 0.012;
} else if (mx) {
  const d = await import(new URL("../src/mx/daten.ts", import.meta.url).href);
  cues = [];
  sekunden = d.DAUER / d.FPS;
  opt = { bpm: d.BPM, arrangement: "mxPhonk", erster: d.ERSTER_SCHLAG, drop: d.DROP, phrasen: d.PHRASEN, karten: d.KARTEN.map((k) => k.von), ohneMusik };
  name = ohneMusik ? "mx-klaenge.wav" : "mx-phonk.wav";
  ausgleich = 0.012; // Vorschau der zwei Kompressoren (synth.js speichere)
} else if (sv) {
  const d = await import(new URL("../src/selbstversuch/daten.ts", import.meta.url).href);
  cues = d.cues();
  sekunden = d.DAUER / d.FPS;
  opt = { bpm: d.BPM, arrangement: "selbstversuchRuhig", zeiten: d.T, ohneMusik };
  name = ohneMusik ? "selbstversuch-klaenge.wav" : "selbstversuch.wav";
  ausgleich = 0.012; // Vorschau der zwei Kompressoren (synth.js speichere)
} else if (reel) {
  const { alleReelCues } = await import(new URL("../src/reel/cues.ts", import.meta.url).href);
  const { DAUER, FPS, BPM, SZENEN, SCHLAEGE_GESAMT } = await import(new URL("../src/reel/takt.ts", import.meta.url).href);
  cues = alleReelCues();
  sekunden = DAUER / FPS;
  // Die Szenen kommen aus der Taktkarte des Bildes, nicht aus einer Kopie in ton/reel.js
  opt = { bpm: BPM, arrangement: "reelArrangement", szenen: SZENEN, schlaege: SCHLAEGE_GESAMT };
  name = "reel.wav";
  ausgleich = 0.012; // Vorschau der zwei Kompressoren (synth.js speichere)
} else {
  const { alleCues } = await import(new URL("../src/cues.ts", import.meta.url).href);
  const { DAUER, FPS } = await import(new URL("../src/takt.ts", import.meta.url).href);
  cues = alleCues();
  sekunden = DAUER / FPS;
  opt = undefined;
  name = "ton.wav";
}
const t0 = Date.now();
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ acceptDownloads: true });
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error") console.log("Browser:", m.text()); });
page.on("pageerror", (e) => console.log("Seitenfehler:", String(e)));
await page.setContent("<!doctype html><html><body></body></html>");
await page.addScriptTag({ path: path.join(HIER, "synth.js") });
if (reel) await page.addScriptTag({ path: path.join(HIER, "reel.js") });
if (mx) await page.addScriptTag({ path: path.join(HIER, "mx.js") });
if (sv) await page.addScriptTag({ path: path.join(HIER, "selbstversuch.js") });
if (folge) await page.addScriptTag({ path: path.join(HIER, "gleiche-frage.js") });
if (folge && stil) await page.addScriptTag({ path: path.join(HIER, stil === "signatur" ? "gleiche-frage-signatur.js" : "gleiche-frage-stile.js") });
const werte = await page.evaluate(async ({ cues, sekunden, opt }) => window.baue(cues, sekunden, opt), { cues, sekunden, opt });
console.log(`gerendert: ${werte.sekunden.toFixed(2)} s, Spitze ${werte.peakDb.toFixed(2)} dBFS, RMS ${werte.rmsDb.toFixed(2)} dBFS (${((Date.now() - t0) / 1000).toFixed(1)} s)`);

mkdirSync(path.join(WURZEL, "public", "ton"), { recursive: true });
const ziel = path.join(WURZEL, "public", "ton", name);
const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(([z, a]) => window.speichere(z, "ton.wav", a), [spitze, ausgleich])]);
await download.saveAs(ziel);
const g = 20 * Math.log10(Math.pow(10, spitze / 20) / werte.peak);
console.log(`gespeichert: ${ziel} (Normierung ${g >= 0 ? "+" : ""}${g.toFixed(2)} dB, RMS danach ${(werte.rmsDb + g).toFixed(2)} dBFS)`);
await browser.close();
