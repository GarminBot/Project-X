// Erzeugt /favicon.ico und /logo.png der Website aus public/favicon.svg.
//
// WARUM: Browser und Google fragen /favicon.ico direkt ab, auch wenn keine
// Seite es nennt — live lieferte das bis zum 24.09.2026 einen 404. Und die
// strukturierten Daten der Startseite (lib/metadaten.ts) nennen ein Logo,
// das Google mindestens 112 px gross verlangt. Beides aus der EINEN Quelle
// der Website, der Kurzform "ii". Seit dem 24.09.2026 traegt die App
// dasselbe Zeichen (web/public/marke/sniixx.svg, vorher ein S), seit dem
// 25.09.2026 in Signalrot und der Form „Schräg";
// web/tests/marke.test.mjs haelt beide Zeichnungen gleich.
//
// Das ICO traegt 16, 32 und 48 px als PNG-Eintraege: 48 ist die Groesse,
// die Google fuer das Suchergebnis verlangt (ein Vielfaches von 48). Das
// Format schreibt sharp nicht, es ist aber trivial — dieselbe Bauart wie
// web/scripts/marke.mjs.
//
// Aufruf: npm run marke   (aus site/). Das Ergebnis liegt versioniert in
// public/, der Bau ruft das Skript nicht auf.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const svg = await readFile(path.join(SITE, "public", "favicon.svg"));

// Die SVG hat einen viewBox von 100 (seit Signalrot, 25.09.2026; vorher 64);
// density hebt das Raster auf die Zielgroesse, damit nichts aus einem
// kleineren Bild hochskaliert wird.
async function png(px) {
  return sharp(svg, { density: Math.max(72, Math.ceil((72 * px) / 100)) })
    .resize(px, px, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

// ── Logo fuer die strukturierten Daten ───────────────────────────────────
const logo = await png(512);
await writeFile(path.join(SITE, "public", "logo.png"), logo);
console.log(`public/logo.png 512x512, ${logo.length} Bytes`);

// ── favicon.ico: Kopf, je Bild ein 16-Byte-Eintrag, dahinter die PNGs ─────
const groessen = [16, 32, 48];
const bilder = await Promise.all(groessen.map(png));
const kopf = Buffer.alloc(6);
kopf.writeUInt16LE(0, 0); // reserviert
kopf.writeUInt16LE(1, 2); // Typ 1 = Icon
kopf.writeUInt16LE(bilder.length, 4);
let versatz = 6 + 16 * bilder.length;
const eintraege = bilder.map((b, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(groessen[i], 0); // Breite
  e.writeUInt8(groessen[i], 1); // Hoehe
  e.writeUInt8(0, 2); // Palette: keine
  e.writeUInt8(0, 3); // reserviert
  e.writeUInt16LE(1, 4); // Farbebenen
  e.writeUInt16LE(32, 6); // Bits je Pixel
  e.writeUInt32LE(b.length, 8);
  e.writeUInt32LE(versatz, 12);
  versatz += b.length;
  return e;
});
const ico = Buffer.concat([kopf, ...eintraege, ...bilder]);
await writeFile(path.join(SITE, "public", "favicon.ico"), ico);
console.log(`public/favicon.ico ${groessen.join("/")} px, ${ico.length} Bytes`);
