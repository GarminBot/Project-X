// Etiketten mit dem Sniixx-Logo für den Bogen Avery Zweckform J4785
// (selbstklebende Namens-Etiketten für Textil, 80 × 50 mm, 10 je Bogen A4, Inkjet).
//
//   cd druck && npm install               einmal (wie für die Flyer)
//   node etiketten.mjs                    Druckdatei, Probe und Vorschau
//   node etiketten.mjs --versatz 1,-0.5   alles 1 mm nach rechts und 0,5 mm nach oben,
//                                         wenn der Probedruck einen Versatz zeigt
//   CHROMIUM=/pfad/zu/chrome node etiketten.mjs
//                                         ein anderer Chromium als der von Playwright
//
// Schreibt nach ausgabe/ (nicht im Repo):
//   sniixx-etiketten-j4785.pdf            Druckdatei: eine Seite A4, auf jeder Etikette das Logo
//   sniixx-etiketten-j4785-probe.pdf      dasselbe mit den Umrissen der Etiketten: auf
//                                         Normalpapier drucken, auf den Bogen legen und gegen
//                                         das Licht halten
//   etiketten-vorschau.png                die Probe als Bild, 150 dpi
//
// DER BOGEN — Masse aus der gLabels-Vorlage «Avery L4785» (avery-iso-templates.xml,
// Paket glabels-data 3.4.1); J4785 ist dieselbe Etikette für Inkjet. Am 05.12.2026
// auf einem Foto des J4785-Bogens nachgemessen, an den Stanzlinien je Reihe:
// Reihenabstand 4,8 bis 5,1 mm, Spaltenabstand 14,5 bis 14,8 mm, Rand oben 12 bis
// 13 mm, links 17,6 mm. Das Foto zeigt einen gewölbten Bogen, also gilt ±1 mm.
//   A4, 2 Spalten × 5 Reihen, Etikette 80 × 50 mm mit 4 mm Eckradius,
//   die erste 18 mm von links und 13 mm von oben, Raster 95 mm × 55 mm.
//
// DRUCKEN: Grösse 100 % («Tatsächliche Grösse»), nie «An Seite anpassen», sonst
// rutschen die unteren Reihen weg. Nur Einzelblatteinzug (steht auf dem Bogen).
//
// PRÜFUNGEN — ein Fehler bricht ab, und es entsteht kein PDF:
//   - Logo und Zeichen aus site/components/Wortmarke.tsx, Farben und Verhältnis
//     von Zeichen, Abstand und Wortmarke aus flyer-a5/flyer.css (wie auf den Flyern)
//   - jede Etikette liegt am Platz des Bogens (auf 0,05 mm), jedes Logo mittig
//     darin und mindestens RAND_MM von ihrem Rand
//   - die Schrift der Probe ist geladen (nur die Probe trägt Text)
//   - jedes PDF hat eine Seite A4, kein Rasterbild (das Logo bleibt Vektor) und
//     keine Type-3-Schrift

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const DRUCK = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(DRUCK, "..", "site");
const AUSGABE = path.join(DRUCK, "ausgabe");
const lies = (datei) => readFileSync(datei, "utf8");

const args = process.argv.slice(2);
const wert = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

// ── 1. Der Bogen ─────────────────────────────────────────────────────────

const BOGEN = { breite: 210, hoehe: 297 }; // A4
const ETIKETTE = { breite: 80, hoehe: 50, radius: 4 };
const RASTER = { spalten: 2, reihen: 5, links: 18, oben: 13, schrittX: 95, schrittY: 55 };
// So weit bleibt das Logo innerhalb der Etikette: ein Tintenstrahldrucker zieht
// den Bogen leicht versetzt ein (1 bis 2 mm), und das Logo soll trotzdem ganz
// auf dem Stoff stehen.
const RAND_MM = 5;
const LOGO_BREITE_MM = 58;
const VORSCHAU_DPI = 150;

const versatzTeile = (wert("versatz") ?? "0,0").split(",").map(Number);
const [VX, VY] = versatzTeile;
if (versatzTeile.length !== 2 || !versatzTeile.every((v) => Number.isFinite(v) && Math.abs(v) <= 5)) {
  throw new Error("--versatz x,y in mm, je höchstens 5: x nach rechts, y nach unten (z.B. --versatz 1,-0.5)");
}

const randRechts = BOGEN.breite - (RASTER.links + (RASTER.spalten - 1) * RASTER.schrittX + ETIKETTE.breite);
const randUnten = BOGEN.hoehe - (RASTER.oben + (RASTER.reihen - 1) * RASTER.schrittY + ETIKETTE.hoehe);
if (randRechts < 0 || randUnten < 0) throw new Error(`Das Raster passt nicht auf A4 (Rand rechts ${randRechts} mm, unten ${randUnten} mm)`);

const ETIKETTEN = [];
for (let reihe = 0; reihe < RASTER.reihen; reihe++) {
  for (let spalte = 0; spalte < RASTER.spalten; spalte++) {
    ETIKETTEN.push({ x: RASTER.links + spalte * RASTER.schrittX + VX, y: RASTER.oben + reihe * RASTER.schrittY + VY });
  }
}

// ── 2. Logo und Farben — dieselben Zeichnungen wie Website, App und Flyer ──

// Gelesen wie in render.mjs: fünf Pfade (zwei fürs Zeichen, drei für die Wortmarke).
const wortmarkeTsx = lies(path.join(SITE, "components/Wortmarke.tsx"));
const pfade = [...wortmarkeTsx.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]);
const viewBoxen = [...wortmarkeTsx.matchAll(/viewBox="([^"]+)"/g)].map((m) => m[1]);
const verschiebung = /transform="translate\(([^)]+)\)"/.exec(wortmarkeTsx)?.[1];
const kachelRadius = /rx="([\d.]+)"/.exec(wortmarkeTsx)?.[1];
if (pfade.length !== 5 || viewBoxen.length !== 2 || !verschiebung || !kachelRadius) {
  throw new Error(`site/components/Wortmarke.tsx: erwartet 5 Pfade, 2 viewBox, translate und rx — gefunden ${pfade.length}/${viewBoxen.length}`);
}
const [STAEMME, PUNKTE, SN, II, XX] = pfade;
const [, , vbBreite, vbHoehe] = viewBoxen[1].split(/\s+/).map(Number);

// Farben und das Verhältnis Zeichen : Abstand : Wortmarke wie auf den Flyern.
const flyerCss = lies(path.join(DRUCK, "flyer-a5/flyer.css"));
function ausCss(muster, was) {
  const m = muster.exec(flyerCss);
  if (!m) throw new Error(`flyer-a5/flyer.css: ${was} nicht gefunden — umbenannt?`);
  return m[1];
}
const SIGNALROT = ausCss(/--signalrot:\s*(#[0-9a-f]{6})/i, "--signalrot");
const TINTE = ausCss(/--tinte:\s*(#[0-9a-f]{6})/i, "--tinte");
const GRAU = ausCss(/--grau:\s*(#[0-9a-f]{6})/i, "--grau");
const flyerZeichen = Number(ausCss(/^\.logo \.zeichen\s*\{[^}]*?width:\s*([\d.]+)mm/m, ".logo .zeichen { width }"));
const flyerWortmarke = Number(ausCss(/^\.logo \.wortmarke\s*\{[^}]*?height:\s*([\d.]+)mm/m, ".logo .wortmarke { height }"));
const flyerAbstand = Number(ausCss(/^\.logo\s*\{[^}]*?gap:\s*([\d.]+)mm/m, ".logo { gap }"));

const faktor = LOGO_BREITE_MM / (flyerZeichen + flyerAbstand + (flyerWortmarke * vbBreite) / vbHoehe);
const LOGO = {
  zeichen: flyerZeichen * faktor,
  abstand: flyerAbstand * faktor,
  wortmarkeHoehe: flyerWortmarke * faktor,
  wortmarkeBreite: (flyerWortmarke * faktor * vbBreite) / vbHoehe,
};

const ZEICHEN =
  `<svg class="zeichen" viewBox="${viewBoxen[0]}" aria-hidden="true"><rect width="100" height="100" rx="${kachelRadius}" fill="${SIGNALROT}"/>` +
  `<path d="${STAEMME}" fill="#ffffff"/><path d="${PUNKTE}" fill="#ffffff"/></svg>`;
const WORTMARKE =
  `<svg class="wortmarke" viewBox="${viewBoxen[1]}" role="img" aria-label="Sniixx">` +
  `<path fill="currentColor" d="${SN}"/><path fill="${SIGNALROT}" fill-rule="evenodd" d="${II}"/>` +
  `<path fill="currentColor" transform="translate(${verschiebung})" d="${XX}"/></svg>`;

// ── 3. Die Seite ─────────────────────────────────────────────────────────

const mm = (v) => `${Math.round(v * 1000) / 1000}mm`;
const SCHRIFT = pathToFileURL(path.join(DRUCK, "schriften/schibsted-400.ttf")).href;

function seite({ probe }) {
  const logo = `<div class="logo">${ZEICHEN}${WORTMARKE}</div>`;
  const etiketten = ETIKETTEN.map(
    (e, i) => `<div class="etikett" data-nr="${i + 1}" style="left:${mm(e.x)};top:${mm(e.y)}">${logo}</div>`,
  ).join("\n");
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Sniixx · Etiketten J4785${probe ? " · Probe" : ""}</title>
<style>
${probe ? `@font-face { font-family: "Schibsted"; src: url("${SCHRIFT}") format("truetype"); font-weight: 400; font-style: normal; }` : ""}
@page { size: ${BOGEN.breite}mm ${BOGEN.hoehe}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #ffffff; }
.bogen { position: relative; width: ${BOGEN.breite}mm; height: ${BOGEN.hoehe}mm; overflow: hidden; }
.etikett {
  position: absolute;
  width: ${ETIKETTE.breite}mm;
  height: ${ETIKETTE.hoehe}mm;
  border-radius: ${ETIKETTE.radius}mm;
  display: flex;
  align-items: center;
  justify-content: center;
}
/* Nur die Probe: der Umriss liegt innen (border-box), die Etikette bleibt 80 × 50 mm. */
.probe .etikett { border: 0.2mm solid #8c8c8c; }
.logo { display: flex; align-items: center; gap: ${mm(LOGO.abstand)}; }
.zeichen { display: block; flex-shrink: 0; width: ${mm(LOGO.zeichen)}; height: ${mm(LOGO.zeichen)}; }
.wortmarke { display: block; flex-shrink: 0; width: ${mm(LOGO.wortmarkeBreite)}; height: ${mm(LOGO.wortmarkeHoehe)}; color: ${TINTE}; }
.hinweis {
  position: absolute;
  left: ${RASTER.links}mm;
  top: 5mm;
  margin: 0;
  font: 400 8pt/1.2 "Schibsted", sans-serif;
  color: ${GRAU};
  white-space: nowrap;
}
</style>
</head>
<body>
<div class="bogen${probe ? " probe" : ""}">
${probe ? `<p class="hinweis">Probe · auf Normalpapier mit 100 % drucken, auf den Etikettenbogen legen und gegen das Licht halten</p>` : ""}
${etiketten}
</div>
</body>
</html>
`;
}

// ── 4. Prüfen und rendern ────────────────────────────────────────────────

function pdfPruefen(puffer) {
  const text = puffer.toString("latin1");
  return {
    seiten: text.match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0,
    formate: [...text.matchAll(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [
      ((Number(m[3]) - Number(m[1])) * 25.4) / 72,
      ((Number(m[4]) - Number(m[2])) * 25.4) / 72,
    ]),
    bilder: text.match(/\/Subtype\s*\/Image/g)?.length ?? 0,
    type3: text.match(/\/Subtype\s*\/Type3/g)?.length ?? 0,
  };
}

const fehler = [];
const nah = (a, b, toleranz = 0.05) => Math.abs(a - b) <= toleranz;

mkdirSync(AUSGABE, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const kontext = await browser.newContext({
  viewport: { width: Math.ceil((BOGEN.breite * 96) / 25.4), height: Math.ceil((BOGEN.hoehe * 96) / 25.4) },
  deviceScaleFactor: VORSCHAU_DPI / 96,
});
const ergebnisse = [];

for (const probe of [false, true]) {
  const name = probe ? "sniixx-etiketten-j4785-probe" : "sniixx-etiketten-j4785";
  const vorher = fehler.length;
  const htmlPfad = path.join(AUSGABE, `${name}.html`);
  writeFileSync(htmlPfad, seite({ probe }));
  const page = await kontext.newPage();
  await page.goto(pathToFileURL(htmlPfad).href);
  await page.evaluate(() => document.fonts.ready);

  if (probe) {
    const geladen = await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/"/g, "") === "Schibsted" && f.status === "loaded"));
    if (!geladen) fehler.push(`${name}: Schrift schriften/schibsted-400.ttf nicht geladen — der Hinweis stünde in der Ersatzschrift`);
  }

  const messung = await page.evaluate(() => {
    const px = 25.4 / 96;
    const kasten = (el) => {
      const b = el.getBoundingClientRect();
      return { x: b.left * px, y: b.top * px, b: b.width * px, h: b.height * px };
    };
    return [...document.querySelectorAll(".etikett")].map((e) => ({
      etikett: kasten(e),
      logo: kasten(e.querySelector(".logo")),
      wortmarke: kasten(e.querySelector(".wortmarke")),
    }));
  });
  if (messung.length !== ETIKETTEN.length) fehler.push(`${name}: ${messung.length} Etiketten statt ${ETIKETTEN.length}`);
  messung.forEach(({ etikett: e, logo: l, wortmarke: w }, i) => {
    const soll = ETIKETTEN[i];
    const nr = `${name}, Etikette ${i + 1}`;
    if (!nah(e.x, soll.x) || !nah(e.y, soll.y) || !nah(e.b, ETIKETTE.breite) || !nah(e.h, ETIKETTE.hoehe)) {
      fehler.push(`${nr}: liegt bei ${e.x.toFixed(2)}/${e.y.toFixed(2)} mm, ${e.b.toFixed(2)} × ${e.h.toFixed(2)} mm — Bogen verlangt ${soll.x}/${soll.y} mm, ${ETIKETTE.breite} × ${ETIKETTE.hoehe} mm`);
    }
    const raender = [l.x - e.x, e.x + e.b - (l.x + l.b), l.y - e.y, e.y + e.h - (l.y + l.h)];
    if (Math.min(...raender) < RAND_MM) fehler.push(`${nr}: Logo nur ${Math.min(...raender).toFixed(2)} mm vom Rand (mindestens ${RAND_MM} mm)`);
    if (!nah(l.x + l.b / 2, e.x + e.b / 2) || !nah(l.y + l.h / 2, e.y + e.h / 2)) fehler.push(`${nr}: Logo nicht mittig`);
    if (!nah(w.b, LOGO.wortmarkeBreite) || !nah(w.h, LOGO.wortmarkeHoehe)) {
      fehler.push(`${nr}: Wortmarke ${w.b.toFixed(2)} × ${w.h.toFixed(2)} mm statt ${LOGO.wortmarkeBreite.toFixed(2)} × ${LOGO.wortmarkeHoehe.toFixed(2)} mm`);
    }
  });

  const pdf = await page.pdf({ width: `${BOGEN.breite}mm`, height: `${BOGEN.hoehe}mm`, printBackground: true, preferCSSPageSize: true });
  const p = pdfPruefen(pdf);
  if (p.seiten !== 1) fehler.push(`${name}: PDF hat ${p.seiten} Seiten statt 1`);
  for (const [b, h] of p.formate) {
    if (!nah(b, BOGEN.breite, 0.3) || !nah(h, BOGEN.hoehe, 0.3)) fehler.push(`${name}: PDF-Seite ${b.toFixed(1)} × ${h.toFixed(1)} mm statt A4`);
  }
  if (p.bilder > 0) fehler.push(`${name}: ${p.bilder} Rasterbild(er) im PDF — das Logo soll Vektor bleiben`);
  if (p.type3 > 0) fehler.push(`${name}: ${p.type3} Type-3-Schrift(en) im PDF`);

  if (fehler.length === vorher) {
    const pdfPfad = path.join(AUSGABE, `${name}.pdf`);
    writeFileSync(pdfPfad, pdf);
    ergebnisse.push(`${path.relative(DRUCK, pdfPfad)} (${Math.round(pdf.length / 1024)} KB)`);
    if (probe) {
      const bild = path.join(AUSGABE, "etiketten-vorschau.png");
      await page.screenshot({ path: bild, clip: { x: 0, y: 0, width: (BOGEN.breite * 96) / 25.4, height: (BOGEN.hoehe * 96) / 25.4 } });
      ergebnisse.push(path.relative(DRUCK, bild));
    }
  }
  await page.close();
}
await browser.close();

if (fehler.length) {
  console.error(`\n${fehler.length} Fehler — kein PDF für die betroffene Seite:\n- ${fehler.join("\n- ")}`);
  process.exit(1);
}

const f2 = (v) => v.toFixed(1).replace(".", ",");
console.log(`Avery Zweckform J4785: ${ETIKETTEN.length} Etiketten ${ETIKETTE.breite} × ${ETIKETTE.hoehe} mm, erste bei ${f2(RASTER.links + VX)}/${f2(RASTER.oben + VY)} mm, Raster ${RASTER.schrittX} × ${RASTER.schrittY} mm${VX || VY ? ` (Versatz ${f2(VX)}/${f2(VY)} mm)` : ""}`);
console.log(`Logo ${f2(LOGO_BREITE_MM)} × ${f2(Math.max(LOGO.zeichen, LOGO.wortmarkeHoehe))} mm, mittig, Zeichen ${f2(LOGO.zeichen)} mm, Wortmarke ${f2(LOGO.wortmarkeHoehe)} mm hoch`);
for (const e of ergebnisse) console.log(`  ${e}`);
console.log("Drucken mit 100 % («Tatsächliche Grösse»), nicht «An Seite anpassen».");
