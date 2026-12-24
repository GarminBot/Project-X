// Die Trittfrequenz wurde geschrieben und nie gelesen.
//
// Das Referenzdokument fuehrt sie ausdruecklicher als fast alles andere:
// Abschnitt 2.1 hat eine eigene Tabelle mit Zielbaendern, R-32 fuehrt sie im
// Step-Schema, und die Engine-Regel dort verlangt woertlich "Kadenz-Zielband
// als Teil der Session-Vorgabe ausgeben ... und bei der Execution-Auswertung
// (5.7) mit beruecksichtigen".
//
// Geschrieben hat lib/garminActivityDetail.ts sie seit jeher. Gelesen hat sie
// niemand — ein grep ueber lib/, app/ und components/ fand genau die eine
// Schreibstelle.
//
// ZWEI ENTSCHEIDUNGEN, die hier festgehalten werden:
//
//   - NUR NACH UNTEN gewarnt. Die Begruendung im Dokument ist einseitig: eine
//     niedrige Kadenz verlagert die Belastung auf die Muskulatur. Eine hohe ist
//     kein Problem.
//   - NICHT als Uhr-Ziel. Das SDK erlaubt GENAU EIN Ziel je Schritt
//     (WorkoutExecutableStepInput.target, Singular, selbst nachgelesen) — ein
//     Kadenz-Ziel verdraengte das Puls- oder Watt-Ziel. Das Dokument verlangt
//     ohnehin "ausgeben", nicht "als Ziel setzen".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { berechneExecution } from "../lib/execution.ts";

/** Eine lockere Einheit — belegt locker, nicht bloss dem Titel nach. */
function locker(zusatz = {}) {
  return {
    type: "running",
    durationMin: 60,
    distanceKm: 10,
    avgHr: 140,
    avgWatts: null,
    normalizedWatts: null,
    garminDetail: { trainingseffektAnaerob: 0.4, ...zusatz },
  };
}

const kadenzHinweis = (a) =>
  berechneExecution(a, null).hinweise.find((h) => /(Tritt|Schritt)frequenz/.test(h)) ?? null;

test("Trittfrequenz", async (t) => {
  await t.test("zu niedrig bei lockerem Lauf wird gemeldet", () => {
    const h = kadenzHinweis(locker({ trittfrequenz: 158 }));
    assert.ok(h, "kein Hinweis trotz 158 Schritte/min");
    assert.match(h, /^Schrittfrequenz 158/, "beim Laufen heisst sie Schrittfrequenz");
    assert.match(h, /170-180/, "das Zielband aus 2.1 fehlt");
    assert.match(h, /Muskulatur/, "die Begruendung des Dokuments fehlt");
  });

  await t.test("im Zielband passiert nichts", () => {
    assert.equal(kadenzHinweis(locker({ trittfrequenz: 176 })), null);
  });

  await t.test("eine HOHE Kadenz wird nie gemeldet", () => {
    // Die Begruendung in 2.1 ist einseitig — sie trifft nur den unteren Rand.
    assert.equal(kadenzHinweis(locker({ trittfrequenz: 195 })), null);
  });

  await t.test("Schritte pro Fuss werden erkannt und verdoppelt", () => {
    // Manche Geraete melden pro Fuss. 88 pro Fuss sind 176 gesamt und damit im
    // Band — ohne die Umrechnung waere das ein Fehlalarm bei einem Athleten,
    // der alles richtig macht.
    assert.equal(kadenzHinweis(locker({ trittfrequenz: 88 })), null);
    // 78 pro Fuss sind 156 gesamt — das ist wirklich zu niedrig.
    const h = kadenzHinweis(locker({ trittfrequenz: 78 }));
    assert.ok(h, "78 pro Fuss (=156) wurde nicht gemeldet");
    assert.match(h, /156/, "gemeldet wird der Wert pro Fuss statt gesamt");
  });

  await t.test("Rad hat ein eigenes Band", () => {
    const rad = { ...locker({ trittfrequenz: 72 }), type: "cycling" };
    const h = kadenzHinweis(rad);
    assert.ok(h, "72 U/min beim Rad wurde nicht gemeldet");
    assert.match(h, /85-95/);
    // Und keine Verdopplung: 72 ist beim Rad ein normaler Gesamtwert.
    assert.match(h, /^Trittfrequenz 72/);
  });

  await t.test("bei 88 U/min auf dem Rad passiert nichts (Regression)", () => {
    assert.equal(kadenzHinweis({ ...locker({ trittfrequenz: 88 }), type: "cycling" }), null);
  });

  await t.test("KEIN Hinweis ohne belegten Trainingseffekt", () => {
    // Der entscheidende Guard. lib/reds.ts haelt fest: ohne
    // trainingseffektAnaerob gilt JEDE Einheit ausser Titel-Treffern als
    // locker. Der Hinweis waere dann ausgerechnet bei der Intervalleinheit
    // ohne passenden Titel gefeuert — wo ein Kadenz-Durchschnitt ein
    // Mischwert ohne Aussage ist.
    const ohne = { ...locker({ trittfrequenz: 150 }), garminDetail: { trittfrequenz: 150 } };
    assert.equal(kadenzHinweis(ohne), null, "ohne Trainingseffekt wurde geurteilt");
  });

  await t.test("KEIN Hinweis bei einer harten Einheit", () => {
    const hart = locker({ trittfrequenz: 150, trainingseffektAnaerob: 3.2 });
    assert.equal(kadenzHinweis(hart), null, "bei einer harten Einheit wurde geurteilt");
  });

  await t.test("KEIN Hinweis fuer Sportarten ohne Band", () => {
    // 2.1 kennt nur Radsport/MTB und Laufen. MX ist zusaetzlich ueber Z.138
    // aus dem Zonenmodell ausgenommen.
    for (const type of ["mx", "swimming", "strength", "yoga"]) {
      assert.equal(kadenzHinweis({ ...locker({ trittfrequenz: 40 }), type }), null, `${type} bekam einen Hinweis`);
    }
  });

  await t.test("ohne Kadenz-Wert bleibt alles wie vorher (Regression)", () => {
    assert.equal(kadenzHinweis(locker()), null);
    assert.equal(kadenzHinweis({ ...locker(), garminDetail: null }), null);
  });
});

test("Kadenz als Uhr-Vorgabe", async (t) => {
  await t.test("sie steht in der description, NICHT als target", () => {
    const code = readFileSync(new URL("../lib/watchStepGen.ts", import.meta.url), "utf8");
    assert.match(code, /Kadenz-Zielband an die description/, "die Regel fehlt");
    assert.match(code, /85-95 U\/min/, "das Rad-Band fehlt");
    assert.match(code, /170-180 Schritte\/min/, "das Lauf-Band fehlt");
    assert.match(code, /ersetzt NIE ein target/, "die Abgrenzung zum target fehlt");
  });

  await t.test("das SDK traegt weiterhin nur EIN Ziel je Schritt", () => {
    // Die Begruendung fuer die Entscheidung. Aendert das SDK das, gehoert sie
    // neu bewertet — dieser Test faellt dann auf.
    const d = readFileSync(
      new URL("../node_modules/garmin-connect-sdk/dist/index.d.ts", import.meta.url),
      "utf8",
    );
    const i = d.indexOf("interface WorkoutExecutableStepInput");
    const block = d.slice(i, d.indexOf("}", i));
    assert.ok(i >= 0, "der Schritt-Typ ist nicht mehr auffindbar");
    assert.match(block, /target\?: WorkoutStepTarget;/, "das Ziel ist nicht mehr einzeln");
    assert.ok(!/targets\?:/.test(block), "das SDK kennt jetzt mehrere Ziele — Entscheidung neu bewerten");
    assert.match(block, /description\?: string;/, "die description ist weg — dann traegt die Regel nicht");
  });
});
