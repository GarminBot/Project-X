// Kontext-Paritaet der proaktiven Pfade — ein VERDRAHTUNGS-Waechter.
//
// Der gemeldete Fall (30.08.): "bei automatischen Antworten bekommt der Bot
// nicht den vollstaendigen Kontext". Stimmte teilweise — die vier Pfade
// bauten denselben Athletenkontext mit leicht verschiedenen Zutaten: der
// Gesundheitsalarm sah weder Garmin-Kennzahlen noch Mahlzeiten, der
// Naehrstoff-Check kein Soll-Ist, die Nachricht nach dem Training keinen
// Kalender. Jede Luecke war fuer sich harmlos entstanden ("braucht der Pfad
// nicht") und in Summe genau das gemeldete Gefuehl.
//
// Diese Tests lesen den QUELLTEXT statt Code auszufuehren — bewusst: die
// vollstaendige Ausfuehrung der Pfade braucht Modell und Datenbank, und der
// Fehlerfall hier ist immer derselbe (ein Parameter fehlt im
// buildAthleteContext-Aufruf). Ein Text-Waechter findet genau das, und wer
// einen Parameter BEWUSST entfernt, muss diesen Test anfassen und begruendet
// damit die Ausnahme sichtbar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Die Standard-Zutaten, die JEDER proaktive Prosa-/Urteils-Pfad dem
// Kontext mitgeben muss.
// "geplant" seit dem 10.09.2026: die schon eingeplanten Nachrichten kannte
// nur das Werkzeug. Der Coach MUSSTE schedule_message rufen, um nachzusehen —
// und genau dieser Nachsehen-Aufruf hat an dem Tag die Morgennachricht
// gekostet (siehe tests/proaktivEntwurf.test.mjs).
// NICHT hier, aber dieselbe Fehlerklasse: der juengste GESPRAECHSVERLAUF.
// Er gehoert nicht in buildAthleteContext (im Chat ist er die echte
// Nachrichten-Struktur), sondern als eigener Block daneben — geprueft in
// tests/proaktivVerlauf.test.mjs. Der gemeldete Fall vom 16.09.2026 lief
// nach demselben Muster: eine Zutat fehlte, jede Luecke fuer sich harmlos
// begruendet.
const ZUTATEN = ["garmin", "adherence", "weather", "kalender", "mealsToday", "geplant"];

const PFADE = [
  ["lib/briefing.ts", "Morgengruss"],
  ["lib/sync.ts", "Post-Workout"],
  ["lib/healthAlert.ts", "Gesundheitsalarm"],
  ["lib/nutrition.ts", "Naehrstoff-Check"],
];

for (const [datei, name] of PFADE) {
  test(`${name} (${datei}): alle Standard-Zutaten im Kontext`, () => {
    const quelle = lies(datei);
    assert.ok(quelle.includes("buildAthleteContext"), "der Pfad baut gar keinen Kontext mehr — Waechter anpassen");
    for (const z of ZUTATEN) {
      // Als Property im Aufruf (Kurzform `kalender` oder `kalender:` reicht) —
      // grob, aber genau die Fehlerklasse: der Parameter fehlt komplett.
      assert.ok(
        new RegExp(`buildAthleteContext\\(\\{[\\s\\S]{0,2500}?[,{\\s]${z}[,:\\s]`).test(quelle),
        `${name}: "${z}" fehlt im buildAthleteContext-Aufruf`,
      );
    }
  });
}

test("die drei Prosa-Pfade benutzen die geteilte Werkzeug-Runde", () => {
  for (const datei of ["lib/briefing.ts", "lib/sync.ts", "lib/healthAlert.ts"]) {
    const quelle = lies(datei);
    assert.ok(quelle.includes("proaktiveWerkzeugRunde"), `${datei}: nutzt die geteilte Runde nicht`);
    assert.ok(quelle.includes("PROAKTIV_WERKZEUG_HINWEIS"), `${datei}: der Handeln-Hinweis fehlt im Prompt`);
  }
});

test("Naehrstoff-Check und Zweitmeinung bleiben BEWUSST ohne Werkzeuge (Schema-Antwort)", () => {
  // Ihre Ausgabe ist ein Urteil nach festem Schema — die Aktion IST die
  // Nachricht, und alles Lesbare steht im Kontext. Taucht hier ploetzlich
  // eine Werkzeug-Runde auf, ist das eine bewusste Design-Aenderung und
  // dieser Test ihr Merkposten.
  assert.ok(!lies("lib/nutrition.ts").includes("proaktiveWerkzeugRunde"));
  assert.ok(!lies("lib/zweitmeinung.ts").includes("proaktiveWerkzeugRunde"));
});
