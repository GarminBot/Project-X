// R-50 (Framework 5.8): der Morgenbericht zeigt IMMER die Rohwerte.
//
// "Der Morgenbericht zeigt immer, wenn verfuegbar, die tatsaechlichen Rohwerte,
// nicht nur die daraus abgeleitete Einschaetzung: HRV-Wert (+ Abweichung von
// Baseline), Ruhepuls (+ Abweichung von Baseline), Schlafdauer in Stunden,
// Schlafqualitaets-Score (falls vom Geraet geliefert). Erst danach die
// Einschaetzung. Prinzip: Der Athlet sieht immer, worauf sich die Einschaetzung
// des Coaches stuetzt - nicht nur das Ergebnis."
//
// Zwei Dinge fehlten dafuer:
//   1. Der Schlafqualitaets-Score wurde nie gerendert, obwohl er seit dem
//      Schlafphasen-Ausbau in health_metrics.sleep_detail liegt.
//   2. Die Anweisung an das Modell lautete "Nenn hoechstens zwei Zahlen" —
//      das machte R-50 arithmetisch unmoeglich (die Regel verlangt vier bis
//      sechs Rohwerte). Die Zwei-Zahlen-Regel gilt weiterhin im CHAT, wo der
//      Coach eine Frage beantwortet; hier legt er seine Datenbasis offen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rohwerteZeilen, fehlendeNachtwerteZeile, OHNE_NACHT_ZEILE } from "../lib/briefing.ts";

/** Fuenf Vergleichstage sind das Minimum fuer eine "Norm" — darunter gibt es keine. */
const basis = (werte) => werte.map((w) => ({ sleepHours: w.s, restingHr: w.r, hrv: w.h }));
const NORMAL = basis([
  { s: 7.0, r: 50, h: 60 },
  { s: 7.0, r: 50, h: 60 },
  { s: 7.0, r: 50, h: 60 },
  { s: 7.0, r: 50, h: 60 },
  { s: 7.0, r: 50, h: 60 },
]);

test("R-50: alle vier Rohwerte erscheinen", async (t) => {
  const zeilen = rohwerteZeilen(
    {
      sleepHours: 8.4,
      restingHr: 45,
      hrv: 72,
      // DIE FORM, DIE WIRKLICH IN health_metrics.sleep_detail STEHT — in der
      // Produktionsdatenbank nachgesehen. Die erste Fassung dieses Tests nahm
      // die ROHE Garmin-Antwort (dailySleepDTO.sleepScores.overall.value), die
      // dort nie vorkommt: gespeichert wird das ERGEBNIS von parseSchlafDetail.
      // Der Test war gruen, der Code fand in Produktion trotzdem nie einen Score.
      sleepDetail: { score: 92, remMin: 172, tiefMin: 112, wachMin: 3, leichtMin: 290, scoreLabel: "EXCELLENT" },
    },
    NORMAL,
  );
  const text = zeilen.join(" | ");

  await t.test("Schlafdauer", () => assert.match(text, /Schlaf 8\.4 h/));
  await t.test("Schlafqualitaets-Score — der bisher fehlte", () => assert.match(text, /Schlafscore 92 \(EXCELLENT\)/));
  await t.test("Ruhepuls", () => assert.match(text, /Ruhepuls 45 bpm/));
  await t.test("HRV", () => assert.match(text, /HRV 72 ms/));
});

test("R-50: die Abweichung steht dabei, nicht nur der Wert", async (t) => {
  const zeilen = rohwerteZeilen({ sleepHours: 8.4, restingHr: 45, hrv: 72 }, NORMAL);
  const text = zeilen.join(" | ");

  await t.test("Schlaf: +1.4 gegen die Norm", () => assert.match(text, /\+1\.4 gegen seine Norm 7\.0 h/));
  await t.test("Ruhepuls: -5 gegen die Norm", () => assert.match(text, /-5 gegen seine Norm 50 bpm/));
  await t.test("HRV: +12 gegen die Norm", () => assert.match(text, /\+12 gegen seine Norm 60 ms/));

  await t.test("das Vorzeichen ist da — sonst muesste der Athlet subtrahieren", () => {
    // Genau der Punkt der Regel: Wert und Norm nebeneinander reichten nicht,
    // das Modell musste die Richtung selbst erschliessen.
    assert.ok(text.includes("+") && text.includes("-"), text);
  });
});

test("Rauschen wird nicht als Signal ausgegeben", () => {
  // Eine Abweichung unter einer halben Einheit ist Messrauschen. Sie als
  // "+0.2 gegen deine Norm" auszuweisen wuerde Bedeutung vortaeuschen.
  const text = rohwerteZeilen({ sleepHours: 7.2, restingHr: 50, hrv: 60 }, NORMAL).join(" | ");
  assert.match(text, /Schlaf 7\.2 h \(wie seine Norm\)/);
  assert.match(text, /Ruhepuls 50 bpm \(wie seine Norm\)/);
});

test("Was fehlt, wird weggelassen — nicht erfunden", async (t) => {
  await t.test("ohne HRV keine HRV-Zeile", () => {
    const text = rohwerteZeilen({ sleepHours: 8.0, restingHr: 45 }, NORMAL).join(" | ");
    assert.doesNotMatch(text, /HRV/);
    assert.match(text, /Schlaf/);
  });

  await t.test("ohne Score keine Score-Zeile", () => {
    const text = rohwerteZeilen({ sleepHours: 8.0 }, NORMAL).join(" | ");
    assert.doesNotMatch(text, /Schlafscore/);
  });

  await t.test("gar keine Daten ergeben gar keine Zeilen", () => {
    assert.deepEqual(rohwerteZeilen(undefined, NORMAL), []);
    assert.deepEqual(rohwerteZeilen({}, NORMAL), []);
  });

  await t.test("unter fuenf Vergleichstagen gibt es keine Norm", () => {
    // Ein Schnitt aus zwei Tagen ist keine Baseline. Dann steht der nackte
    // Wert da, ohne eine Abweichung zu behaupten.
    const text = rohwerteZeilen({ sleepHours: 8.4, restingHr: 45 }, NORMAL.slice(0, 2)).join(" | ");
    assert.match(text, /Schlaf 8\.4 h$|Schlaf 8\.4 h \|/);
    assert.doesNotMatch(text, /Norm/);
  });
});

test("ein vorlaeufiger Schlafwert bleibt als solcher gekennzeichnet", () => {
  // Der real gemeldete Schaden: "nur 4.1 h Schlaf" als Tatsache, waehrend die
  // Uhr die Nacht noch korrigierte (endgueltig 10.3 h).
  const text = rohwerteZeilen({ sleepHours: 4.1, sleepStatus: "AUTO_TENTATIVE" }, NORMAL).join(" | ");
  assert.match(text, /vorlaeufig/);
  assert.match(text, /AUTO_TENTATIVE/);
});

test("die Anweisung an das Modell passt zur Regel", async (t) => {
  const s = readFileSync(new URL("../lib/briefing.ts", import.meta.url), "utf8");
  const ohneKommentare = s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

  await t.test("die Zwei-Zahlen-Grenze ist raus", () => {
    // Sie machte R-50 unmoeglich: vier bis sechs Rohwerte gegen "hoechstens zwei".
    assert.doesNotMatch(ohneKommentare, /Nenn hoechstens zwei Zahlen/);
  });

  await t.test("Ziffern statt ausgeschriebener Zahlen bleibt", () => {
    // Der andere Teil derselben Zeile war richtig und muss stehen bleiben —
    // "acht vier stunden schlaf" war ein real gemeldeter Fehler.
    assert.match(ohneKommentare, /IMMER als Ziffern/);
  });

  await t.test("das Modell wird auf die Rohwerte verpflichtet", () => {
    assert.match(ohneKommentare, /JEDEN Rohwert/);
    assert.match(ohneKommentare, /R-50/);
  });
});

test("die Ruhepuls-Norm mischt keine Messmethoden", async (t) => {
  // Der Ruhepuls kommt aus zwei Quellen: Garmins gerechneter Wert ("device")
  // und unsere Naeherung ueber das Tagesminimum ("estimated_min_hr"). Ihr
  // systematischer Unterschied liegt belegt bei 4-6 bpm.
  //
  // Ohne Filter erscheint dieser Methodenbruch als Abweichung DES ATHLETEN —
  // genau der Vorfall, bei dem die Trainingsbereitschaft auf 7 von 100 fiel,
  // obwohl der Ruhepuls nie gestiegen war. Der Morgengruss war die einzige
  // Rechenstelle ohne diesen Filter, und ausgerechnet er zeigt den Wert dem
  // Athleten als Beleg fuer das Urteil (R-50).
  const gemischt = [
    ...Array.from({ length: 5 }, () => ({ restingHr: 47, restingHrMethod: "device" })),
    ...Array.from({ length: 25 }, () => ({ restingHr: 42, restingHrMethod: "estimated_min_hr" })),
  ];

  await t.test("nur die Tage derselben Methode zaehlen", () => {
    const text = rohwerteZeilen({ restingHr: 47, restingHrMethod: "device" }, gemischt).join(" | ");
    assert.match(text, /Ruhepuls 47 bpm \(wie seine Norm\)/, text);
  });

  await t.test("ohne Filter waere es ein erfundenes Signal", () => {
    // Gegenprobe: ueber alle 30 Tage gemittelt ergibt 42.8 — daraus wuerde
    // "+4 gegen seine Norm 43", also eine Verschlechterung, die es nicht gibt.
    const alle = gemischt.reduce((a, h) => a + h.restingHr, 0) / gemischt.length;
    assert.ok(Math.abs(47 - alle) > 3, `der Testfall traegt nicht: Differenz nur ${(47 - alle).toFixed(1)}`);
  });

  await t.test("eine ECHTE Abweichung wird weiterhin gemeldet", () => {
    // Der Filter darf nicht alles glattbuegeln: gleiche Methode, echter Anstieg.
    const gleich = Array.from({ length: 10 }, () => ({ restingHr: 45, restingHrMethod: "device" }));
    const text = rohwerteZeilen({ restingHr: 53, restingHrMethod: "device" }, gleich).join(" | ");
    assert.match(text, /\+8 gegen seine Norm 45 bpm/, text);
  });

  await t.test("bleiben nach dem Filter zu wenige Tage, gibt es keine Norm", () => {
    // Direkt nach einer Umstellung ist das der Normalfall — dann steht der
    // nackte Wert da, statt eine Abweichung gegen zwei Tage zu behaupten.
    const fast_alle_andere = [
      { restingHr: 47, restingHrMethod: "device" },
      ...Array.from({ length: 25 }, () => ({ restingHr: 42, restingHrMethod: "estimated_min_hr" })),
    ];
    const text = rohwerteZeilen({ restingHr: 47, restingHrMethod: "device" }, fast_alle_andere).join(" | ");
    assert.doesNotMatch(text, /Norm/, text);
  });
});

test("der Score wird aus der GESPEICHERTEN Form gelesen, nicht aus der rohen", async (t) => {
  const NORM5 = NORMAL;

  await t.test("gespeicherte Form (so steht es in der Datenbank)", () => {
    const text = rohwerteZeilen(
      { sleepHours: 7.5, sleepDetail: { score: 75, scoreLabel: "FAIR", tiefMin: 75 } },
      NORM5,
    ).join(" | ");
    assert.match(text, /Schlafscore 75 \(FAIR\)/);
  });

  await t.test("ohne Label nur die Zahl", () => {
    const text = rohwerteZeilen({ sleepHours: 7.5, sleepDetail: { score: 61, scoreLabel: null } }, NORM5).join(" | ");
    assert.match(text, /Schlafscore 61/);
    assert.doesNotMatch(text, /Schlafscore 61 \(/);
  });

  await t.test("score null heisst keine Zeile", () => {
    // Kommt real vor: eine Nacht, fuer die die Uhr keinen Score gerechnet hat.
    const text = rohwerteZeilen({ sleepHours: 7.5, sleepDetail: { score: null, remMin: 132 } }, NORM5).join(" | ");
    assert.doesNotMatch(text, /Schlafscore/);
  });

  await t.test("die rohe Anbieter-Form geht als Rueckfall trotzdem durch", () => {
    const text = rohwerteZeilen(
      { sleepHours: 7.5, sleepDetail: { dailySleepDTO: { sleepScores: { overall: { value: 82 } } } } },
      NORM5,
    ).join(" | ");
    assert.match(text, /Schlafscore 82/);
  });
});

test("fehlt die Nacht von heute, sagt eine Zeile, dass keine Vortagswerte als die Nacht gelten", () => {
  // Analyse aller Chats vom 15.11.2026: die Uhr hatte noch nicht synchronisiert, und der
  // Morgengruss nannte Schlaf und Ruhepuls von gestern als die von heute.
  assert.match(fehlendeNachtwerteZeile(undefined), /noch nicht uebertragen/);
  assert.match(fehlendeNachtwerteZeile({}), /auch nicht die der Vortage/);
  assert.match(fehlendeNachtwerteZeile({ sleepHours: 7.2, restingHr: 50 }), /fehlt noch: HRV\./);
  assert.match(fehlendeNachtwerteZeile({ restingHr: 50, hrv: 60 }), /fehlt noch: Schlaf\./);
  assert.equal(fehlendeNachtwerteZeile({ sleepHours: 7.2, restingHr: 50, hrv: 60 }), null, "alles da: keine Zeile");
  // Verdrahtet: die Zeile steht unter den Morgenzahlen des Grusses.
  const quelle = readFileSync(new URL("../lib/briefing.ts", import.meta.url), "utf8");
  // Seit R-143 (23.12.2026) hat die ganz fehlende Nacht ihre eigene Zeile, mit derselben Zusage. Seit R-141
  // (24.12.2026) steht keine da, wenn er heute schon mit ihm ueber die Nacht gesprochen hat.
  assert.match(quelle, /const fehlt = (?:ohneNacht \? OHNE_NACHT_ZEILE : )?(?:nachtGesagt \? null : )?fehlendeNachtwerteZeile\(heute\);\s*if \(fehlt\) zeilen\.push\(fehlt\);/);
  assert.match(OHNE_NACHT_ZEILE, /Vortag/, "auch sie verbietet die Werte der Vortage");
  // Pruefer 16.11.2026: der zweite Versuch (nach max_tokens oder leerer Antwort) verlangte
  // alle vier Werte «vollstaendig» und hob die Zeile damit wieder auf.
  assert.match(quelle, /Morgenzahlen von heute \(Schlaf, Score, Ruhepuls, HRV\), soweit sie vorliegen/);
  assert.doesNotMatch(quelle, /die Morgenzahlen \(Schlaf, Score, Ruhepuls, HRV\) gehoeren trotzdem vollstaendig hinein/);
});
