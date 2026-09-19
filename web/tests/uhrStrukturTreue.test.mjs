// Prueft die Struktur-Treue der Uhr-Schritte.
//
// DIE TEXTE SIND ECHT. Jeder Fall unten steht so in der Produktions-Datenbank
// (planned_workouts.detail) — abgeschrieben, nicht erfunden. Das ist der
// Unterschied zwischen "der Test passt zur Regex" und "die Regel haelt an
// echten Trainingstexten": ein Trainingstext steckt voller Zahlen, die keine
// Wiederholungen sind, und genau daran scheitert eine zu gierige Erkennung.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  geforderteWiederholungen,
  belastungsAbschnitte,
  pruefeStrukturTreue,
  strukturHinweisOderNull,
} from "../lib/uhrStrukturTreue.ts";

// ── DER GEMELDETE FALL ──────────────────────────────────────────────────────
// 19.09.2026, Fynn: "Lockere Einheit (LIT) + Antritte". Auf der Uhr standen
// warmup 10 / interval 28 / cooldown 10 — die sechs Antritte fehlten ganz.
const GEMELDET_TEXT =
  "Ankereinheit ist morgen der Feldtest — heute wird nur gefördert, nicht gefordert (gestern 90 Min @ RPE ~7 in Koblenz). " +
  "10 Min Z1 einlaufen (6:30–6:50/km, 140–148 bpm), 28 Min Z2 6:15–6:35/km / HF 145–155 bpm " +
  "(deine lockere Median-Zone vom 03.09.: 6:21/km @ 148 bpm), darin 6 Antritte à 50 m mit vollen Pausen " +
  "(deine 1×/Woche Sprint-Stop-Sprint-Welle), letzte 10 Min auslaufen. " +
  "Kadenz 170–180 Schritte/min im Grundlagenanteil, kürzerer Bodenkontakt nach 90 Min Match am Freitag.";

const GEMELDET_SCHRITTE = [
  { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 140, max: 148 } },
  { kind: "single", stepType: "interval", durationMinutes: 28, target: { type: "heart_rate", min: 145, max: 155 } },
  { kind: "single", stepType: "cooldown", durationMinutes: 10 },
];

test("der gemeldete Fall faellt durch: 6 Antritte genannt, 1 Belastungsabschnitt auf der Uhr", () => {
  const t = pruefeStrukturTreue(GEMELDET_TEXT, GEMELDET_SCHRITTE);
  assert.equal(t.treu, false);
  assert.equal(t.gefordert, 6);
  assert.equal(t.vorhanden, 1);
  assert.match(t.hinweis, /6 Wiederholungen/);
});

test("mit den Antritten als eigenen Schritten besteht derselbe Text", () => {
  const mitAntritten = [
    { kind: "single", stepType: "warmup", durationMinutes: 10 },
    { kind: "single", stepType: "interval", durationMinutes: 14 },
    {
      kind: "repeat",
      iterations: 6,
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 50, description: "Antritt" },
        { kind: "single", stepType: "recovery", durationMinutes: 1.5 },
      ],
    },
    { kind: "single", stepType: "interval", durationMinutes: 5 },
    { kind: "single", stepType: "cooldown", durationMinutes: 10 },
  ];
  const t = pruefeStrukturTreue(GEMELDET_TEXT, mitAntritten);
  assert.equal(t.treu, true, "6x[interval] = 6 Belastungen, dazu die Grundlagenanteile");
});

// ── FEHLALARME SIND DIE EIGENTLICHE GEFAHR ──────────────────────────────────
// Wuerde die Erkennung hier anschlagen, wuerde jeder harmlose Text das teure
// Modell ausloesen und am Ende einen Warnhinweis erzeugen, den niemand
// gebrauchen kann. Alle Texte echt aus der Produktion.

const HARMLOS = [
  ["Pace-Bereich", "10 Min zügig einlaufen (6:15–6:35/km, HF 135–150, Kadenz 170–180)"],
  ["Herzfrequenz", "28 Min Z2 bei HF 145–155 bpm, Ruhepuls war 47"],
  ["Uhrzeit", "MATCH-TAG — ab 19:45 ankommen, 19:50-20:10 Warm-up 20 Min"],
  ["Dauer", "90 Min bei RPE ~7 sind die haerteste Einheit der Woche"],
  ["Prozent", "Einwärmen mit Antritten nur bei 60–80 %, nicht die volle 95-%-Steigerung"],
  ["Datum", "Test fällig seit dem All-Out vom 17.08., 4:11/km Ø @ 184 bpm"],
  ["Trainingsfrequenz", "60 Min Maximalkraft, gleiche Uebungen wie am Di — 2×/Woche-Rhythmus"],
  ["Menge", "Nach Abpfiff: 300-400 ml trinken + KH/Protein-Snack binnen 60 Min"],
  ["Wiederholungen je Satz", "Anatomische Anpassung: 8–12 Wdh., moderate Last"],
  ["Spiele", "morgen in Koblenz das dritte Spiel binnen 7 Tagen"],
];

for (const [was, text] of HARMLOS) {
  test(`kein Fehlalarm: ${was}`, () => {
    assert.equal(geforderteWiederholungen(text), 0, `"${text}" enthaelt keine Wiederholungsangabe`);
  });
}

test("ein Text ohne Wiederholung gilt immer als treu, egal wie die Schritte aussehen", () => {
  const t = pruefeStrukturTreue("Longrun 90 Min locker in Zone 2, 6:30/km", [
    { kind: "single", stepType: "interval", durationMinutes: 90 },
  ]);
  assert.equal(t.treu, true);
  assert.equal(t.gefordert, 0);
});

// ── DIE KLEINSTE ZAHL, NICHT DIE GROESSTE ───────────────────────────────────
// Die erste Fassung nahm die groesste und erzeugte damit sofort einen
// Fehlalarm an echten Daten.

test("ein Gegenbeispiel im Text loest keinen Fehlalarm aus (23.09., echt)", () => {
  const text =
    "Ankereinheit. Ca. 65 Min: 15 Min Einlaufen, 2×13 Min leicht sub-schwellig (90-95 % LT2) mit 3 Min Trabpause, " +
    "10 Min Auslaufen. Genau das R-52-Format dieser Woche — nicht das 5×6-Min-Bakken-Schema der Vorwoche; " +
    "der Reiz ist die laengere Blockdauer, nicht die Intensitaet.";
  const schritte = [
    { kind: "repeat", iterations: 1, steps: [{ kind: "single", stepType: "warmup", durationMinutes: 15 }] },
    {
      kind: "repeat",
      iterations: 2,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 13 },
        { kind: "single", stepType: "recovery", durationMinutes: 3 },
      ],
    },
    { kind: "repeat", iterations: 1, steps: [{ kind: "single", stepType: "cooldown", durationMinutes: 10 }] },
  ];
  assert.equal(geforderteWiederholungen(text), 2, "die 5 aus '5x6-Min' steht als Gegenbeispiel da");
  assert.equal(pruefeStrukturTreue(text, schritte).treu, true);
});

test("bei einem Bereich zaehlt die untere Zahl", () => {
  assert.equal(geforderteWiederholungen("3–4 Steigerungen à 20–30 Sek. mit vollen Pausen"), 3);
});

test("bei N x M ist N die Wiederholungszahl, nicht M", () => {
  assert.equal(geforderteWiederholungen("5×6 Min im Bakken-Format"), 5);
  assert.equal(geforderteWiederholungen("6x100m Steigerungen"), 6);
});

// ── AUSGESCHRIEBEN ZAEHLT WIE EIN REPEAT-BLOCK ──────────────────────────────

test("ausgeschriebene Einzelschritte zaehlen wie ein Wiederholungsblock", () => {
  // 20.09., echt: "3–4 Steigerungen à 20–30 Sek." als vier Einzelintervalle.
  const schritte = [
    { kind: "single", stepType: "warmup", durationMinutes: 10 },
    { kind: "single", stepType: "interval", durationMinutes: 1 },
    { kind: "single", stepType: "recovery", durationMinutes: 2 },
    { kind: "single", stepType: "interval", durationMinutes: 1 },
    { kind: "single", stepType: "recovery", durationMinutes: 2 },
    { kind: "single", stepType: "interval", durationMinutes: 1 },
    { kind: "single", stepType: "recovery", durationMinutes: 2 },
    { kind: "single", stepType: "interval", durationMinutes: 20 },
    { kind: "single", stepType: "cooldown", durationMinutes: 11 },
  ];
  assert.equal(belastungsAbschnitte(schritte), 4);
  assert.equal(pruefeStrukturTreue("3–4 Steigerungen à 20–30 Sek, dann 20 Min All-Out", schritte).treu, true);
});

test("ein Wiederholungsblock zaehlt mit seinen Durchgaengen mal den Intervallen darin", () => {
  const schritte = [
    {
      kind: "repeat",
      iterations: 6,
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 100 },
        { kind: "single", stepType: "recovery", durationMinutes: 1 },
      ],
    },
  ];
  assert.equal(belastungsAbschnitte(schritte), 6, "Erholung zaehlt nicht als Belastung");
});

test("Warmup, Cooldown und Pausen sind keine Belastungsabschnitte", () => {
  const schritte = [
    { kind: "single", stepType: "warmup", durationMinutes: 10 },
    { kind: "single", stepType: "recovery", durationMinutes: 5 },
    { kind: "single", stepType: "rest", durationMinutes: 2 },
    { kind: "single", stepType: "cooldown", durationMinutes: 10 },
  ];
  assert.equal(belastungsAbschnitte(schritte), 0);
});

// ── RANDFAELLE ──────────────────────────────────────────────────────────────

test("eine leere Schrittfolge ergibt keinen Hinweis — da ist noch nichts erzeugt", () => {
  assert.equal(strukturHinweisOderNull(GEMELDET_TEXT, []), null);
  assert.equal(strukturHinweisOderNull(GEMELDET_TEXT, null), null);
  assert.equal(strukturHinweisOderNull(GEMELDET_TEXT, undefined), null);
});

test("eine einzelne Wiederholung ist keine Struktur", () => {
  assert.equal(geforderteWiederholungen("1 Steigerung zum Abschluss"), 0);
});

test("wirft bei keiner Eingabe", () => {
  for (const text of ["", null, undefined, "nur Prosa ohne Zahlen"]) {
    assert.doesNotThrow(() => geforderteWiederholungen(text ?? ""));
  }
  for (const steps of [null, undefined, [], [{ kind: "repeat", iterations: null, steps: null }]]) {
    assert.doesNotThrow(() => belastungsAbschnitte(steps));
  }
});
