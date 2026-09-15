// Erzeugt site/lib/bilder.ts aus den Dateien unter site/public/bilder:
// Name → Masse des hellen Bilds (beide Themen sind gleich gross, der Test
// prueft das). Laeuft nach jeder neuen Bildserie.
import { createRequire } from "node:module";
import { readdirSync, writeFileSync } from "node:fs";

import { SITE, WEB } from "./pfade.mjs";
const require = createRequire(WEB + "/package.json");
const sharp = require("sharp");

const dateien = readdirSync(`${SITE}/public/bilder`).filter((f) => f.endsWith("-hell.webp")).sort();
const zeilen = [];
for (const f of dateien) {
  const name = f.replace(/-hell\.webp$/, "");
  const hell = await sharp(`${SITE}/public/bilder/${f}`).metadata();
  const dunkel = await sharp(`${SITE}/public/bilder/${name}-dunkel.webp`).metadata();
  if (hell.width !== dunkel.width || hell.height !== dunkel.height) throw new Error(`${name}: hell und dunkel verschieden gross`);
  zeilen.push(`  "${name}": { breite: ${hell.width}, hoehe: ${hell.height} },`);
}
const ts = `/**
 * Die Bilder unter public/bilder mit ihren Massen — ERZEUGT aus den Dateien
 * (Skript im Scratchpad der Bild-Session), nicht von Hand gepflegt. Jedes
 * Bild gibt es als <name>-hell.webp und <name>-dunkel.webp, beide gleich
 * gross; tests/bilder.test.mjs haelt Liste und Dateien zusammen. Wer ein
 * Bild loescht oder neu schiesst, laesst das Skript laufen — nicht die
 * Zahlen tippen.
 */
export const BILDER = {
${zeilen.join("\n")}
} as const;

export type BildName = keyof typeof BILDER;
`;
writeFileSync(`${SITE}/lib/bilder.ts`, ts);
console.log(`${dateien.length} Bilder im Manifest`);
