// Erzeugt die PNG-Fassungen des Sniixx-Zeichens aus public/marke/sniixx.svg.
//
// Anlass: Partner-Antraege (COROS verlangt 144/102/120/300 px) und spaeter
// App-Icons. Die SVG ist die einzige Quelle — eine Groesse nachzureichen ist
// ein Eintrag in GROESSEN, kein neues Bild.
//
// Aufruf: npm run marke   (aus web/)
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const GROESSEN = [102, 120, 144, 300, 512, 1024];
const quelle = path.resolve("public/marke/sniixx.svg");
const ziel = path.resolve("public/marke");

const svg = await readFile(quelle);
await mkdir(ziel, { recursive: true });
for (const px of GROESSEN) {
  const out = path.join(ziel, `sniixx-${px}.png`);
  // density hebt die Raster-Aufloesung der SVG auf die Zielgroesse, damit die
  // Kanten nicht aus einem kleineren Bild hochskaliert werden.
  await sharp(svg, { density: Math.max(72, Math.round((72 * px) / 1000) * 4) })
    .resize(px, px, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(out);
  const m = await sharp(out).metadata();
  console.log(`${path.basename(out)} ${m.width}x${m.height} ${m.hasAlpha ? "alpha" : ""}`);
}
