// Baut den Ton des Videos: Ereignisse aus src/cues.ts, Musik und Klaenge aus
// ton/synth.js, offline gerendert in Chromium. Ergebnis: public/ton/ton.wav
//   node ton/baue-ton.mjs
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("C:/Users/fynnz/.claude/skills/playwright-skill/node_modules/playwright");
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const { alleCues } = await import(new URL("../src/cues.ts", import.meta.url).href);
const { DAUER, FPS } = await import(new URL("../src/takt.ts", import.meta.url).href);

const cues = alleCues();
const sekunden = DAUER / FPS;
const t0 = Date.now();
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ acceptDownloads: true });
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error") console.log("Browser:", m.text()); });
page.on("pageerror", (e) => console.log("Seitenfehler:", String(e)));
await page.setContent("<!doctype html><html><body></body></html>");
await page.addScriptTag({ path: path.join(HIER, "synth.js") });
const werte = await page.evaluate(async ({ cues, sekunden }) => window.baue(cues, sekunden), { cues, sekunden });
console.log(`gerendert: ${werte.sekunden.toFixed(2)} s, Spitze ${werte.peakDb.toFixed(2)} dBFS, RMS ${werte.rmsDb.toFixed(2)} dBFS (${((Date.now() - t0) / 1000).toFixed(1)} s)`);

mkdirSync(path.join(WURZEL, "public", "ton"), { recursive: true });
const ziel = path.join(WURZEL, "public", "ton", "ton.wav");
const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => window.speichere(-1.0, "ton.wav"))]);
await download.saveAs(ziel);
const g = 20 * Math.log10(Math.pow(10, -1 / 20) / werte.peak);
console.log(`gespeichert: ${ziel} (Normierung ${g >= 0 ? "+" : ""}${g.toFixed(2)} dB, RMS danach ${(werte.rmsDb + g).toFixed(2)} dBFS)`);
await browser.close();
