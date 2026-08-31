// Jeder Kontext-Aufrufer uebergibt das Mahlzeiten-Fenster.
//
// ── WOGEGEN DIESER TEST GEBAUT IST ─────────────────────────────────────────
//
// `mahlzeitenFenster` ist ein OPTIONALER Parameter von buildAthleteContext.
// Fehlt er, bekommt das Energieverfuegbarkeits-Screening eine leere Reihe und
// meldet dauerhaft "nicht beurteilbar" — ohne Fehler, ohne Typecheck-Meldung,
// ohne dass es irgendwo auffiele.
//
// Genau diese Fehlerklasse hat das Projekt schon zweimal bezahlt: die
// proaktiven Kanaele uebergaben `mealsToday` nicht und behaupteten "heute noch
// nichts erfasst", obwohl Mahlzeiten vorlagen; und die Plan-Erstellung bekam
// den Kalender nie. Beide Male war der Parameter optional, beide Male fiel es
// erst einem Nutzer auf.
//
// Der Test liest die Aufrufer aus dem QUELLTEXT, nicht aus einer gepflegten
// Liste — wer einen neuen Aufrufer schreibt, wird hier automatisch mitgeprueft.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

/** Alle .ts/.tsx unter lib/ und app/, ohne node_modules. */
function dateien(ordner, raus = []) {
  for (const name of readdirSync(ordner)) {
    if (name === "node_modules" || name === ".next") continue;
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) dateien(pfad, raus);
    else if (/\.(ts|tsx)$/.test(name)) raus.push(pfad);
  }
  return raus;
}

/**
 * Findet jeden buildAthleteContext-Aufruf und gibt seinen Argumentblock
 * zurueck — ueber Klammerzaehlung, damit verschachtelte Objekte und Aufrufe
 * nicht abschneiden.
 */
function aufrufe(quelle) {
  const raus = [];
  const marke = "buildAthleteContext({";
  let i = quelle.indexOf(marke);
  while (i >= 0) {
    let tiefe = 0;
    let j = i + marke.length - 1;
    for (; j < quelle.length; j++) {
      const z = quelle[j];
      if (z === "{" || z === "(") tiefe++;
      else if (z === "}" || z === ")") {
        tiefe--;
        if (tiefe === 0) break;
      }
    }
    raus.push(quelle.slice(i, j + 1));
    i = quelle.indexOf(marke, j);
  }
  return raus;
}

// Die Definition selbst ist kein Aufruf.
const AUSGENOMMEN = ["lib/coach.ts"];

test("jeder buildAthleteContext-Aufruf uebergibt mahlzeitenFenster", () => {
  const fehlend = [];
  let gefunden = 0;
  for (const pfad of [...dateien(join(WURZEL, "lib")), ...dateien(join(WURZEL, "app"))]) {
    const rel = pfad.slice(WURZEL.length).replace(/\\/g, "/").replace(/^\//, "");
    if (AUSGENOMMEN.includes(rel)) continue;
    const quelle = readFileSync(pfad, "utf8");
    if (!quelle.includes("buildAthleteContext({")) continue;
    for (const [n, block] of aufrufe(quelle).entries()) {
      gefunden++;
      if (!block.includes("mahlzeitenFenster")) fehlend.push(`${rel} (Aufruf ${n + 1})`);
    }
  }
  assert.ok(gefunden >= 10, `nur ${gefunden} Aufrufe gefunden — die Suche greift nicht mehr`);
  assert.deepEqual(
    fehlend,
    [],
    `Diese Aufrufer uebergeben mahlzeitenFenster nicht. Ohne es ist das ` +
      `Energieverfuegbarkeits-Screening dort blind:\n  ` +
      fehlend.join("\n  "),
  );
});

test("die Fensterbreite deckt beide Vergleichsfenster ab", async () => {
  const { MAHLZEITEN_FENSTER_TAGE } = await import("../lib/mahlzeitenFenster.ts");
  const { ZUFUHR_FENSTER_TAGE } = await import("../lib/reds.ts");
  // signalZufuhr vergleicht das aktuelle Fenster mit dem davor und laesst den
  // laufenden Tag aus. Ist das Fenster zu kurz, faellt der Vergleich still weg.
  assert.equal(MAHLZEITEN_FENSTER_TAGE, 1 + 2 * ZUFUHR_FENSTER_TAGE);
});

test("niemand holt die Tagesmahlzeiten mehr getrennt fuer den Kontext", () => {
  // Zwei Abfragen zu verschiedenen Zeitpunkten koennen unterschiedliche Zeilen
  // sehen — dann steht im selben Prompt eine andere Tagessumme als in der
  // Reihe. lib/mealTool.ts ist ausgenommen: es schreibt Mahlzeiten und
  // braucht den Tag fuer die Rueckmeldung, nicht fuer den Kontext.
  const erlaubt = ["lib/mealTool.ts", "lib/repo.ts", "lib/kontextBausteine.ts"];
  const treffer = [];
  for (const pfad of [...dateien(join(WURZEL, "lib")), ...dateien(join(WURZEL, "app"))]) {
    const rel = pfad.slice(WURZEL.length).replace(/\\/g, "/").replace(/^\//, "");
    if (erlaubt.includes(rel)) continue;
    const quelle = readFileSync(pfad, "utf8");
    if (/getMealsForDay\s*\(/.test(quelle)) treffer.push(rel);
  }
  assert.deepEqual(treffer, [], `getMealsForDay statt ladeMahlzeitenFenster in:\n  ${treffer.join("\n  ")}`);
});
