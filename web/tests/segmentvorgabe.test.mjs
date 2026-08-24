// Der Tempo-/Puls-Check verglich eine SEGMENT-Vorgabe mit einem
// Einheiten-Durchschnitt — und meldete deshalb korrekt geplante Intervalle
// als Fehler.
//
// `g.medianPace` ist der Median ueber `avgPaceMinPerKm` GANZER Einheiten,
// Ein- und Auslaufen eingerechnet. Der Plantext einer Intervalleinheit nennt
// die Zielpace DER INTERVALLE. `paceAus` greift jede Angabe im Text, und
// bewusst gewinnt die am weitesten abweichende.
//
// AN ZWEI VON VIER PRODUKTIONSKONTEN LIVE GEMESSEN, beide als "warnung":
//   erich: "Zieltempo 4:48/km, real laeufst du 5:51/km"
//   fynn:  "Zieltempo 4:15/km, real laeufst du 5:48/km"
// Beide Plaene sind richtig. Bei fynn stand im selben Satz, dass der Wert aus
// einem Feldtest von vor elf Tagen stammt.
//
// Die Fixtures unten sind die ECHTEN Produktionstexte, wortgleich.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pruefePlan } from "../lib/planSanity.ts";

/** Die echte Form aus lib/trainingsRealitaet.ts — nicht erfunden. */
const realitaet = (gruppen) => ({
  tage: 60,
  einheiten: 40,
  minutenProWoche: 300,
  laengsteEinheitMin: 120,
  gruppen,
  hardware: { radPowermeter: false, laufLeistung: false },
});

// Erichs reale Lage: Median "moderat" beim Laufen 5:51/km ueber 44 Einheiten.
const LAUF_MODERAT = realitaet([
  { sport: "run", band: "moderat", anzahl: 44, medianPace: 5.85, medianHf: 152, medianDauer: 45, maxDauer: 180, schwellenBasis: "gemessen" },
]);
const LAUF_LOCKER = realitaet([
  { sport: "run", band: "locker", anzahl: 30, medianPace: 5.6, medianHf: 132, medianDauer: 60, maxDauer: 180, schwellenBasis: "gemessen" },
]);

const tag = (o) => ({
  date: "2026-08-25",
  durationMin: 45,
  watchSport: "running",
  ...o,
});
const arten = (b, art) => b.filter((x) => x.art === art);

test("die zwei echten Produktionsfaelle melden nicht mehr", async (t) => {
  await t.test("Intervalle mit Ein- und Auslaufen (erich, wortgleich)", () => {
    const b = pruefePlan(
      [
        tag({
          title: "Schwelleneinheit Lauf",
          sessionTyp: "schwelle",
          detail:
            "Erste Schwelleneinheit nach dem Feldtest 23.08. 15 Min locker einlaufen, 4x4 Min bei Schwellenpace ~4:48/km (Pace als Klammer, Puls steuert: Ziel-HF nahe LTHR 160, RPE 7-8), 3 Min Trabpause, 10 Min Auslaufen.",
        }),
      ],
      LAUF_MODERAT,
      {},
    );
    // 4:48 gilt fuer 16 der 41 Minuten — der Rest ist Ein- und Auslaufen.
    assert.equal(arten(b, "tempo").length, 0, `gemeldet: ${JSON.stringify(b)}`);
    assert.equal(arten(b, "puls").length, 0, "die Ziel-HF gilt genauso nur fuer die Intervalle");
  });

  await t.test("Intervalle mit Mal-Zeichen statt x (fynn, wortgleich)", () => {
    const b = pruefePlan(
      [
        tag({
          title: "Schwelleneinheit Lauf",
          sessionTyp: "schwelle",
          detail:
            "Deine Schwellenpace ist seit dem FTP-Test vom 17.08. neu bestätigt: 4:15–4:18 min/km bei LTHR 184 bpm (nicht mehr der alte Wert). 15 min Einlaufen locker, dann Hauptteil 4×6 min bei 4:15–4:18 min/km mit 2 min Trabpause dazwischen, 10 min Auslaufen.",
        }),
      ],
      LAUF_MODERAT,
      {},
    );
    assert.equal(arten(b, "tempo").length, 0, `gemeldet: ${JSON.stringify(b)}`);
  });
});

test("es reicht NICHT, auf z1z2 zu beschraenken", async (t) => {
  // Ein progressiver Longrun und Steigerungen am Ende einer lockeren Einheit
  // sind ebenfalls Segment-Vorgaben — und beide sind Standardelemente, die der
  // Plan-Prompt selbst als Beispiel nennt.
  for (const [name, detail] of [
    [
      "Longrun mit Endbeschleunigung",
      "90 Min ruhig bei 5:35-5:50 min/km, die letzten 10 Min mit Endbeschleunigung auf 4:45 min/km.",
    ],
    [
      "Steigerungen am Ende",
      "45-50 Min locker bei 5:40-5:55 min/km, danach 6x100m Steigerungen mit vollständiger Erholung, zum Schluss 3:50 min/km.",
    ],
  ]) {
    await t.test(name, () => {
      const b = pruefePlan([tag({ title: name, sessionTyp: "z1z2", detail })], LAUF_LOCKER, {});
      assert.equal(arten(b, "tempo").length, 0, `gemeldet: ${JSON.stringify(b)}`);
    });
  }
});

test("der eigentliche Zweck bleibt erhalten", async (t) => {
  // Der gemeldete Kernfehler: "Trainingspaces, die nicht zum tatsaechlichen,
  // seit Jahren etablierten Leistungsniveau passen". Bei einer DURCHGEHENDEN
  // Einheit ist die Durchschnittspace der Einheit die Zielpace — dort ist der
  // Vergleich gueltig, und dort muss er weiter greifen.
  await t.test("durchgehende lockere Einheit, deutlich zu schnell vorgegeben", () => {
    const b = pruefePlan(
      [
        tag({
          title: "Lockerer Dauerlauf",
          sessionTyp: "z1z2",
          detail: "60 Min gleichmässig locker bei 4:30-4:40 min/km, Kadenz 175-180 Schritte/min.",
        }),
      ],
      LAUF_LOCKER,
      {},
    );
    const t1 = arten(b, "tempo");
    assert.equal(t1.length, 1, "genau hier soll der Check greifen");
    assert.equal(t1[0].stufe, "warnung");
    // Gemeldet wird das BESSER passende Ende des Bandes (4:40), nicht das
    // schlechtere. Auch das liegt noch 21 % daneben — das ganze Band ist zu
    // schnell, und genau das ist die Aussage.
    assert.match(t1[0].text, /Zieltempo 4:40/);
    assert.match(t1[0].text, /5:36/);
  });

  await t.test("durchgehende Einheit mit passender Vorgabe meldet nichts", () => {
    const b = pruefePlan(
      [
        tag({
          title: "Lockerer Dauerlauf",
          sessionTyp: "z1z2",
          detail: "60 Min gleichmässig locker bei 5:35-5:45 min/km.",
        }),
      ],
      LAUF_LOCKER,
      {},
    );
    assert.equal(arten(b, "tempo").length, 0);
  });

  await t.test("und der Puls einer durchgehenden Einheit ebenso", () => {
    // Der real gemessene Fall des vierten Produktionskontos: geplant wird ein
    // HOEHERER Puls, als er in dieser Intensitaet je faehrt.
    const b = pruefePlan(
      [
        tag({
          title: "Lockere Rad-Grundlage",
          sessionTyp: "z1z2",
          watchSport: "cycling",
          detail: "60 Min Z1/Z2: 5 Min Einrollen, 50 Min gleichmässig locker Ø Puls 130-145 bpm, 5 Min Ausrollen.",
        }),
      ],
      realitaet([{ sport: "ride", band: "locker", anzahl: 25, medianPace: null, medianHf: 121, medianDauer: 70, maxDauer: 180, schwellenBasis: "gemessen" }]),
      {},
    );
    // KEIN Befund — und das ist die Korrektur. Das untere Ende des Bandes
    // (130) liegt nur 7.4 % ueber seinen realen 121 bpm, also innerhalb der
    // Toleranz: die Vorgabe UEBERSCHNEIDET sich mit seiner Realitaet. Die
    // alte Regel meldete das obere Ende (145) und erzeugte damit an einem
    // Produktionskonto vier fast wortgleiche Warnungen fuer vier lockere
    // Ausfahrten, deren Vorgabe richtig war.
    assert.equal(arten(b, "puls").length, 0, `gemeldet: ${JSON.stringify(b)}`);
  });

  await t.test("liegt das GANZE Band daneben, meldet er weiterhin", () => {
    const b = pruefePlan(
      [
        tag({
          title: "Lockere Rad-Grundlage",
          sessionTyp: "z1z2",
          watchSport: "cycling",
          detail: "60 Min gleichmässig locker Ø Puls 150-165 bpm.",
        }),
      ],
      realitaet([{ sport: "ride", band: "locker", anzahl: 25, medianPace: null, medianHf: 121, medianDauer: 70, maxDauer: 180, schwellenBasis: "gemessen" }]),
      {},
    );
    const p = arten(b, "puls");
    assert.equal(p.length, 1);
    assert.equal(p[0].stufe, "warnung");
    assert.match(p[0].text, /Zielpuls 150 bpm/);
  });
});

test("die Erkennung trifft die Marker und nicht mehr", async (t) => {
  const mit = (detail, typ = "z1z2") =>
    arten(pruefePlan([tag({ title: "Einheit", sessionTyp: typ, detail })], LAUF_LOCKER, {}), "tempo").length;

  await t.test("Segment-Marker unterdruecken", () => {
    for (const d of [
      "6x1000m in 4:00 min/km",
      "4×6 min bei 4:15 min/km",
      "Intervalle bei 4:10 min/km",
      "danach Steigerungen auf 3:50 min/km",
      "mit Endbeschleunigung auf 4:20 min/km",
      "3 Min Trabpause, Tempo 4:05 min/km",
      "Fahrtspiel mit Abschnitten bei 4:15 min/km",
      "8 Wiederholungen à 400m in 3:55 min/km",
    ]) {
      assert.equal(mit(d), 0, `haette unterdrueckt sein muessen: ${d}`);
    }
  });

  await t.test("eine durchgehende Vorgabe wird NICHT unterdrueckt", () => {
    for (const d of [
      "60 Min gleichmässig bei 4:30 min/km",
      "Ruhig bei 4:35-4:40 min/km über die ganze Distanz",
      "90 Min im Grundlagenbereich, Zielpace 4:20 min/km, Kadenz 175-180 Schritte/min",
    ]) {
      assert.equal(mit(d), 1, `haette melden muessen: ${d}`);
    }
  });

  await t.test("Kadenz-Angaben allein loesen die Unterdrueckung nicht aus", () => {
    // "170-180 Schritte/min" enthaelt Zahlen, aber kein Segment.
    assert.equal(mit("60 Min locker bei 4:30 min/km, Kadenz 170-180 Schritte/min gesamt"), 1);
  });
});

test("ohne gemessenen Schwellenpuls fuer DIESE Sportart wird gar nicht verglichen", async (t) => {
  // Nachgestellt an einem Produktionskonto: Rad-Athlet ohne `lthrRide`. Dann
  // springt der LAUF-Schwellenwert ein — und weil Rad-Puls bei gleicher
  // relativer Intensitaet systematisch tiefer liegt, landen Pendelfahrt,
  // Rekom und Grundlage gemeinsam in "locker". Der Median dieser Mischgruppe
  // ist kein Ziel.
  const radTag = tag({
    title: "Lockere Rad-Grundlage",
    sessionTyp: "z1z2",
    watchSport: "cycling",
    detail: "60 Min gleichmässig locker Ø Puls 150-165 bpm.",
  });

  await t.test("mit Ersatzwert: kein Befund", () => {
    const b = pruefePlan(
      [radTag],
      realitaet([{ sport: "ride", band: "locker", anzahl: 25, medianPace: null, medianHf: 112, medianDauer: 70, maxDauer: 180, schwellenBasis: "ersatz" }]),
      {},
    );
    assert.equal(arten(b, "puls").length, 0, `gemeldet: ${JSON.stringify(b)}`);
  });

  await t.test("ganz ohne Schwellenwert ebenfalls nicht", () => {
    // Dann liefert bandVon fuer JEDE Einheit "locker" — die Gruppe enthaelt
    // auch die Tempolaeufe und ihr Median ist entsprechend verzerrt.
    const b = pruefePlan(
      [radTag],
      realitaet([{ sport: "ride", band: "locker", anzahl: 25, medianPace: null, medianHf: 112, medianDauer: 70, maxDauer: 180, schwellenBasis: "keine" }]),
      {},
    );
    assert.equal(arten(b, "puls").length, 0);
  });

  await t.test("mit gemessenem Wert sehr wohl", () => {
    const b = pruefePlan(
      [radTag],
      realitaet([{ sport: "ride", band: "locker", anzahl: 25, medianPace: null, medianHf: 112, medianDauer: 70, maxDauer: 180, schwellenBasis: "gemessen" }]),
      {},
    );
    assert.equal(arten(b, "puls").length, 1);
  });
});
