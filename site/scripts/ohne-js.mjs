// Nimmt dem statischen Export die Hydrierung ab.
//
// WARUM: Auf dieser Website ist nichts interaktiv. Jeder Aufklapper ist ein
// natives <details>, jedes Bild ein <picture>, jede Navigation ein <a>. Next
// liefert trotzdem seinen Client-Teil aus: 636 KB JavaScript und 103 KB
// RSC-Nutzlast im HTML der Startseite. Gemessen mit Lighthouse gegen die
// echte Auslieferung kostete das 1'410 ms Total Blocking Time und druckte
// die Leistungsnote auf 65 — bei einer Seite, die ohne eine Zeile Skript
// genau gleich aussieht und sich genau gleich bedienen laesst.
//
// WAS DAS KOSTET: next/link navigiert dann nicht mehr im Browser, sondern
// laedt die Zielseite neu. Bei zehn statischen Seiten von einem CDN ist das
// kein Verlust — und es spart das Vorausladen, das Link sonst betreibt.
//
// DIE GRENZE: sobald irgendwo "use client" steht, braucht die Seite ihre
// Hydrierung, und dieses Skript wuerde sie stillschweigend kaputtmachen.
// Deshalb bricht es dann ab, statt zu arbeiten. Ein Waechter in tests/
// haelt dieselbe Bedingung fest, damit es nicht erst beim Bauen auffaellt.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

function dateien(wurzel, endung, treffer = []) {
  for (const n of readdirSync(wurzel)) {
    const p = path.join(wurzel, n);
    if (statSync(p).isDirectory()) dateien(p, endung, treffer);
    else if (p.endsWith(endung)) treffer.push(p);
  }
  return treffer;
}

// 1. Gibt es eine Komponente, die den Browser braucht?
const quellen = ["app", "components", "lib"].flatMap((d) => dateien(path.join(SITE, d), ".tsx").concat(dateien(path.join(SITE, d), ".ts")));
const clientDateien = quellen.filter((p) => /^\s*["']use client["']/m.test(readFileSync(p, "utf8")));
if (clientDateien.length) {
  console.error("ohne-js: ABBRUCH — diese Dateien brauchen den Browser:");
  clientDateien.forEach((p) => console.error("  " + path.relative(SITE, p)));
  console.error("  Entweder die Komponente serverseitig loesen, oder dieses Skript aus dem Bau nehmen.");
  process.exit(1);
}

// 2. Die Skripte aus jeder exportierten Seite nehmen.
//
// ZWEI Orte, und das ist keine Vorsicht, sondern gemessen: Next schreibt
// dieselben Seiten nach `out/` UND nach `.next/server/app/`. Der erste
// Anlauf bearbeitete nur `out/` — live standen die Skripte danach immer
// noch da, Zeichen fuer Zeichen die Fassung aus `.next`. Welches der beiden
// Verzeichnisse der Host serviert, entscheidet er selbst; wir behandeln
// deshalb beide und pruefen am Ende auch beide.
const WURZELN = [path.join(SITE, "out"), path.join(SITE, ".next", "server", "app")].filter((d) => existsSync(d));
if (!WURZELN.length) {
  console.error("ohne-js: ABBRUCH — weder out/ noch .next/server/app/ da. Lief `next build` ueberhaupt?");
  process.exit(1);
}
const seiten = WURZELN.flatMap((w) => dateien(w, ".html"));
const MARKE = new Date().toISOString().slice(0, 16).replace("T", " ");
let vorher = 0;
let nachher = 0;
for (const p of seiten) {
  const alt = readFileSync(p, "utf8");
  vorher += alt.length;
  const neu = alt
    // die Chunks des Frameworks
    .replace(/<script [^>]*src="\/_next\/static\/chunks\/[^"]*"[^>]*><\/script>/g, "")
    // die RSC-Nutzlast und ihr Anstoss
    .replace(/<script>\(self\.__next_f=self\.__next_f\|\|\[\]\)\.push\(\[0\]\)<\/script>/g, "")
    .replace(/<script>self\.__next_f\.push\([\s\S]*?\)<\/script>/g, "")
    // Das Vorladen der Chunks. Ohne <script>-Tag wird nichts davon
    // ausgefuehrt — der Browser HOLT es aber trotzdem, und Lighthouse hat
    // genau daran noch 17 KB gemessen, nachdem die Tags schon weg waren.
    // Ein Vorladen fuer etwas, das nie gebraucht wird, ist reine Last.
    .replace(/<link [^>]*as="script"[^>]*>/g, "");
  // Ein Marker, damit von aussen messbar ist, OB dieses Skript gelaufen
  // ist. Ohne ihn war "live stehen die Skripte noch da" nicht von "der Host
  // serviert ein anderes Verzeichnis" zu unterscheiden — zwei Deploys lang.
  const mitMarke = neu.replace("<head>", `<head><!-- ohne-js ${MARKE} -->`);
  nachher += mitMarke.length;
  writeFileSync(p, mitMarke);
}

// 3. Nachsehen, ob wirklich nichts mehr uebrig ist — Tag UND Vorladen.
const rest = seiten
  .map((p) => {
    const t = readFileSync(p, "utf8");
    return [path.relative(SITE, p), (t.match(/<script/g) ?? []).length + (t.match(/as="script"/g) ?? []).length];
  })
  .filter(([, n]) => n > 0);
if (rest.length) {
  console.error("ohne-js: ABBRUCH — in diesen Seiten wird noch ein Skript geladen:");
  rest.forEach(([p, n]) => console.error(`  ${p}: ${n}`));
  process.exit(1);
}

const kb = (n) => (n / 1024).toFixed(0) + " KB";
console.log(`ohne-js: ${seiten.length} Seiten in ${WURZELN.length} Verzeichnis(sen), HTML ${kb(vorher)} -> ${kb(nachher)}, kein Skript mehr im Export.`);
