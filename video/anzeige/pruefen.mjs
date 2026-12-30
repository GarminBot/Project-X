// Prüft jeden Text im Bild und jeden Anzeigentext mit der echten Prüfung der App. Exit 1 bei jedem Befund.
//   cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/anzeige/pruefen.mjs
import { existsSync, readFileSync } from "node:fs";
const { pruefeText, urteil } = await import(new URL("../../web/lib/marketing/pruefung.ts", import.meta.url).href);
const { FOLGEN, PERSON, TEXT, WOCHE } = await import(new URL("../src/anzeige/daten.ts", import.meta.url).href);
const klar = (t) => t.replaceAll("|", " ").replaceAll("*", "");
const texte = [];
for (const [wo, t] of Object.entries(TEXT)) texte.push(...(typeof t === "string" ? [[wo, klar(t)]] : [[wo, klar(`${t.a} ${t.b} ${t.schon}`)]]));
for (const [folge, x] of Object.entries(FOLGEN)) for (const [wo, t] of Object.entries(x.text)) texte.push([`${folge} ${wo}`, klar(t)]);
texte.push(["Kennzeichnung", PERSON.ki]);
for (const w of WOCHE) texte.push([w.tag, `${w.titel} ${w.unter} ${w.dazwischen ?? ""}`]);
const datei = new URL("./anzeigentexte.json", import.meta.url);
if (existsSync(datei)) for (const [wo, t] of Object.entries(JSON.parse(readFileSync(datei, "utf8")).texte)) for (const x of [t].flat()) texte.push([wo, x]);
let schlecht = 0;
for (const [wo, t] of texte) {
  const b = pruefeText(t, { art: "instagram" });
  if (urteil(b) === "freigeben" && !t.includes("ß")) continue;
  schlecht++;
  console.log(`${wo}: «${t}» ${b.map((x) => `${x.regel} [${x.stelle}]`).join("; ")}`);
}
console.log(schlecht ? `${schlecht} Befunde in ${texte.length} Texten` : `alle ${texte.length} Texte frei`);
process.exitCode = schlecht ? 1 : 0;
