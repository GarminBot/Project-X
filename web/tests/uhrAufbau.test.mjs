// Der Aufbau zum Lesen (lib/uhr/aufbau.ts) — rein, ohne Datenbank.
//
// DIE STRUKTUREN SIND ECHT: abgeschrieben aus planned_workouts.watch_plan der
// Produktion (Stand 21.-23.09.2026). Gerade die aelteren, "schlechten" sind
// der Massstab — sie stehen dort und muessen lesbar werden, bis sie neu
// gebaut sind.

import { test } from "node:test";
import assert from "node:assert/strict";
import { baueAufbau, saetzeAusText, satzzeitAusText, schrittZeit, zerlegeBeschreibung } from "../lib/uhr/aufbau.ts";

const iv = (description, durationMinutes, extra = {}) => ({ kind: "single", stepType: "interval", durationMinutes, ...(description ? { description } : {}), ...extra });
const pause = (durationMinutes, description, stepType = "rest") => ({ kind: "single", stepType, durationMinutes, ...(description ? { description } : {}) });
const rep = (iterations, steps, description) => ({ kind: "repeat", iterations, steps, ...(description ? { description } : {}) });
const knapp = (a) =>
  a.bloecke.map((b) => ({
    b: b.buchstabe,
    titel: b.titel,
    runden: b.runden,
    vorgabe: b.vorgabe,
    zeilen: b.zeilen.map((z) => [z.name, z.vorgabe, z.hinweis]),
    pause: b.pause,
  }));

test("Zeiten: Sekunden, ganze und halbe Minuten", () => {
  assert.equal(schrittZeit(0.5), "30 Sek");
  assert.equal(schrittZeit(0.75), "45 Sek");
  assert.equal(schrittZeit(1), "1 Min");
  assert.equal(schrittZeit(2.5), "2:30 Min");
  assert.equal(schrittZeit(12), "12 Min");
});

test("Beschreibung zerlegen: Doppelpunkt vor Komma vor Gedankenstrich, Zahlen mit Einheit wandern in den Rest", () => {
  assert.deepEqual(zerlegeBeschreibung("Kniebeuge (Squat) 55 kg, 4 Wdh. — Ausführung im Fokus (Evaluation 23.09.)"), {
    name: "Kniebeuge (Squat)",
    rest: "55 kg, 4 Wdh. — Ausführung im Fokus (Evaluation 23.09.)",
  });
  assert.deepEqual(zerlegeBeschreibung("Nacken isometrisch - Flexion: Stirn gegen Hand/Widerstand, 45 Sek"), {
    name: "Nacken isometrisch - Flexion",
    rest: "Stirn gegen Hand/Widerstand, 45 Sek",
  });
  assert.equal(zerlegeBeschreibung("Plyometrie Stufe 1: Sprungseil").name, "Plyometrie Stufe 1", "eine Zahl ohne Einheit gehoert zum Namen");
  assert.equal(zerlegeBeschreibung("Kniebeuge 3x5").name, "Kniebeuge");
  assert.equal(zerlegeBeschreibung("Krafttraining In-Season-Erhalt (R-66)").name, "Krafttraining In-Season-Erhalt", "interne Regel-Kennungen fallen weg");
});

test("Saetze und Satzzeit aus dem Text", () => {
  assert.equal(saetzeAusText("4 Saetze a 8-12 Wdh."), 4);
  assert.equal(saetzeAusText("3-4 Sätze à 45-60 Sek"), 3);
  assert.equal(saetzeAusText("3x60s Halten"), 3);
  assert.equal(saetzeAusText("ca. 30 Bodenkontakte"), null);
  assert.equal(satzzeitAusText("3-4 Sätze à 45-60 Sek (RPE 6-7)"), "45–60 Sek");
  assert.equal(satzzeitAusText("3x60s Halten, 60s Pause"), "60 Sek");
  assert.equal(satzzeitAusText("ca. 30 Bodenkontakte"), null);
});

// ── Erich, 22.09.2026, pm, "Krafttraining Maximalkraft" ──────────────────────
test("Erich 22.09.: Plyometrie als eigener Block, Kniebeuge 5 Sätze × 4 Wdh. · 55 kg, 3 Min Pause", () => {
  const a = baueAufbau({
    sport: "strength",
    steps: [
      rep(1, [iv("Plyometrie Stufe 1: Sprungseil / beidbeinige Sprünge mit sauberen Landungen, ca. 30 Bodenkontakte, Fokus auf Landetechnik", 12)]),
      rep(5, [iv("Kniebeuge (Squat) 55 kg, 4 Wdh. — Ausführung im Fokus (Evaluation 23.09.)", 2), pause(3, "Satzpause, volle Erholung")]),
    ],
  });
  assert.equal(a.uebungen, true);
  assert.deepEqual(knapp(a), [
    {
      b: "A",
      titel: "Plyometrie Stufe 1",
      runden: null,
      vorgabe: null,
      zeilen: [["Plyometrie Stufe 1", "12 Min", "Sprungseil / beidbeinige Sprünge mit sauberen Landungen, ca. 30 Bodenkontakte, Fokus auf Landetechnik"]],
      pause: null,
    },
    {
      b: "B",
      titel: "Kniebeuge (Squat)",
      runden: "5 Sätze",
      vorgabe: null,
      zeilen: [["Kniebeuge (Squat)", "4 Wdh. · 55 kg", "Ausführung im Fokus (Evaluation 23.09.)"]],
      pause: "3 Min Pause zwischen den Sätzen",
    },
  ]);
});

// ── Noe, 11.09.2026, "Kraftausdauer: Griff/Nacken/Rumpf" ─────────────────────
test("Noe 11.09.: Halteübung mit Zeitspanne, Varianten im Namen, Wiederholungen aus dem Fliesstext", () => {
  const a = baueAufbau({
    sport: "strength",
    steps: [
      rep(4, [iv("Halter haengen: 3-4 Sätze à 45-60 Sek (RPE 6-7), Griff halten", 1), pause(1.5, "Pause, Unterarme locker schuetteln")]),
      rep(3, [iv("Nacken isometrisch - Flexion: Stirn gegen Hand/Widerstand, 45 Sek", 0.75), pause(0.75, "Pause")]),
      rep(3, [iv("Pallof Press: ca. 10 kontrollierte Wiederholungen je Satz, Rumpfspannung halten", 0.75), pause(1, "Pause")]),
      rep(3, [iv("Suitcase Carry: ca. 30-40 m Gehstrecke je Satz, Schulter unten halten", 1), pause(1, "Pause, Seite wechseln")]),
    ],
  });
  assert.deepEqual(
    knapp(a).map((b) => [b.titel, b.runden, b.zeilen[0][1], b.zeilen[0][2], b.pause]),
    [
      ["Halter haengen", "4 Sätze", "45–60 Sek", "(RPE 6-7), Griff halten", "1:30 Min Pause zwischen den Sätzen"],
      ["Nacken isometrisch - Flexion", "3 Sätze", "45 Sek", "Stirn gegen Hand/Widerstand", "45 Sek Pause zwischen den Sätzen"],
      ["Pallof Press", "3 Sätze", "10 Wdh.", "je Satz, Rumpfspannung halten", "1 Min Pause zwischen den Sätzen"],
      ["Suitcase Carry", "3 Sätze", "1 Min", "ca. 30-40 m Gehstrecke je Satz, Schulter unten halten", "1 Min Pause zwischen den Sätzen"],
    ],
  );
});

// ── Fynn, 14.09.2026, "Krafttraining Maximalkraft (kompakt)" ─────────────────
test("Fynn 14.09.: gefaltete Saetze lesbar, Pausen als recovery zwischen den Uebungen, Pulsziele weg", () => {
  const a = baueAufbau({
    sport: "strength",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 8, target: { type: "heart_rate", min: 55, max: 65 } },
      iv("Kniebeuge: 3 Sätze à 5 Wdh. bei ~80-90 % 1RM, 2-3 Min Pause, nicht bis Versagen", 1, { target: { type: "heart_rate", min: 80, max: 90 } }),
      pause(2.5, "Pause nach Kniebeuge", "recovery"),
      iv("Bulgarian Split Squat: 4 Wdh. pro Bein bei ~80-90 % 1RM, 2-3 Min Pause, nicht bis Versagen", 1.5),
      pause(2.5, "Pause nach Bulgarian Split Squat", "recovery"),
      iv("Side Plank: 2 Sätze à 30 s pro Seite, Rumpfspannung halten", 2),
      { kind: "single", stepType: "cooldown", durationMinutes: 4, description: "Cool-down, danach KH + Protein binnen 1-2 h" },
    ],
  });
  assert.deepEqual(knapp(a), [
    { b: "A", titel: "Aufwärmen", runden: null, vorgabe: "8 Min", zeilen: [], pause: null },
    {
      b: "B",
      titel: "Kniebeuge",
      runden: "3 Sätze",
      vorgabe: null,
      zeilen: [["Kniebeuge", "5 Wdh.", "bei ~80-90 % 1RM, 2-3 Min Pause, nicht bis Versagen"]],
      pause: "2:30 Min Pause zwischen den Sätzen",
    },
    {
      b: "C",
      titel: "Bulgarian Split Squat",
      runden: null,
      vorgabe: null,
      zeilen: [["Bulgarian Split Squat", "4 Wdh. pro Bein", "bei ~80-90 % 1RM, 2-3 Min Pause, nicht bis Versagen"]],
      pause: "2:30 Min Pause danach",
    },
    { b: "D", titel: "Side Plank", runden: "2 Sätze", vorgabe: null, zeilen: [["Side Plank", "30 Sek pro Seite", "Rumpfspannung halten"]], pause: null },
    { b: "E", titel: "Ausklang", runden: null, vorgabe: "4 Min", zeilen: [], pause: null },
  ]);
  assert.equal(a.bloecke[4].text, "Cool-down, danach KH + Protein binnen 1-2 h");
});

// ── Testkonto, 18.09.2026: vier Saetze als EIN 12-Minuten-Schritt ────────────
test("Testkonto 18.09.: '4 Saetze a 8-12 Wdh.' wird 4 Sätze × 8 Wdh., die Reserve bleibt im Hinweis", () => {
  const a = baueAufbau({
    sport: "strength",
    steps: [
      iv("Kniebeuge: 4 Saetze a 8-12 Wdh., moderate Last (2 Wdh. Reserve), 2-3 Min Pause", 12),
      iv("Plank: 3x60s Halten, 60s Pause", 6),
    ],
  });
  assert.deepEqual(knapp(a), [
    { b: "A", titel: "Kniebeuge", runden: "4 Sätze", vorgabe: null, zeilen: [["Kniebeuge", "8 Wdh.", "moderate Last (2 Wdh. Reserve), 2-3 Min Pause"]], pause: null },
    { b: "B", titel: "Plank", runden: "3 Sätze", vorgabe: null, zeilen: [["Plank", "60 Sek", "Halten, 60s Pause"]], pause: null },
  ]);
});

// ── Neue Strukturen (seit 23.09.2026): Felder statt Zerlegen ─────────────────
test("neue Struktur: uebung, reps, gewichtKg, hinweis und kurz werden direkt genommen", () => {
  const a = baueAufbau({
    sport: "strength",
    kurz: "Maximalkraft Beine: schwer, aber sauber.",
    steps: [
      rep(3, [
        iv("Kniebeuge 5 Wdh. 60 kg", 1, { uebung: "Kniebeuge", reps: 5, gewichtKg: 60, hinweis: "2 Wdh. in Reserve" }),
        pause(2.5, "Satzpause"),
      ]),
      rep(3, [iv("Bulgarian Split Squat 6 Wdh. pro Bein", 1.5, { uebung: "Bulgarian Split Squat", reps: 6, hinweis: "pro Bein, aufrecht bleiben" }), pause(2, "Pause")]),
    ],
  });
  assert.equal(a.kurz, "Maximalkraft Beine: schwer, aber sauber.");
  assert.deepEqual(knapp(a), [
    { b: "A", titel: "Kniebeuge", runden: "3 Sätze", vorgabe: null, zeilen: [["Kniebeuge", "5 Wdh. · 60 kg", "2 Wdh. in Reserve"]], pause: "2:30 Min Pause zwischen den Sätzen" },
    {
      b: "B",
      titel: "Bulgarian Split Squat",
      runden: "3 Sätze",
      vorgabe: null,
      zeilen: [["Bulgarian Split Squat", "6 Wdh. pro Bein", "aufrecht bleiben"]],
      pause: "2 Min Pause zwischen den Sätzen",
    },
  ]);
});

test("Zirkel: mehrere Uebungen in einem Block, die Pause am Ende gilt nach jeder Runde", () => {
  const a = baueAufbau({
    sport: "hiit",
    steps: [
      rep(3, [
        iv("Liegestütze", 0.5, { uebung: "Liegestütze", reps: 10 }),
        iv("Kniebeuge", 0.5, { uebung: "Kniebeuge", reps: 15 }),
        pause(0.25, "Wechsel"),
        iv("Plank", 0.5, { uebung: "Plank" }),
        pause(1.5, "Rundenpause"),
      ], "Zirkel A"),
    ],
  });
  assert.deepEqual(knapp(a), [
    {
      b: "A",
      titel: "Zirkel A",
      runden: "3 Runden",
      vorgabe: null,
      zeilen: [
        ["Liegestütze", "10 Wdh.", null],
        ["Kniebeuge", "15 Wdh.", null],
        ["Plank", "30 Sek", null],
      ],
      pause: "15 Sek Pause zwischen den Übungen · 1:30 Min Pause nach jeder Runde",
    },
  ]);
});

test("ausgeschriebene Saetze derselben Uebung werden zu EINEM Block zusammengefasst", () => {
  const a = baueAufbau({
    sport: "strength",
    steps: [iv("Kniebeuge 5 Wdh.", 1), pause(2), iv("Kniebeuge 5 Wdh.", 1), pause(2), iv("Kniebeuge 5 Wdh.", 1), iv("Plank", 1, { uebung: "Plank" })],
  });
  assert.deepEqual(
    knapp(a).map((b) => [b.titel, b.runden, b.pause]),
    [
      ["Kniebeuge", "3 Sätze", "2 Min Pause zwischen den Sätzen"],
      ["Plank", null, null],
    ],
  );
});

// ── Ausdauer ─────────────────────────────────────────────────────────────────
test("Laufen: Einlaufen mit Puls, Intervalle als '6 ×' mit Erholungszeile, Hauptteil, Auslaufen", () => {
  const a = baueAufbau({
    sport: "running",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 10, description: "Z1 einlaufen, 170-180 Schritte/min", target: { type: "heart_rate", min: 140, max: 148 } },
      rep(6, [
        { kind: "single", stepType: "interval", distanceMeters: 50, description: "Antritt" },
        pause(1.5, null, "recovery"),
      ]),
      iv(null, 28, { target: { type: "heart_rate", min: 145, max: 155 } }),
      { kind: "single", stepType: "cooldown", durationMinutes: 10 },
    ],
  });
  assert.equal(a.uebungen, false);
  assert.deepEqual(knapp(a), [
    { b: "A", titel: "Einlaufen", runden: null, vorgabe: "10 Min · Puls 140-148", zeilen: [], pause: null },
    { b: "B", titel: "Intervalle", runden: "6 ×", vorgabe: null, zeilen: [["Antritt", "50 m", null], ["Erholung", "1:30 Min", null]], pause: null },
    { b: "C", titel: "Hauptteil", runden: null, vorgabe: "28 Min · Puls 145-155", zeilen: [], pause: null },
    { b: "D", titel: "Auslaufen", runden: null, vorgabe: "10 Min", zeilen: [], pause: null },
  ]);
  assert.equal(a.bloecke[0].text, "Z1 einlaufen, 170-180 Schritte/min");
  assert.ok(a.bloecke.every((b) => b.zeilen.every((z) => z.video === null && z.suche === null)), "Laufen bekommt keine Uebungsvideos");
});

test("Ausdauer: der Name aus dem Feld uebung steht da, nicht «Belastung» — und nichts doppelt", () => {
  // Rad, 18. bis 24.12.2026: das Modell schrieb den Namen in `uebung`, /plan zeigte "Belastung".
  const a = baueAufbau({
    sport: "cycling",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 10, uebung: "Einfahren", description: "locker treten" },
      rep(4, [
        iv("95-105 U/min, gleichmässig treten", 5, { uebung: "Kadenz-Block", hinweis: "gleichmässig treten" }),
        { kind: "single", stepType: "recovery", durationMinutes: 3, uebung: "Frei rollen" },
        iv(null, 1),
      ]),
      iv(null, 0.5, { uebung: "Sprint (maximal)" }),
      { kind: "single", stepType: "cooldown", durationMinutes: 10, description: "Ausfahren" },
    ],
  });
  assert.deepEqual(a.bloecke.map((b) => b.text), ["locker treten", null, "Sprint (maximal)", null], "der Titel steht schon darueber");
  assert.deepEqual(knapp(a)[1].zeilen, [
    ["Kadenz-Block", "5 Min", "95-105 U/min, gleichmässig treten"],
    ["Frei rollen", "3 Min", null],
    ["Belastung", "1 Min", null],
  ]);
});

test("ein unplausibles Pulsziel steht nicht in der Anzeige, wenn es auch nicht auf die Uhr geht", () => {
  const a = baueAufbau({ sport: "running", steps: [iv(null, 40, { target: { type: "heart_rate", min: 3, max: 4 } })] });
  assert.equal(a.bloecke[0].vorgabe, "40 Min");
});

test("Rad heisst Einfahren und Ausfahren", () => {
  const a = baueAufbau({ sport: "cycling", steps: [{ kind: "single", stepType: "warmup", durationMinutes: 15 }, { kind: "single", stepType: "cooldown", durationMinutes: 10 }] });
  assert.deepEqual(a.bloecke.map((b) => b.titel), ["Einfahren", "Ausfahren"]);
});

// ── Videos und Suche ─────────────────────────────────────────────────────────
test("jede Uebungszeile hat entweder ein Video oder einen Suchbegriff, nie beides — der Rahmen weder noch", () => {
  const a = baueAufbau({
    sport: "strength",
    steps: [
      iv("Einwärmen: seichte Kniebeuge, Hüftöffner", 5),
      rep(3, [iv("Kniebeuge 5 Wdh.", 1), pause(2)]),
      rep(3, [iv("Nacken isometrisch - Flexion: Stirn gegen Hand", 0.75), pause(0.75)]),
      rep(2, [iv("Plyometrie Stufe 1: Sprungseil", 1), pause(1)]),
    ],
  });
  const zeilen = a.bloecke.flatMap((b) => b.zeilen);
  assert.equal(zeilen.length, 4);
  for (const z of zeilen) {
    if (z.schluessel) {
      assert.ok((z.video === null) !== (z.suche === null), `${z.name}: genau eins von beiden`);
      if (z.suche) assert.match(z.suche, /richtige Ausführung$/);
    } else {
      assert.equal(z.video, null, `${z.name}: Rahmen ohne Video`);
      assert.equal(z.suche, null, `${z.name}: Rahmen ohne Suche`);
    }
  }
  assert.deepEqual(
    zeilen.map((z) => z.schluessel),
    [null, "kniebeuge", "nacken_isometrisch", "frei:plyometrie stufe"],
    "der Schluessel kommt NUR aus dem Namen — 'Einwärmen … Kniebeuge' ist nicht die Kniebeuge",
  );
});

test("ohne Schrittfolge gibt es keinen Aufbau", () => {
  assert.equal(baueAufbau(null), null);
  assert.equal(baueAufbau(undefined), null);
  assert.equal(baueAufbau({ sport: "strength", steps: [] }), null);
});

test("wirft bei keiner Eingabe", () => {
  for (const steps of [[{ kind: "repeat", iterations: 3 }], [{ kind: "single" }], [{ kind: "repeat", iterations: 0, steps: [] }], [iv("", 0)]]) {
    assert.doesNotThrow(() => baueAufbau({ sport: "strength", steps }));
    assert.doesNotThrow(() => baueAufbau({ sport: "running", steps }));
  }
});

// Im Browser gesehen (23.09.2026): "Plank 45 Sek" als Uhr-Beschriftung ergab
// den Hinweis "45 Sek" unter der Vorgabe "45 Sek" — doppelt.
test("neue Struktur ohne hinweis: die Uhr-Beschriftung wird NICHT zum Hinweis", () => {
  const a = baueAufbau({ sport: "strength", steps: [rep(3, [iv("Plank 45 Sek", 0.75, { uebung: "Plank" }), pause(1)])] });
  assert.deepEqual(a.bloecke[0].zeilen.map((z) => [z.name, z.vorgabe, z.hinweis]), [["Plank", "45 Sek", null]]);
});
