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
// WER RUFT: zwei Wege, absichtlich beide. `buildCommand` in vercel.json ruft
// dieses Skript als eigenen Prozess nach `next build` — sichtbar im Repo und
// unabhaengig davon, wie der Host Next startet. Zusaetzlich haengt es am
// exit-Hook in next.config.ts, damit auch ein blosses `npx next build` den
// Export sauber hinterlaesst. Das Skript ist idempotent: laufen beide, steht
// der Marker trotzdem nur einmal da.
//
// Der Weg ueber einen npm-postbuild-Hook reichte NICHT — an mehreren Deploys
// gemessen fuehrt der Host ihn nicht aus. `npm run ohne-js` ruft dasselbe von
// Hand.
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
 * Wie viele Skripte eine exportierte Seite laedt, die nicht erlaubt sind —
 * Tag UND Vorladen zaehlen.
 *
 * Erlaubt sind genau zwei Formen:
 * - das eigene /bewegung.js (Einblenden, Zaehler; app/layout.tsx),
 * - strukturierte Daten fuer die Suche (<script type="application/ld+json">,
 *   lib/metadaten.ts, seit 24.09.2026; seit 12.11.2026 auch mehrere je Seite,
 *   z. B. Artikel und Brotkrumen). Die fuehrt kein Browser aus, sie
 *   sind Daten. Sie gelten nur als erlaubt, wenn der Inhalt gueltiges JSON
 *   ist und das Tag kein weiteres Attribut traegt; ein `src` daran wuerde
 *   wieder etwas nachladen.
 *
 * Eine Funktion fuer den Stripper und fuer tests/export.test.mjs, damit
 * beide dieselbe Grenze ziehen.
 */
export function fremdeSkripte(html) {
  const eigene = (html.match(/<script src="\/bewegung\.js" defer(?:="")?><\/script>/g) ?? []).length;
  const daten = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].filter((m) => {
    try {
      JSON.parse(m[1]);
      return true;
    } catch {
      return false;
    }
  }).length;
  const tags = (html.match(/<script/g) ?? []).length;
  const vorladen = (html.match(/as="script"/g) ?? []).length;
  return tags - eigene - daten + vorladen;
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
      .replace(/<link [^>]*as="script"[^>]*>/g, "");

    // Ein Marker mit Zeitstempel, damit von aussen MESSBAR ist, ob dieses
    // Skript gelaufen ist. Ohne ihn war "live stehen die Skripte noch da"
    // nicht von "der Host serviert ein anderes Verzeichnis" zu unterscheiden
    // — das hat zwei Deploys gekostet.
    //
    // Nur, wenn noch keiner da ist: seit der Build Command das Skript
    // explizit aufruft, kann es zweimal laufen (der exit-Hook in
    // next.config.ts haengt weiterhin daran). Zwei Marker uebereinander
    // waeren harmlos, aber eine Diagnose, die sich selbst verdoppelt, liest
    // sich beim naechsten Mal wie ein Fehler.
    const mitMarke = neu.includes("<!-- ohne-js ")
      ? neu
      : neu.replace("<head>", `<head><!-- ohne-js ${marke} -->`);
    nachher += mitMarke.length;
    // Nur schreiben, was sich aendert: der Test ruft dieses Skript auf dem fertigen Export noch einmal,
    // und waehrend des Schreibens ist eine Datei kurz leer. Andere Tests lesen dieselben Seiten
    // gleichzeitig und fielen dann ab und zu (26.12.2026).
    if (mitMarke !== alt) writeFileSync(p, mitMarke);
  }

  // 3. Nachsehen, ob wirklich nichts Fremdes mehr uebrig ist — Tag UND Vorladen.
  //
  // Seit dem Umbau vom 21.09.2026 darf GENAU EIN Skript bleiben: das eigene,
  // handgeschriebene /bewegung.js (Einblenden beim Scrollen, Zahlen-Zaehler;
  // unter 7 KB, kein Framework, kein Zustand). Es haengt in app/layout.tsx
  // als <script defer> und hat mit Next nichts zu tun. Das Zaehlskript von
  // Vercel laedt es selbst nach (seit 22.12.2026, tests/messung.test.mjs) —
  // ein Tag dafuer im HTML liefe auch nach „Nicht merken“. Daneben seit dem
  // 24.09.2026 die strukturierten Daten der Startseite (JSON, nicht
  // ausfuehrbar; siehe fremdeSkripte). Alles andere — Chunks, RSC-Nutzlast,
  // Vorladen — bleibt verboten; tests/export.test.mjs und
  // tests/design.test.mjs halten beide Seiten der Zusage fest.
  const rest = seiten
    .map((p) => [path.relative(SITE, p), fremdeSkripte(readFileSync(p, "utf8"))])
    .filter(([, n]) => n > 0);
  if (rest.length) {
    throw new Error("ohne-js: in diesen Seiten wird noch ein fremdes Skript geladen: " + rest.map(([p, n]) => `${p} (${n})`).join(", "));
  }

  const kb = (n) => (n / 1024).toFixed(0) + " KB";
  const bericht = `ohne-js: ${seiten.length} Seiten in ${wurzeln.length} Verzeichnis(sen), HTML ${kb(vorher)} -> ${kb(nachher)}, kein fremdes Skript mehr im Export (nur /bewegung.js).`;

  // 4. Den Beleg als abrufbare Datei hinterlegen.
  //
  // WARUM: der Marker im <head> beantwortet nur die halbe Frage. Fehlt er
  // live, kann das zweierlei heissen — der Stripper lief nicht, ODER er lief
  // und der Host serviert das HTML aus einer Quelle, die wir nicht kennen.
  // Von aussen sah beides identisch aus, und genau diese Ununterscheidbarkeit
  // hat sechs Deploys gekostet.
  //
  // public/ohne-js.txt liegt deshalb als Platzhalter im Repo und wird beim
  // Bauen nach out/ kopiert — der Pfad ist Next also bekannt, auch wenn der
  // Host nur ausliefert, was im Manifest steht. Hier wird er ueberschrieben.
  // Live gelesen trennt er die beiden Faelle in einem einzigen Abruf.
  // Nur nach out/: das ist das Verzeichnis, aus dem der Host Dateien
  // ausliefert. Ein Beleg in .next/server/app/ waere von aussen nie abrufbar
  // und damit keine Diagnose, sondern nur eine Datei.
  const belegOrte = [path.join(SITE, "out", "ohne-js.txt")].filter((p) => existsSync(path.dirname(p)));
  // Welcher der drei Wege gegriffen hat. Beim letzten Durchgang war die
  // Frage "lief er ueberhaupt?" — bei der naechsten ist sie "auf welchem
  // Weg?", und ohne diese Zeile waere das wieder eine Vermutung.
  const weg = process.env.npm_lifecycle_event
    ? `npm-Skript "${process.env.npm_lifecycle_event}"`
    : process.env.OHNE_JS_AUS_HOOK
      ? "exit-Hook in next.config.ts"
      : "direkter Aufruf (buildCommand oder von Hand)";

  const beleg = [
    `ohne-js ist gelaufen: ${marke} UTC`,
    `Gerufen ueber: ${weg}`,
    `Commit:       ${process.env.VERCEL_GIT_COMMIT_SHA ?? "(lokal, keine Vercel-Umgebung)"}`,
    `Verzeichnis:  ${wurzeln.map((w) => path.relative(SITE, w)).join(", ")}`,
    `Seiten:       ${seiten.length}`,
    `HTML:         ${kb(vorher)} -> ${kb(nachher)}`,
    "",
    // Bewusst ohne Sonderzeichen: diese Datei wird per curl gelesen, teils
    // ohne Zeichensatz-Angabe, und eine Diagnose soll in jedem Terminal
    // lesbar sein.
    "Traegt eine ausgelieferte Seite trotzdem keinen <!-- ohne-js --> im <head>,",
    "dann serviert der Host ihr HTML aus einem Verzeichnis, das dieses Skript",
    "nicht bearbeitet hat - und nicht etwa, weil es nicht gelaufen waere.",
  ].join("\n");
  for (const p of belegOrte) writeFileSync(p, beleg + "\n");

  return bericht;
}

// Direkt aufgerufen (`node scripts/ohne-js.mjs`): laut scheitern.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(ohneJs());
  } catch (fehler) {
    const text = String(fehler instanceof Error ? (fehler.stack ?? fehler.message) : fehler);
    console.error(text);

    // DEN GRUND DORTHIN SCHREIBEN, WO ER ABRUFBAR IST.
    //
    // Am 16.09. gemessen: /bau.txt kam mit frischem Zeitstempel zurueck, der
    // Host fuehrt `npm run build` also aus — und /ohne-js.txt blieb trotzdem
    // der Platzhalter. Beide entstehen im SELBEN Skript. Damit stand fest,
    // dass dieses hier laeuft und wirft; warum, stand nur im Build-Log des
    // Hosts, an das diese Arbeit nicht herankommt.
    //
    // Ein Fehlschlag ist ab jetzt selbst die Diagnose: er landet in
    // out/ohne-js.txt und ist einen Abruf entfernt.
    try {
      const ziel = path.join(SITE, "out", "ohne-js.txt");
      if (existsSync(path.dirname(ziel))) {
        writeFileSync(
          ziel,
          [
            `ohne-js ist GESCHEITERT: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
            `Commit: ${process.env.VERCEL_GIT_COMMIT_SHA ?? "lokal"}`,
            "",
            text,
            "",
            "Die Seiten sind deshalb ungestrippt — schwer, aber vollstaendig.",
          ].join("\n") + "\n",
        );
      }
    } catch {
      // Wenn nicht einmal das geht, bleibt das Build-Log.
    }
    process.exit(1);
  }
}
