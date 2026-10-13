// Erzeugt das Vorschaubild (1200x630) und die Rasterfassungen des Favicons.
//   node og.mjs
// Das Vorschaubild ist eine HTML-Seite in den Tokens der Website, mit der
// echten Schrift (Google Fonts nur hier beim Erzeugen, nicht beim Besuch),
// per Playwright fotografiert. Die Icons kommen per sharp aus favicon.svg
// (geometrisch, keine Schrift — deshalb reicht das Rastern).
//
// Seit dem 25.09.2026 in Signalrot (Vorlage „B2 · Signalrot"): Zeichen und
// Wortmarke als Pfade — dieselben wie site/components/Wortmarke.tsx, von dort
// gelesen, nicht abgetippt. Dieselbe Bauart wie die Linkvorschau der App
// (web/scripts/vorschaubild.mjs).
import { chromium } from "playwright";
import { writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { SITE, WEB } from "./pfade.mjs";
const require = createRequire(WEB + "/package.json");
const sharp = require("sharp");

/** Die Pfade aus der Komponente — Reihenfolge: Staemme, Punkte, sn, ii, xx. */
const pfade = [...readFileSync(`${SITE}/components/Wortmarke.tsx`, "utf8").matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
if (pfade.length !== 5) throw new Error(`Wortmarke.tsx: ${pfade.length} Pfade statt 5`);
const [stamm, punkte, sn, ii, xx] = pfade;

const html = `<!doctype html>
<html lang="de-CH"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;800&display=block" rel="stylesheet">
<style>
  html, body { margin: 0; }
  body { width: 1200px; height: 630px; background: #faf7f6; color: #1c1414; font-family: "Schibsted Grotesk", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
  .rahmen { box-sizing: border-box; width: 1200px; height: 630px; padding: 60px 80px 64px; display: flex; flex-direction: column; justify-content: space-between; border-top: 10px solid #d92b20; }
  .marke { display: flex; align-items: center; gap: 18px; }
  h1 { margin: 0; max-width: 17ch; font-size: 76px; font-weight: 800; line-height: 1.0; letter-spacing: -0.03em; }
  p { margin: 22px 0 0; max-width: 46ch; font-size: 28px; line-height: 1.35; color: #62585a; }
  .fuss { display: flex; justify-content: space-between; align-items: baseline; font-size: 22px; color: #62585a; }
  .fuss b { color: #1c1414; font-weight: 500; }
</style></head>
<body><div class="rahmen">
  <div class="marke">
    <svg viewBox="0 0 100 100" width="60" height="60"><rect width="100" height="100" rx="22" fill="#d92b20"/><path d="${stamm}" fill="#ffffff"/><path d="${punkte}" fill="#ffffff"/></svg>
    <svg viewBox="50 -1951 5974.1 1981" height="52" width="${((5974.1 * 52) / 1981).toFixed(1)}"><path d="${sn}" fill="#1c1414"/><path d="${ii}" fill="#d92b20" fill-rule="evenodd"/><path d="${xx}" fill="#1c1414" transform="translate(187.5 0)"/></svg>
  </div>
  <div>
    <h1>Ein Trainingsplan, der weiss, was gestern war.</h1>
    <p>Uhr, Kalender und Training in einem Plan, der sich anpasst — nach sportwissenschaftlichen Regeln, nicht nach Gefühl.</p>
  </div>
  <div class="fuss"><b>sniixx.com</b><span>Laufsport, Rad, Triathlon, Hyrox, Fussball und mehr · Schweiz</span></div>
</div></body></html>`;
writeFileSync(new URL("./og.html", import.meta.url), html);

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.goto(new URL("./og.html", import.meta.url).href, { waitUntil: "networkidle" });
await p.evaluate(() => document.fonts.ready);
if (!(await p.evaluate(() => document.fonts.check('800 76px "Schibsted Grotesk"')))) {
  await b.close();
  throw new Error("Schibsted Grotesk nicht geladen — ohne Netz entstuende das Bild in der Ersatzschrift");
}
await p.waitForTimeout(300);
const png = await p.screenshot({ type: "png" });
await b.close();
const og = await sharp(png).png({ compressionLevel: 9, palette: true }).toFile(`${SITE}/public/og.png`);
console.log(`og.png ${og.width}x${og.height} ${Math.round(og.size / 1024)} KB`);

const svg = readFileSync(`${SITE}/public/favicon.svg`);
// favicon-32: die Kachel mit Eckradius, wie sie im Tab steht.
const r32 = await sharp(svg, { density: 384 }).resize(32, 32).png().toFile(`${SITE}/public/favicon-32.png`);
console.log(`favicon-32.png ${r32.width}x${r32.height} ${r32.size} B`);
// apple-touch-icon: iOS rundet selbst und legt Durchsichtiges auf Schwarz —
// deshalb die volle Kachel ohne Eckradius, auf Signalrot geflacht (wie
// app/apple-icon.png der App aus web/scripts/marke.mjs).
const voll = Buffer.from(svg.toString("utf8").replace(/<rect width="100" height="100" rx="[\d.]+"/, '<rect width="100" height="100" rx="0"'), "utf8");
const r180 = await sharp(voll, { density: 384 }).resize(180, 180).flatten({ background: "#d92b20" }).removeAlpha().png().toFile(`${SITE}/public/apple-touch-icon.png`);
console.log(`apple-touch-icon.png ${r180.width}x${r180.height} ${r180.size} B`);
