// Erzeugt die Linkvorschau der App (app/opengraph-image.png, 1200x630).
//
// Bis zum 25.09.2026 lag dort eine Kopie des Website-Bilds (site/public/og.png,
// Moos-Grün). Seit Signalrot hat die App ihr eigenes: Zeichen und Wortmarke
// als Pfade (dieselben wie components/Zeichen.tsx und Wortmarke.tsx), die
// Schlagzeile in Schibsted Grotesk 800 — die Schrift kommt NUR hier beim
// Erzeugen von Google Fonts, nicht beim Besuch. Die Website folgt in der
// zweiten Runde mit ihrem eigenen Werkzeug (site/werkzeug/bilder/og.mjs).
//
// Braucht Playwright (Chromium), das nicht zu den Abhängigkeiten der App
// gehört. Aufruf aus web/, mit einem Playwright aus einem anderen Ordner:
//   NODE_PATH=<ordner>/node_modules node scripts/vorschaubild.mjs
import { writeFileSync, readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import sharp from "sharp";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("Playwright fehlt. NODE_PATH auf ein node_modules mit playwright setzen (siehe Kopf).");
  process.exit(1);
}

/** Die Pfade aus den Komponenten — nicht abgetippt, sondern gelesen. */
function pfade(datei) {
  const t = readFileSync(path.resolve(datei), "utf8");
  return [...t.matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
}
const [stamm, punkte] = pfade("components/Zeichen.tsx");
const [sn, ii, xx] = pfade("components/Wortmarke.tsx");
if (!stamm || !punkte || !sn || !ii || !xx) throw new Error("Pfade in Zeichen.tsx/Wortmarke.tsx nicht gefunden");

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

const ordner = mkdtempSync(path.join(tmpdir(), "sniixx-og-"));
const datei = path.join(ordner, "og.html");
writeFileSync(datei, html);

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.goto(pathToFileURL(datei).href, { waitUntil: "networkidle" });
await p.evaluate(() => document.fonts.ready);
const geladen = await p.evaluate(() => document.fonts.check('800 76px "Schibsted Grotesk"'));
if (!geladen) {
  await b.close();
  throw new Error("Schibsted Grotesk nicht geladen — ohne Netz entstuende das Bild in der Ersatzschrift");
}
await p.waitForTimeout(300);
const png = await p.screenshot({ type: "png" });
await b.close();
const og = await sharp(png).png({ compressionLevel: 9, palette: true }).toFile(path.resolve("app/opengraph-image.png"));
console.log(`app/opengraph-image.png ${og.width}x${og.height} ${Math.round(og.size / 1024)} KB`);
