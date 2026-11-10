// Die Beispielzahlen des Ernaehrungs-Karussells nachrechnen (KARUSSELL.md): mit der echten Funktion der
// App (web/lib/tdee.ts), nicht geschaetzt. Stimmen sie nicht mehr mit src/karussell/ernaehrungDaten.ts
// ueberein, endet der Aufruf mit Exit 1.
//
//   cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/werkzeug/ernaehrung-zahlen.mjs
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const lade = (rel) => import(pathToFileURL(path.join(HIER, rel)).href);
const { berechneTdee } = await lade("../../web/lib/tdee.ts");
const { BEISPIEL } = await lade("../src/karussell/ernaehrungDaten.ts");

// Die Person der Folien: Mann, 70 kg, 178 cm, 30 Jahre (Jahrgang 1996 im Jahr 2026), 6000 Schritte im Alltag
const person = { gewichtKg: 70, groesseCm: 178, geburtsjahr: 1996, geschlecht: "m", jahr: 2026, schritte: 6000 };
const ruhetag = berechneTdee({ ...person, einheiten: [] });
// Long Run: 2 Stunden bei 5:45/km, als geplante Einheit (ohne Messwerte der Uhr)
const longrun = berechneTdee({ ...person, einheiten: [{ titel: "Long Run locker", minuten: 120, typ: "running", paceMinProKm: 5.75 }] });

const soll = Object.fromEntries(BEISPIEL.teile.map((t) => [t.name, t.kcal]));
const ist = { Grundumsatz: longrun.grundumsatz, Alltag: longrun.alltag, Training: longrun.training, Verdauung: longrun.tef };
const zeilen = [
  ["Ruhetag", BEISPIEL.ruhetag, ruhetag.kcal],
  ["Long Run", BEISPIEL.longrun, longrun.kcal],
  ...Object.keys(soll).map((k) => [k, soll[k], ist[k]]),
  ["Summe der Teile", BEISPIEL.longrun, Object.values(soll).reduce((a, b) => a + b, 0)],
];
let fehler = 0;
for (const [name, folie, gerechnet] of zeilen) {
  const gleich = folie === gerechnet;
  if (!gleich) fehler++;
  console.log(`${gleich ? "ok  " : "ABWEICHUNG"} ${name.padEnd(16)} Folie ${folie}  gerechnet ${gerechnet}`);
}
console.log(`Spanne der App: Ruhetag ${ruhetag.von}–${ruhetag.bis}, Long Run ${longrun.von}–${longrun.bis} kcal (${longrun.grundumsatzFormel})`);
process.exit(fehler ? 1 : 0);
