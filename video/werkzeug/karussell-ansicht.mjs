// Eine App-Ansicht der Website (site/public/bilder, 1200 px breit) fuer ein Karussell vergroessern
// (KARUSSELL.md). Steht ein Ausschnitt im Fenster mehr als etwa 1.5-fach, wird er im Browser weich.
// Hier wird das ganze Bild einmal sauber hochgerechnet (Lanczos, leicht geschaerft); die Folie
// nimmt dann die Datei `<name>-gross.png` und rechnet ihre Ausschnitte mit demselben Faktor um.
//
//   node werkzeug/karussell-ansicht.mjs kalender-freigaben-dunkel [faktor=2.5]
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("C:/Users/fynnz/OneDrive/Dokumente/AI-Coach/web/node_modules/sharp");
const HIER = path.dirname(fileURLToPath(import.meta.url));
const [name, faktorRoh] = process.argv.slice(2);
if (!name) throw new Error("Aufruf: node werkzeug/karussell-ansicht.mjs <name ohne Endung> [faktor]");
const faktor = Number(faktorRoh ?? 2.5);
const quelle = path.join(HIER, "..", "..", "site", "public", "bilder", `${name}.webp`);
const ziel = path.join(HIER, "..", "public", "karussell", `${name}-gross.png`);
const m = await sharp(quelle).metadata();
const info = await sharp(quelle)
  .resize({ width: Math.round(m.width * faktor), kernel: "lanczos3" })
  .sharpen({ sigma: 1.1, m1: 0.6, m2: 2.2 })
  .png({ compressionLevel: 9, palette: true, colours: 256 })
  .toFile(ziel);
console.log(`${ziel}: ${m.width}x${m.height} -> ${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB`);
