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
// Deshalb wirft es dann, statt zu arbeiten. Ein Waechter in tests/ haelt
// dieselbe Bedingung fest, damit es nicht erst beim Bauen auffaellt.
//
// WER RUFT: next.config.ts, am Ende des Produktionsbaus. Der Weg ueber npm
// reicht NICHT — an vier Deploys gemessen fuehrt Vercel weder das
// build-Skript noch einen postbuild-Hook noch ein buildCommand aus
// vercel.json aus; die ausgelieferte Seite trug den Marker nie und blieb bei
// 172 KB. An der Next-Konfiguration haengt es dagegen unabhaengig davon, wer
// den Bau anstoesst. `npm run ohne-js` ruft dasselbe von Hand.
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

/**
 * Wirft bei jedem Grund, aus dem der Export nicht skriptfrei werden kann —
 * ein stiller Fehlschlag waere hier das Schlimmste: die Seite saehe gleich
 * aus, waere aber wieder 172 KB schwer.
 */
export function ohneJs() {
  // 1. Gibt es eine Komponente, die den Browser braucht?
  const quellen = ["app", "components", "lib"].flatMap((d) =>
    dateien(path.join(SITE, d), ".tsx").concat(dateien(path.join(SITE, d), ".ts")),
  );
  const clientDateien = quellen.filter((p) => /^\s*["']use client["']/m.test(readFileSync(p, "utf8")));
  if (clientDateien.length) {
    const liste = clientDateien.map((p) => path.relative(SITE, p)).join(", ");
    throw new Error(
      `ohne-js: diese Dateien brauchen den Browser (${liste}). Entweder die Komponente serverseitig loesen, ` +
        `oder ohne-js aus next.config.ts nehmen — sonst waere der Aufklapper tot.`,
    );
  }

  // 2. Die Skripte aus jeder exportierten Seite nehmen.
  //
  // ZWEI Orte, und das ist keine Vorsicht, sondern gemessen: Next schreibt
  // dieselben Seiten nach `out/` UND nach `.next/server/app/`. Der erste
  // Anlauf bearbeitete nur `out/` — live standen die Skripte danach immer
  // noch da, Zeichen fuer Zeichen die Fassung aus `.next`. Welches der
  // beiden Verzeichnisse der Host serviert, entscheidet er selbst; wir
  // behandeln deshalb beide und pruefen am Ende auch beide.
  const wurzeln = [path.join(SITE, "out"), path.join(SITE, ".next", "server", "app")].filter((d) => existsSync(d));
  if (!wurzeln.length) throw new Error("ohne-js: weder out/ noch .next/server/app/ da. Lief `next build` ueberhaupt?");

  const seiten = wurzeln.flatMap((w) => dateien(w, ".html"));
  const marke = new Date().toISOString().slice(0, 16).replace("T", " ");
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
      .replace(/<link [^>]*as="script"[^>]*>/g, "")
      // Ein Marker mit Zeitstempel, damit von aussen MESSBAR ist, ob dieses
      // Skript gelaufen ist. Ohne ihn war "live stehen die Skripte noch da"
      // nicht von "der Host serviert ein anderes Verzeichnis" zu
      // unterscheiden — das hat zwei Deploys gekostet.
      .replace("<head>", `<head><!-- ohne-js ${marke} -->`);
    nachher += neu.length;
    writeFileSync(p, neu);
  }

  // 3. Nachsehen, ob wirklich nichts mehr uebrig ist — Tag UND Vorladen.
  const rest = seiten
    .map((p) => {
      const t = readFileSync(p, "utf8");
      return [path.relative(SITE, p), (t.match(/<script/g) ?? []).length + (t.match(/as="script"/g) ?? []).length];
    })
    .filter(([, n]) => n > 0);
  if (rest.length) {
    throw new Error("ohne-js: in diesen Seiten wird noch ein Skript geladen: " + rest.map(([p, n]) => `${p} (${n})`).join(", "));
  }

  const kb = (n) => (n / 1024).toFixed(0) + " KB";
  return `ohne-js: ${seiten.length} Seiten in ${wurzeln.length} Verzeichnis(sen), HTML ${kb(vorher)} -> ${kb(nachher)}, kein Skript mehr im Export.`;
}

// Direkt aufgerufen (`node scripts/ohne-js.mjs`): laut scheitern.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(ohneJs());
  } catch (fehler) {
    console.error(String(fehler instanceof Error ? fehler.message : fehler));
    process.exit(1);
  }
}
