// Erzeugt das Vorschaubild (1200x630) und die Rasterfassungen des Favicons.
//   node og.mjs
// Das Vorschaubild ist eine HTML-Seite in den Tokens der Website, mit der
// echten Schrift (Google Fonts nur hier beim Erzeugen, nicht beim Besuch),
// per Playwright fotografiert. Die Icons kommen per sharp aus favicon.svg
// (geometrisch, keine Schrift — deshalb reicht das Rastern).
import { chromium } from "playwright";
import { writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { SITE, WEB } from "./pfade.mjs";
const require = createRequire(WEB + "/package.json");
const sharp = require("sharp");

const html = `<!doctype html>
<html lang="de-CH"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;800&display=block" rel="stylesheet">
<style>
  html, body { margin: 0; }
  body { width: 1200px; height: 630px; background: #ffffff; color: #121615; font-family: "Schibsted Grotesk", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
  .rahmen { box-sizing: border-box; width: 1200px; height: 630px; padding: 64px 80px; display: flex; flex-direction: column; justify-content: space-between; border-top: 10px solid #1e5c3f; }
  .marke { font-size: 40px; font-weight: 800; letter-spacing: -0.045em; line-height: 1; }
  .marke i { font-style: normal; color: #1e5c3f; }
  h1 { margin: 0; max-width: 17ch; font-size: 76px; font-weight: 800; line-height: 1.0; letter-spacing: -0.03em; }
  p { margin: 22px 0 0; max-width: 46ch; font-size: 28px; line-height: 1.35; color: #505854; }
  .fuss { display: flex; justify-content: space-between; align-items: baseline; font-size: 22px; color: #505854; }
  .fuss b { color: #121615; font-weight: 500; }
</style></head>
<body><div class="rahmen">
  <div class="marke">sn<i>ii</i>xx</div>
  <div>
    <h1>Ein Trainingsplan, der weiss, was gestern war.</h1>
    <p>Uhr, Kalender und Training in einem Plan, der sich anpasst — nach Regeln, die du nachlesen kannst.</p>
  </div>
  <div class="fuss"><b>sniixx.com</b><span>Laufsport, Rad, Triathlon, Hyrox, Fussball und mehr · Schweiz</span></div>
</div></body></html>`;
writeFileSync(new URL("./og.html", import.meta.url), html);

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.goto(new URL("./og.html", import.meta.url).href, { waitUntil: "networkidle" });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(300);
const png = await p.screenshot({ type: "png" });
await b.close();
const og = await sharp(png).png({ compressionLevel: 9, palette: true }).toFile(`${SITE}/public/og.png`);
console.log(`og.png ${og.width}x${og.height} ${Math.round(og.size / 1024)} KB`);

const svg = readFileSync(`${SITE}/public/favicon.svg`);
for (const [name, px] of [["apple-touch-icon.png", 180], ["favicon-32.png", 32]]) {
  const r = await sharp(svg, { density: 384 }).resize(px, px).png().toFile(`${SITE}/public/${name}`);
  console.log(`${name} ${r.width}x${r.height} ${r.size} B`);
}
