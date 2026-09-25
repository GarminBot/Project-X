// Erzeugt alle Raster-Fassungen des Sniixx-Zeichens aus public/marke/sniixx.svg.
//
// Anlass: Partner-Antraege (COROS verlangt 144/102/120/300 px) und die
// App-Icons fuer die installierbare Web-App (Manifest, iOS-Home-Bildschirm,
// Favicon). Die SVG ist die einzige Quelle — eine Groesse nachzureichen ist
// ein Eintrag in GROESSEN, kein neues Bild. Seit dem 24.09.2026 ist das
// Zeichen das ii der Website (vorher ein S), seit dem 25.09.2026 in Signalrot
// und der Form „Schräg". Die App ist zuerst umgestellt; Website
// (site/public/favicon.svg) und Sync-App (ios-sync/assets/icon.png) folgen in
// einer zweiten Runde — tests/marke.test.mjs fuehrt beide bis dahin als
// „todo". Wer dieses Skript vorher laufen laesst, schreibt das iOS-Icon schon
// mit; das wirkt erst mit dem naechsten Build der Sync-App.
//
// ── ZWEI FASSUNGEN, WEIL DIE PLATTFORMEN VERSCHIEDEN RUNDEN ─────────────
//
// Die SVG ist eine Kachel MIT Eckradius und durchsichtigen Ecken. Das ist
// richtig fuer Browser-Tab, Windows-Taskleiste und den Manifest-Zweck "any":
// dort wird das Bild so gezeigt, wie es ist.
//
// iOS (apple-touch-icon) und Android (Manifest-Zweck "maskable") runden das
// Icon SELBST — und erwarten deshalb ein Bild, das bis in die Ecken gefuellt
// ist. Die durchsichtigen Ecken der Kachel wuerden auf dem iPhone SCHWARZ
// (Safari legt Transparenz auf schwarz), auf Android bliebe ein sichtbarer
// Rand zwischen unserer Rundung und der des Systems. Deshalb die "voll"-
// Fassung: dieselbe Zeichnung, aber ohne Eckradius. Die Ecken der beiden i
// liegen hoechstens 38.2 % der Kantenlaenge von der Mitte entfernt (der Punkt
// des rechten i oben rechts, 73.64/20 in der 100er-Zeichnung) und damit im
// Kreis von 40 %, den Android fuer maskable freihaelt.
//
// Aufruf: npm run marke   (aus web/)
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const GROESSEN = [102, 120, 144, 192, 300, 512, 1024];
const quelle = path.resolve("public/marke/sniixx.svg");
const ziel = path.resolve("public/marke");
const app = path.resolve("app");

const svg = await readFile(quelle);
const svgText = svg.toString("utf8");
await mkdir(ziel, { recursive: true });

// Die Kachel ist das erste Rechteck ueber die ganze Flaeche. Ihr Eckradius
// macht den Unterschied zwischen den beiden Fassungen, ihre Farbe ist der
// Grund, auf den das iOS-Icon geflacht wird.
const KACHEL = /<rect width="(\d+)" height="\1" rx="([\d.]+)" fill="(#[0-9a-f]{6})"\/>/i;
const kachel = svgText.match(KACHEL);
if (!kachel) {
  // Wer die Kachel in der SVG anders schreibt, muss das Muster hier mitziehen —
  // sonst entstuende die "volle" Fassung still MIT Ecken, und das iPhone
  // zeigte schwarze Ecken. Lieber laut scheitern.
  throw new Error("sniixx.svg: Kachel <rect width=… height=… rx=… fill=…/> nicht gefunden — scripts/marke.mjs anpassen");
}
const [kachelZeile, kante, , KACHEL_FARBE] = kachel;

// density hebt die Raster-Aufloesung der SVG auf die Zielgroesse, damit die
// Kanten nicht aus einem kleineren Bild hochskaliert werden. Die SVG hat
// keine Breite, ihre Eigengroesse ist die Kantenlaenge der Kachel (72 dpi).
const dichte = (px) => Math.max(72, Math.ceil((72 * px) / Number(kante)));

async function png(quelleSvg, px) {
  return sharp(quelleSvg, { density: dichte(px) })
    .resize(px, px, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** Bis in die Ecken gefuellt und OHNE Alphakanal — fuer alles, was selbst rundet. */
async function flach(quelleSvg, px) {
  return sharp(quelleSvg, { density: dichte(px) })
    .resize(px, px)
    .flatten({ background: KACHEL_FARBE })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function schreibe(pfad, puffer) {
  await writeFile(pfad, puffer);
  const m = await sharp(puffer).metadata();
  console.log(`${path.relative(process.cwd(), pfad)} ${m.width}x${m.height}${m.hasAlpha ? " alpha" : ""}`);
}

// ── Kachel mit Eckradius: Manifest "any", Tab, Partner-Antraege ──────────
for (const px of GROESSEN) {
  await schreibe(path.join(ziel, `sniixx-${px}.png`), await png(svg, px));
}
// app/icon.png wird von Next als <link rel="icon"> eingebunden (Dateikonvention).
await schreibe(path.join(app, "icon.png"), await png(svg, 192));

// ── Volle Kachel ohne Eckradius: iOS und Android runden selbst ───────────
const voll = Buffer.from(svgText.replace(kachelZeile, kachelZeile.replace(/rx="[\d.]+"/, 'rx="0"')), "utf8");
await schreibe(path.join(ziel, "sniixx-maskable-512.png"), await png(voll, 512));
// app/apple-icon.png → <link rel="apple-touch-icon"> (Dateikonvention). 180 px
// ist die Groesse, die iOS fuer den Home-Bildschirm verlangt.
await schreibe(path.join(app, "apple-icon.png"), await png(voll, 180));

// ── Zum Hochladen bei Google, Telegram und Stripe ────────────────────────
//
// Alle drei zeigen das Bild rund oder mit eigener Rundung, und nicht jeder
// behandelt Transparenz gleich (Telegram macht aus einem durchsichtigen
// Profilbild ein JPEG mit schwarzem Grund). Deshalb die volle Kachel ohne
// Alphakanal. 120 px verlangt Google fuer das Logo im Anmeldefenster, 512 px
// reicht Telegram (/setuserpic) und Stripe (Branding, Icon mindestens 128).
// Welches Bild wohin gehoert: RELEASE-CHECKLISTE.md.
for (const px of [120, 512]) {
  await schreibe(path.join(ziel, `sniixx-voll-${px}.png`), await flach(voll, px));
}

// ── Icon der iOS-Sync-App (ios-sync/assets/icon.png) ─────────────────────
//
// Bis zum 24.09.2026 lag dort Expos Platzhalter. App Store Connect lehnt ein
// Icon mit Alphakanal ab ("Invalid App Store Icon ... can't be transparent
// nor contain an alpha channel"), deshalb die volle Kachel, auf die
// Kachelfarbe geflacht und OHNE Alphakanal; iOS rundet selbst.
await schreibe(path.resolve("../ios-sync/assets/icon.png"), await flach(voll, 1024));

// ── Favicon: PNG-in-ICO (16, 32, 48) ─────────────────────────────────────
//
// Bis zum 21.09.2026 lag hier das Standard-Favicon von create-next-app (das
// Vercel-Dreieck, 25 931 Bytes) — sichtbar in jedem Tab. sharp schreibt kein
// ICO, aber das Format ist trivial: ein Kopf, je Bild ein 16-Byte-Eintrag,
// dahinter die Bilder. PNG als Eintrag versteht jeder Browser und Windows ab
// Vista.
const favGroessen = [16, 32, 48];
const bilder = [];
for (const px of favGroessen) bilder.push(await png(svg, px));
const kopf = Buffer.alloc(6);
kopf.writeUInt16LE(0, 0); // reserviert
kopf.writeUInt16LE(1, 2); // Typ 1 = Icon
kopf.writeUInt16LE(bilder.length, 4);
const eintraege = [];
let versatz = 6 + 16 * bilder.length;
bilder.forEach((b, i) => {
  const e = Buffer.alloc(16);
  const px = favGroessen[i];
  e.writeUInt8(px >= 256 ? 0 : px, 0); // Breite (0 = 256)
  e.writeUInt8(px >= 256 ? 0 : px, 1); // Hoehe
  e.writeUInt8(0, 2); // Palette: keine
  e.writeUInt8(0, 3); // reserviert
  e.writeUInt16LE(1, 4); // Farbebenen
  e.writeUInt16LE(32, 6); // Bits je Pixel
  e.writeUInt32LE(b.length, 8);
  e.writeUInt32LE(versatz, 12);
  versatz += b.length;
  eintraege.push(e);
});
const ico = Buffer.concat([kopf, ...eintraege, ...bilder]);
await writeFile(path.join(app, "favicon.ico"), ico);
console.log(`app/favicon.ico ${favGroessen.join("/")} px, ${ico.length} Bytes`);
