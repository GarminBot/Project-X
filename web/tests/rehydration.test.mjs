// Wie viel nach einer Einheit nachzutrinken ist — und vor allem: wie viel NICHT.
//
// ── DER VORFALL ────────────────────────────────────────────────────────────
// Gemeldet am 03.09.2026: "letztes mal war ich 115km radfahren, dann hat er
// mir nachher gesagt, ich solle noch 6l fluessigkeit trinken?! nach 6l ist man
// fast tot."
//
// Nachgerechnet mit den echten Werten der Fahrt (291 Min, 26 Grad) stand
// woertlich im Post-Training-Prompt:
//   "Rehydration fuer diese Einheit: 3650-6050 ml nachtrinken"
//
// Die Ursache war eine Verwechslung, keine kaputte Rechnung: trainingsZuschlag
// liefert den SCHWEISSVERLUST — im Dokument ausdruecklich ein Baustein des
// TAGESbedarfs (14.2.1 Punkt 3) — und renderRehydration etikettierte ihn als
// Nachholmenge DANACH. Der Athlet hat unterwegs aber bereits getrunken.
//
// Abschnitt 14.2 warnt woertlich vor genau dem: "Zu viel Trinken relativ zum
// tatsaechlichen Verlust ist ein reales Risiko (Hyponatriaemie) - die App
// sollte nicht pauschal 'mehr trinken' empfehlen."
//
// ── WARUM EINE HARTE OBERGRENZE IM CODE STEHT ──────────────────────────────
// Der Magen entleert hoechstens rund 1 l/h. Was darueber empfohlen wird, kann
// der Koerper gar nicht aufnehmen und erhoeht nur das Risiko. Diese Schranke
// darf deshalb NICHT davon abhaengen, ob ein Modell eine Prompt-Regel befolgt
// — dieselbe Trennung wie bei lib/healthLimits.ts fuer eingehende Messwerte.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_NACHHOL_ML_PRO_STUNDE,
  NACHHOL_FENSTER_STUNDEN,
  nachholBedarf,
  renderRehydration,
  trainingsZuschlag,
} from "../lib/hydration.ts";

const warm = { tempC: 26, feuchtePct: null, quelle: "wetterdienst", indoor: false };
const heiss = { tempC: 33, feuchtePct: null, quelle: "wetterdienst", indoor: false };
const OBERGRENZE = MAX_NACHHOL_ML_PRO_STUNDE * NACHHOL_FENSTER_STUNDEN;

test("DER VORFALL: die 115-km-Fahrt empfiehlt keine 6 Liter mehr", () => {
  const n = nachholBedarf(291, warm);
  assert.ok(n, "keine Empfehlung berechnet");
  assert.ok(
    n.maxMl <= 3200,
    `${n.maxMl} ml wuerden dem Athleten wieder als Nachholmenge angeboten (vorher: 6050).`,
  );
  // Der Schweissverlust selbst bleibt unveraendert — er ist nicht falsch,
  // er war nur falsch etikettiert.
  assert.equal(n.schweissMaxMl, trainingsZuschlag(291, warm).maxMl);
  assert.ok(n.maxMl < n.schweissMaxMl, "die Nachholmenge muss kleiner sein als der Schweissverlust");
});

test("die harte Obergrenze greift bei den gefaehrlichen Faellen", () => {
  // 6 h bei 33 Grad ergab vorher 15 Liter.
  for (const [dauer, bed, was] of [
    [360, heiss, "6 h bei 33 Grad"],
    [480, heiss, "8 h bei 33 Grad"],
    [600, heiss, "10 h Ultra bei 33 Grad"],
  ]) {
    const n = nachholBedarf(dauer, bed);
    assert.ok(n.maxMl <= OBERGRENZE, `${was}: ${n.maxMl} ml ueber der Grenze von ${OBERGRENZE}`);
    assert.equal(n.gedeckelt, true, `${was}: die Deckelung muss sichtbar sein`);
  }
});

test("es gibt KEINE Dauer und KEINE Temperatur, die die Grenze reisst", () => {
  // Erschoepfend statt stichprobenartig: die Schranke ist der Schutz, sie muss
  // ausnahmslos halten.
  let hoechste = 0;
  for (let dauer = 10; dauer <= 900; dauer += 10) {
    for (const temp of [5, 15, 20, 24, 26, 31, 33, 40, 45]) {
      for (const feuchte of [null, 50, 75, 95]) {
        const n = nachholBedarf(dauer, { tempC: temp, feuchtePct: feuchte, quelle: "wetterdienst", indoor: false });
        if (!n) continue;
        hoechste = Math.max(hoechste, n.maxMl);
        assert.ok(n.maxMl <= OBERGRENZE, `${dauer} Min bei ${temp} Grad: ${n.maxMl} ml`);
        assert.ok(n.minMl <= n.maxMl, "Untergrenze ueber Obergrenze");
      }
    }
  }
  assert.equal(hoechste, OBERGRENZE, "die Grenze sollte irgendwo auch tatsaechlich erreicht werden");
});

test("kurze Einheiten bleiben verhaeltnismaessig — keine Ueberkorrektur", () => {
  // Die Gefahr beim Deckeln ist, dass am anderen Ende Unsinn steht.
  const n = nachholBedarf(45, { tempC: 18, feuchtePct: null, quelle: "wetterdienst", indoor: false });
  assert.ok(n.maxMl >= 100 && n.maxMl <= 600, `45 Min locker ergeben ${n.maxMl} ml — das ist unplausibel.`);
  assert.equal(n.gedeckelt, false);
});

test("der Text sagt das Zeitfenster und nennt den Schweissverlust getrennt", () => {
  const t = renderRehydration(291, warm);
  assert.match(t, /ueber die naechsten 4 Stunden verteilt/, "ohne Zeitfenster liest sich das wie 'jetzt sofort'");
  assert.match(t, /Schweissverlust/, "die groessere Zahl gehoert erklaert, nicht verschwiegen");
  assert.match(t, /unterwegs schon getrunken/, "der Grund fuer die Differenz muss dastehen");
  assert.match(t, /NIE mehr empfehlen als hier steht/, "die Schranke gehoert auch in den Text");
});

test("bei gedeckelter Menge wird die Gefahr benannt, nicht nur die Zahl gekuerzt", () => {
  const t = renderRehydration(360, heiss);
  assert.match(t, /Hyponatri/, "eine stille Kuerzung erklaert dem Modell nicht, warum es nicht mehr empfehlen darf");
  assert.match(t, /800 ml\/h/);
});

test("Natrium ab 1 Liter, Wiegen ab 2 Stunden", () => {
  const lang = renderRehydration(291, warm);
  assert.match(lang, /Natrium/);
  assert.match(lang, /Wiegen vor und nach/, "14.2 verlangt die individuelle Messung als besseren Weg");

  const kurz = renderRehydration(45, { tempC: 18, feuchtePct: null, quelle: "wetterdienst", indoor: false });
  assert.ok(!kurz.includes("Wiegen"), "nach 45 Minuten ist Wiegen sinnlos");
});

test("REGRESSION: der Schweissverlust selbst ist unveraendert", () => {
  // trainingsZuschlag speist auch den Tagesbedarf (14.2.1). Dort ist die Zahl
  // richtig und darf durch diesen Fix nicht kleiner werden.
  assert.deepEqual(
    { min: trainingsZuschlag(291, warm).minMl, max: trainingsZuschlag(291, warm).maxMl },
    { min: 3650, max: 6050 },
  );
});

test("Leerfaelle liefern nichts statt einer Null-Empfehlung", () => {
  assert.equal(nachholBedarf(0, warm), null);
  assert.equal(renderRehydration(0, warm), null);
  assert.equal(nachholBedarf(-30, warm), null);
});
