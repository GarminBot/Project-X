// Dokument A, Abschnitt 1 Schritt 6 und Abschnitt 4: Kalender-Constraints.
//
// "Fixe Termine sind HARTE Constraints fuer die Plangenerierung, keine weichen
// Vorschlaege. Die Engine platziert Trainingseinheiten NUR in verfuegbare
// Zeitfenster - sie schlaegt nicht ein Training vor, das mit einem bekannten
// Fixtermin kollidiert, und ueberlaesst es nicht dem Athleten, das selbst zu
// bemerken."
//
// Zwei Luecken, beide von der Gegenpruefung belegt:
//
//   1. Die Pruefung war per Konstruktion IMMER wahr: `termine.length >= 0`.
//      Sobald ein Kalender verbunden war, galt Schritt 6 als erfuellt — auch
//      wenn keiner freigegeben ist. getCalendarEvents joint hart auf
//      readEnabled, `termine` bleibt dann leer, der Coach sieht keinen einzigen
//      belegten Abend und bekommt trotzdem NICHT die Anweisung nachzufragen.
//
//   2. Der TAEGLICHE Planungspfad (lib/planRoll.ts) reichte gar keinen Kalender
//      durch. Er ist der haeufigere von beiden — er haengt jeden Tag den neuen
//      Tag an und baut den nachrueckenden aus.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pruefeChecklist } from "../lib/planChecklist.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

/** Eine Eingabe, bei der nur der Kalender interessiert. */
const eingabe = (extra) => ({
  hatTrainingsalter: true,
  hatLevel: true,
  hatSport: true,
  hatGeburtsjahr: true,
  hatGewicht: true,
  hatGroesse: true,
  hatSchwellenwerte: true,
  hatLeistungsmesser: true,
  einheitenLetzte8Wochen: 20,
  hatSkelett: true,
  dokumenteImGedaechtnis: 1,
  kalenderFreigegeben: false,
  kalenderVerbunden: false,
  kuenftigeWettkaempfe: 1,
  hatAktuellenZustand: true,
  ...extra,
});

const schritt6 = (extra) => pruefeChecklist(eingabe(extra)).find((s) => s.nr === 6);

test("Schritt 6 unterscheidet die drei Kalender-Lagen", async (t) => {
  await t.test("freigegeben: erfuellt", () => {
    assert.equal(schritt6({ kalenderFreigegeben: true, kalenderVerbunden: true })?.erfuellt, true);
  });

  await t.test("verbunden, aber gesperrt: NICHT erfuellt", () => {
    // Der Kern des Fehlers: hier stand frueher "erfuellt", weil ein leeres
    // Termin-Array als Beleg durchging.
    const s = schritt6({ kalenderFreigegeben: false, kalenderVerbunden: true });
    assert.equal(s?.erfuellt, false);
  });

  await t.test("und nennt dann den Schalter, nicht die Rueckfrage", () => {
    // Wer seinen Kalender laengst hinterlegt hat, soll nicht aufgefordert
    // werden, seine Termine aufzuzaehlen — er braucht eine Freigabe.
    const s = schritt6({ kalenderFreigegeben: false, kalenderVerbunden: true });
    assert.match(s?.anweisung ?? "", /verbunden, aber nicht freigegeben/i);
    assert.match(s?.anweisung ?? "", /verbindungen/i);
  });

  await t.test("gar nicht verbunden: Rueckfrage nach festen Terminen", () => {
    const s = schritt6({ kalenderFreigegeben: false, kalenderVerbunden: false });
    assert.equal(s?.erfuellt, false);
    assert.match(s?.anweisung ?? "", /frag nach festen Terminen/i);
    assert.doesNotMatch(s?.anweisung ?? "", /verbindungen/i);
  });
});

test("die Pruefung haengt nicht mehr an der Terminanzahl", () => {
  // `Boolean(kalender && kalender.termine.length >= 0)` war immer wahr. Der
  // Ausdruck darf so nicht zurueckkommen.
  const s = ohneKommentare(lies("../lib/coach.ts"));
  assert.doesNotMatch(s, /termine\.length\s*>=\s*0/, "die immer-wahre Bedingung ist zurueck");
  assert.match(s, /kalenderFreigegeben:\s*\(kalender\?\.freigegeben\s*\?\?\s*0\)\s*>\s*0/);
});

test("der Planungspfad bekommt den Kalender", async (t) => {
  // Bis zum 12.11.2026 zwei Pfade (Neuaufbau und taeglicher Rolltag); seither plant
  // nur noch der Neuaufbau, auch als Wochenplanung (lib/planFenster.ts).
  for (const [name, pfad] of [["vollstaendiger Neuaufbau", "../lib/plan.ts"]]) {
    await t.test(name, () => {
      // Nicht ueber eine Block-Extraktion: der Aufruf enthaelt selbst geschweifte
      // Klammern (das catch), und jede Suche nach dem Objektende trifft sie.
      const s = ohneKommentare(lies(pfad));
      assert.match(s, /kalender:\s*await ladeKalenderFuerKontext/, `${pfad}: plant ohne Kalender`);
    });
  }

  await t.test("und ein Kalender-Ausfall haelt die Planung nicht auf", () => {
    // Ohne catch wuerde ein Anbieter-Fehler die ganze Neuplanung kippen —
    // ein blinder Plan ist besser als gar keiner.
    //
    // Ab dem AUFRUF suchen, nicht ab dem ersten Vorkommen: das erste ist die
    // Import-Zeile, und dahinter steht naturgemaess kein catch. Genau daran ist
    // die erste Fassung dieses Tests gescheitert — an sich selbst, nicht am Code.
    for (const pfad of ["../lib/plan.ts"]) {
      const s = ohneKommentare(lies(pfad));
      const i = s.indexOf("kalender: await ladeKalenderFuerKontext");
      assert.ok(i > 0, `${pfad}: kein Kalender-Aufruf`);
      assert.match(s.slice(i, i + 260), /\.catch\(/, `${pfad}: kein catch um den Kalender-Abruf`);
    }
  });
});
