// Abgleich eines neuen Trainingsdokuments (PDF von Fynn) mit dem Stand im Repo.
//
//   node scripts/framework-abgleich.mjs <neu.pdf|neu.txt> [<alt.md>] [--zeige <Abschnitt>]
//
// <alt.md> ist ohne Angabe docs/TRAININGSWISSENSCHAFT.md. Fuer den sauberen
// Vergleich nimm den Stand des LETZTEN Imports, z. B.
//   git show 341a5321:web/docs/TRAININGSWISSENSCHAFT.md > /tmp/alt.md
// — dann zeigt der Abgleich nur, was Fynn seither geaendert hat, und nicht die
// lokalen Teile (0.7, 5.4.1, 6.5 Punkt 1b, Abschnitt 19, Quellenkorrekturen).
//
// WARUM JE ABSCHNITT UND ALS WORT-MULTIMENGE (24.10.2026)
// pdftotext zerlegt Tabellen in Spalten und mischt sie in der Lesereihenfolge.
// Ein Wort-Diff meldet dann Hunderte Scheinaenderungen. Vergleicht man je
// Abschnitt die MENGE der Woerter (Reihenfolge egal), bleibt nur, was sich
// wirklich geaendert hat. Uebrig bleiben ein paar Artefakte: Silbentrennung
// ("2- 3x"), "R- 01" statt "R-01", fehlende Ueberschrift "## 6." (der
// Export-Defekt, fuenfmal aufgetreten).
//
// NUMMERN: Fynns Fassung zaehlt eigene Regeln ab R-69 — hier sind R-69 bis R-81
// Gelaende. Seine neuen Regeln bekommen hier die naechste freie Nummer (siehe
// Kopf des Dokuments und CLAUDE.md). Eine vergebene Nummer aendert nie ihre
// Bedeutung.
//
// Braucht pdftotext (bei Git for Windows unter /mingw64/bin dabei).

import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const args = process.argv.slice(2);
const zi = args.indexOf("--zeige");
const zeige = zi >= 0 ? args[zi + 1] : null;
const pos = args.filter((a, i) => !a.startsWith("--") && (zi < 0 || (i !== zi && i !== zi + 1)));
const [neuPfad, altPfad = path.join(import.meta.dirname, "..", "docs", "TRAININGSWISSENSCHAFT.md")] = pos;
if (!neuPfad || !existsSync(neuPfad)) {
  console.error("Aufruf: node scripts/framework-abgleich.mjs <neu.pdf|neu.txt> [<alt.md>] [--zeige <Abschnitt>]");
  process.exit(1);
}

const neuText = neuPfad.toLowerCase().endsWith(".pdf")
  ? execFileSync("pdftotext", ["-enc", "UTF-8", neuPfad, "-"], { encoding: "utf8", maxBuffer: 1 << 26 })
  : readFileSync(neuPfad, "utf8");
const altText = readFileSync(altPfad, "utf8");

const norm = (s) => s.toLowerCase().replace(/[^0-9a-zäöüß]/g, "");

function woerter(t, md) {
  if (md) {
    t = t
      .replace(/^\|[-| :]+\|\s*$/gm, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*`#|]/g, " ")
      .replace(/^>\s/gm, " ")
      .replace(/^---+\s*$/gm, " ");
  }
  // Silbentrennung am Zeilenende verschwindet im PDF-Text: Bindestriche ganz raus.
  t = t.replace(/\f/g, " ").replace(/[‐‑-]/g, "");
  return t
    .split(/\s+/)
    .map((w) => w.replace(/^[„“"'(\[]+|[.,;:!?„“"')\]]+$/g, ""))
    .filter((w) => w.length > 0);
}

// Abschnitte des alten Dokuments an den Ueberschriften ## / ### / ####.
const abschnitte = [];
let aktuell = { titel: "(Kopf)", zeilen: [] };
for (const z of altText.split("\n")) {
  const m = /^(#{2,4})\s+(.*)$/.exec(z);
  if (m) {
    abschnitte.push(aktuell);
    aktuell = { titel: m[2].trim(), zeilen: [] };
  } else aktuell.zeilen.push(z);
}
abschnitte.push(aktuell);
const reihe = abschnitte.map((a) => a.titel);

// Im neuen Text der Reihe nach suchen, hoechstens drei Titel voraus — so
// faengt ein Wort wie "Radsport" in einer Tabelle nicht den Abschnittstitel.
function passt(zeile, titel) {
  const nz = norm(zeile);
  const nt = norm(titel);
  if (nt.length < 20) return nz === nt && zeile.trim().length < 30;
  return nz.startsWith(nt.slice(0, 28)) && nz.length <= nt.length + 60;
}
const neuAbschnitte = new Map([["(Kopf)", []]]);
let pos2 = 0;
let schl = "(Kopf)";
for (const z of neuText.split("\n")) {
  let treffer = -1;
  for (let j = pos2 + 1; j < Math.min(reihe.length, pos2 + 4); j++) {
    // Kurze Titel ("Radsport", "MTB") stehen auch als Tabellenzeile in 3.2 —
    // sie passen nur als DIREKT naechster Titel. Lange duerfen einen
    // fehlenden ueberspringen (die verlorene "## 6.").
    if (j > pos2 + 1 && norm(reihe[j]).length < 20) continue;
    if (passt(z, reihe[j])) { treffer = j; break; }
  }
  if (treffer >= 0) {
    pos2 = treffer;
    schl = reihe[treffer];
    neuAbschnitte.set(schl, []);
  } else neuAbschnitte.get(schl).push(z);
}

const multimenge = (l) => l.reduce((m, w) => m.set(w, (m.get(w) ?? 0) + 1), new Map());
function differenz(a, b) {
  const weg = [];
  const dazu = [];
  for (const [w, n] of a) for (let i = b.get(w) ?? 0; i < n; i++) weg.push(w);
  for (const [w, n] of b) for (let i = a.get(w) ?? 0; i < n; i++) dazu.push(w);
  return { weg, dazu };
}

let gleich = 0;
for (const t of reihe) {
  const a = abschnitte.find((x) => x.titel === t);
  const altW = woerter(a.zeilen.join("\n"), true);
  const roh = neuAbschnitte.get(t);
  if (zeige !== null && !t.startsWith(zeige)) continue;
  if (!roh) {
    console.log(`FEHLT IM NEUEN  ${t} (${altW.length} Woerter) — lokaler Teil, Export-Defekt oder entfernt?`);
    continue;
  }
  const { weg, dazu } = differenz(multimenge(altW), multimenge(woerter(roh.join("\n"), false)));
  if (weg.length === 0 && dazu.length === 0) {
    gleich++;
    if (zeige === null) continue;
  }
  console.log(`-${weg.length} +${dazu.length}  ${t}`);
  if (zeige !== null || weg.length + dazu.length <= 80) {
    if (weg.length) console.log(`    - ${weg.join(" ")}`);
    if (dazu.length) console.log(`    + ${dazu.join(" ")}`);
  }
}
console.log(`\n${gleich} Abschnitte wortgleich. Was der neue Text MEHR hat, ohne einem alten Titel zu folgen, haengt am vorherigen Abschnitt — neue Abschnitte (z. B. "1.3") zeigen sich dort als langes "+".`);
