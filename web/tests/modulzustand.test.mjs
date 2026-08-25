// Phase 6 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: Zustand ausserhalb der
// Datenbank braucht eine Begruendung.
//
// AUF VERCEL HAT JEDE INVOCATION IHREN EIGENEN SPEICHER. Eine Sperre, ein
// Zaehler oder ein Zwischenspeicher im Modulscope wirkt deshalb nur innerhalb
// einer warmen Instanz. Das ist manchmal genau richtig (eine Werkzeug-Runde
// teilt sich eine Invocation), manchmal wirkungslos, und der Unterschied ist
// von aussen nicht zu sehen.
//
// WARUM DIESER TEST EXISTIERT. Die Bestandsaufnahme in Phase 0 hat fuenf
// solche Stellen als Befund notiert — und ALLE FUENF waren falsch: jede ist
// bewusst so gebaut und im Code begruendet. Der Fehler war die Methode: ich
// habe nach den Deklarationszeilen gegrept, ohne die Kommentare darueber zu
// lesen. Dieser Test macht die Begruendung zur Pflicht, damit die naechste
// Bestandsaufnahme sie findet, statt sie zu erraten.
//
// Er prueft NICHT, ob eine Entscheidung richtig ist — nur, dass sie getroffen
// und aufgeschrieben wurde.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function dateien(verzeichnis) {
  const raus = [];
  for (const eintrag of readdirSync(verzeichnis)) {
    if (eintrag === "node_modules" || eintrag === ".next" || eintrag.startsWith(".")) continue;
    const pfad = join(verzeichnis, eintrag);
    if (statSync(pfad).isDirectory()) raus.push(...dateien(pfad));
    else if (eintrag.endsWith(".ts") || eintrag.endsWith(".tsx")) raus.push(pfad);
  }
  return raus;
}

/**
 * Veraenderlicher Zustand im Modulscope — `let` oder eine Map/Set, die
 * beschrieben werden kann.
 *
 * Bewusst NICHT gemeldet werden unveraenderliche Nachschlagetabellen: ein
 * `const HARTE_TYPEN = new Set([...])` mit Literalen darin ist eine Konstante,
 * kein Zustand. Erkennbar daran, dass die Klammer im selben Ausdruck gefuellt
 * wird — ein leeres `new Set()` oder ein `let` ist es nicht.
 */
function findeZustand(quelle) {
  const treffer = [];
  const zeilen = quelle.split(/\r?\n/);
  for (let i = 0; i < zeilen.length; i++) {
    const z = zeilen[i];
    const istLet = /^(let|var) \w/.test(z);
    // LEERE Klammern am ZEILENENDE — das ist der Unterschied zwischen einer
    // Nachschlagetabelle und einem Zustand:
    //   const HART = new Set(["hit"]);          <- Konstante, wird nie beschrieben
    //   const zustand = new Map<string, X>();   <- Zustand, wird gefuellt
    //
    // Zwei Anlaeufe waren noetig. Erst scheiterte `<[^>]*>` an verschachtelten
    // Generics (Map<string, Record<string, X>> enthaelt selbst ein ">"), dann
    // fraß das greedy `<.*>` so weit, dass auch die LEERE Klammer als
    // "befuellt" galt und die Zeile wieder herausfiel. Beide Male fand die
    // Suche nur die fuenf let-Deklarationen — und haette ohne die Mindestzahl
    // unten trotzdem "alles begruendet" gemeldet.
    const istLeeresSet = /= new (Map|Set|WeakMap)(<.*>)?\(\);?\s*$/.test(z) && /^const \w/.test(z);
    if (!istLet && !istLeeresSet) continue;
    treffer.push({ zeile: i + 1, text: z.trim(), i });
  }
  return treffer;
}

/** Steht unmittelbar darueber ein erklaerender Kommentar? */
function hatBegruendung(zeilen, i) {
  // Bis zu 30 Zeilen zurueck, ueber Leerzeilen hinweg: die Begruendungen in
  // diesem Projekt sind lang, und zwischen Kommentar und Deklaration steht
  // manchmal eine Konstante (etwa die Cache-Frist).
  let gefunden = 0;
  for (let k = i - 1; k >= 0 && i - k <= 30; k--) {
    const z = zeilen[k].trim();
    if (z === "") continue;
    if (z.startsWith("//") || z.startsWith("*") || z.startsWith("/*")) {
      gefunden += z.replace(/^[/*\s]+/, "").length;
      continue;
    }
    // Zwischen Begruendung und Deklaration steht oft noch etwas, das zur
    // Sache gehoert: die Cache-Frist, ein Grenzwert, der Typ des Zustands.
    // Das beendet die Suche nicht — sonst gilt eine ausfuehrlich begruendete
    // Stelle als unbegruendet, nur weil ein `type Zustand = {...}` dazwischen
    // steht (genau so bei lib/llm/rueckfall.ts und lib/coach.ts).
    // Bewusst ENG: nur eine einzeilige Konstante oder eine Typdeklaration.
    // Ein Objektliteral zu ueberspringen waere zu grosszuegig — die Suche
    // liefe dann durch eine fremde Tabelle und rechnete DEREN Kommentar an.
    // Genau das ist beim ersten Versuch passiert (lib/engines/settings.ts:249
    // galt als begruendet, obwohl der Kommentar zur Tabelle darueber gehoert).
    if (/^(export )?(const|let) \w+[^{]*;$/.test(z)) continue;
    if (/^(export )?type \w/.test(z) || z === "};") continue;
    break;
  }
  // Eine Zeile "// Cache" ist keine Begruendung. Ein paar Saetze schon.
  return gefunden >= 80;
}

test("Jeder Zustand ausserhalb der Datenbank ist begruendet", async (t) => {
  const alle = [];
  for (const ordner of ["lib", "app", "db"]) {
    for (const pfad of dateien(join(WURZEL, ordner))) {
      const quelle = readFileSync(pfad, "utf8");
      const zeilen = quelle.split(/\r?\n/);
      for (const fund of findeZustand(quelle)) {
        alle.push({
          datei: pfad.slice(WURZEL.length).replace(/\\/g, "/"),
          ...fund,
          begruendet: hatBegruendung(zeilen, fund.i),
        });
      }
    }
  }

  await t.test("es gibt ueberhaupt welchen — sonst prueft der Test nichts", () => {
    // Sicherung gegen einen Regex, der irgendwann nichts mehr findet und
    // dadurch stillschweigend gruen wird.
    assert.ok(alle.length >= 8, `nur ${alle.length} Fundstellen — die Suche greift nicht mehr`);
  });

  await t.test("und jede einzelne traegt eine Begruendung", () => {
    const ohne = alle.filter((a) => !a.begruendet);
    assert.deepEqual(
      ohne.map((a) => `${a.datei}:${a.zeile}  ${a.text}`),
      [],
      "Zustand im Modulscope ohne erklaerenden Kommentar. Auf Vercel hat jede " +
        "Invocation ihren eigenen Speicher — schreib dazu, warum das hier " +
        "trotzdem richtig ist (oder leg den Zustand in die Datenbank).",
    );
  });
});
