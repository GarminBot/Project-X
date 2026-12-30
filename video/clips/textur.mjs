// Schrift als weisse PNGs auf durchsichtigem Grund (texte.json, Feld «schrift») nach <arbeit>/schrift
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ARBEIT, HIER, chromium } from "./browser.mjs";

const TTF = path.join(HIER, "../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2");
const css = `@font-face{font-family:BC;font-weight:700;src:url(data:font/woff2;base64,${readFileSync(TTF).toString("base64")}) format('woff2')}`;
const { schrift } = JSON.parse(readFileSync(path.join(HIER, "texte.json"), "utf8"));
const ziel = path.join(ARBEIT, "schrift");
mkdirSync(ziel, { recursive: true });
const b = await chromium.launch();
await Promise.all(schrift.map(async ({ name, text, sperrung = 0, wortabstand = 0 }) => {
  const p = await b.newPage({ viewport: { width: 9000, height: 1200 } });
  await p.setContent(`<style>${css}*{margin:0}body{background:transparent}#t{display:inline-block;padding:120px 0;font-family:BC;color:#fff;font-weight:700;font-size:600px;line-height:.95;letter-spacing:${sperrung}em;word-spacing:${wortabstand}em;white-space:pre;font-feature-settings:"kern"}</style><div id=t></div>`);
  await p.evaluate((t) => { document.getElementById("t").textContent = t; return document.fonts.load("700 600px BC").then(() => document.fonts.ready); }, text);
  await p.locator("#t").screenshot({ path: path.join(ziel, `${name}.png`), omitBackground: true });
  await p.close();
}));
await b.close();
console.log(`${schrift.length} Schriftbilder`);
