// Prueft die Uhr-Struktur als GANZE Einheit (lib/uhr/strukturPruefung.ts).
//
// DIE FAELLE SIND ECHT. Jede Struktur in tests/uhrStrukturFaelle.mjs stand so in der Produktion
// (planned_workouts.watch_plan, nur lesend abgefragt am 07.11.2026), samt
// Plantext und geplanter Dauer — abgeschrieben, nicht erfunden. Elf davon
// lagen falsch auf der Uhr, die anderen acht richtig. Gemessen an allen 93
// Strukturen seit dem 15.09.: 16 mit Befund, alle 16 echte Fehler.
//
// Weggelassen ist nur `kurz` (der Satz fuer /plan), der hier nichts prueft.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  geschaetzteMinuten,
  normalisiereSchritte,
  strukturBefunde,
  uhrHinweis,
  uhrNachbesserungNoetig,
  vereinfachterPlan,
  vereinfachtHinweis,
} from "../lib/uhr/strukturPruefung.ts";
import { bereinigeZiele, kadenzBaender, pruefeZiel } from "../lib/uhr/zielPlausibilitaet.ts";

// Die Schwellen, wie sie am 07.11.2026 in den Profilen standen.
const SCHWELLEN_FYNN = { lthrRun: 183, ftpWatts: 200, lthrRide: 149, strydCpWatts: 416, thresholdPaceMinPerKm: 4.117 };
const SCHWELLEN_ERICH = { lthrRun: 160, ftpWatts: 180, lthrRide: 153, strydCpWatts: 373, thresholdPaceMinPerKm: 4.533 };
const SCHWELLEN_NOE = { lthrRun: 192, ftpWatts: 223, lthrRide: 187, strydCpWatts: 212 };

/** Befunde wie vor dem Push: erst normalisieren, dann pruefen. */
const befunde = (fall, schwellen) =>
  strukturBefunde(normalisiereSchritte(fall.plan), { detail: fall.detail, durationMin: fall.durationMin, schwellen });
const arten = (fall, schwellen) => befunde(fall, schwellen).map((b) => b.art).sort();
/** Nur die SICHEREN Fehler — die entscheiden ueber Neubau und Ersatz. */
const schwer = (fall, schwellen) => befunde(fall, schwellen).filter((b) => b.schwer).map((b) => b.art).sort();

import {
  ERICH_LONGRUN,
  ERICH_GRUNDLAUF,
  ERICH_PELOTON,
  NOE_RONNESTAD,
  ALAIN_800,
  FYNN_ANTRITTE,
  FYNN_MIKRO,
  MX_SCHWELLE,
  KRAFT_MUELL,
  NOE_GEKOPPELT,
  FYNN_RADWATT,
  OK_ERICH_RONNESTAD,
  OK_NOE_NEGSPLIT,
  OK_ERICH_SUBSCHWELLE,
  OK_NOE_TEXTKUERZER,
  OK_FYNN_ANTRITTE_ENDE,
  OK_FYNN_KRAFT_LAENGER,
  OK_BAKKEN,
  OK_ERICH_LONGRUN_1X,
  NOE_KURZINTERVALLE_GEFALTET,
  OK_NOE_MIKRO_9X3,
  OK_NOE_ANTRITTE_5X,
  OK_NOE_KADENZ_4X5,
} from "./uhrStrukturFaelle.mjs";

// Zwei kleine echte Faelle, die nur die Normalisierung betreffen.
// Fynn, 28.10., „Lockere Einheit statt Schwellenlauf“: der ganze Lauf als Aufwaermen.
const FYNN_NUR_AUFWAERMEN = {
  sport: "running",
  steps: [{ kind: "repeat", iterations: 1, steps: [{ kind: "single", stepType: "warmup", durationMinutes: 45, target: { type: "pace", min: 6.42, max: 6.75 } }] }],
};
// Testkonto, 13.10.: der Trab nach den Steigerungen als zweites „Aufwärmen“.
const TRAB_ALS_AUFWAERMEN = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, description: "Einlaufen, 170-180 Schritte/min" },
    { kind: "repeat", iterations: 4, steps: [{ kind: "single", stepType: "interval", distanceMeters: 200, description: "Steigerung" }, { kind: "single", stepType: "recovery", durationMinutes: 1, description: "Gehen oder lockeres Traben" }] },
    { kind: "single", stepType: "warmup", durationMinutes: 2 },
    { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 13, description: "Sub-Schwellen-Intervall, RPE 6-7/10" }, { kind: "single", stepType: "recovery", durationMinutes: 3, description: "Traben" }] },
    { kind: "single", stepType: "cooldown", durationMinutes: 5, description: "Auslaufen, 170-180 Schritte/min" },
  ],
};
// Testkonto, 02.10., „Lockere Grundlage“: die Kadenz als Pulsziel, und das zweimal.
const KADENZ_ALS_PULS = {
  titel: "Lockere Grundlage",
  durationMin: 30,
  detail:
    "Ca. 30 Min lockerer Lauf z1z2, komplett im Gesprächstempo, Kadenz 170–180 Schritte/min. Bewusst 30 statt 45 Min, damit die Woche bei deinen realen ~180 Min/Woche bleibt (Entlastungswoche, max. +10 %). Kein Tempo, keine Steigerungen.",
  plan: {
    sport: "running",
    steps: [
      { kind: "single", stepType: "interval", durationMinutes: 30, target: { type: "heart_rate", min: 170, max: 180 } },
      { kind: "single", stepType: "interval", durationMinutes: 30, target: { type: "heart_rate", min: 170, max: 180 } },
    ],
  },
};

// ── DIE FALSCHEN: jeder faellt durch, mit dem richtigen Grund ───────────────

test("Erichs Long Run (108 Min) als 4x(5+3) faellt durch: Beginn ohne Einlaufen, 32 statt 108 Min", () => {
  assert.deepEqual(schwer(ERICH_LONGRUN, SCHWELLEN_ERICH), ["beginn", "dauer"]);
  const dauer = befunde(ERICH_LONGRUN, SCHWELLEN_ERICH).find((b) => b.art === "dauer");
  assert.match(dauer.text, /nur 32 Min, geplant sind 108 Min/);
});

test("Erichs Grundlauf vom 12.11. (88 Min) als 4x(5+3) faellt durch — er lag so auf der Uhr", () => {
  assert.deepEqual(schwer(ERICH_GRUNDLAUF, SCHWELLEN_ERICH), ["beginn", "dauer"]);
});

test("Erichs Peloton (60 Min) zweimal hintereinander faellt durch: 120 statt 60 Min", () => {
  assert.deepEqual(schwer(ERICH_PELOTON, SCHWELLEN_ERICH), ["dauer"]);
  assert.match(befunde(ERICH_PELOTON, SCHWELLEN_ERICH)[0].text, /120 Min, geplant sind 60 Min/);
});

test("Noes Ronnestad (3 Serien a 13x 30/15, 60 Min) als eine Serie a 3 faellt durch", () => {
  // Die alte Treue-Pruefung liess es durch: sie nimmt die KLEINSTE genannte
  // Zahl ("3 Serien"), und 3 Belastungen waren da. Seit dem 20.11. faellt es
  // auch an den Wiederholungen auf (3 Serien × 13 verlangen 39 Belastungen).
  assert.deepEqual(schwer(NOE_RONNESTAD, SCHWELLEN_NOE), ["beginn", "dauer", "gefaltet"]);
  assert.match(befunde(NOE_RONNESTAD, SCHWELLEN_NOE).find((b) => b.art === "dauer").text, /nur 5 Min, geplant sind 60 Min/);
});

test("Alains 6x800 m ohne Einlaufen und Auslaufen faellt durch", () => {
  assert.deepEqual(schwer(ALAIN_800), ["beginn", "dauer"]);
});

test("Fynns „Grundlage, danach Antritte“ mit den Antritten zuerst faellt durch", () => {
  // Die Dauer stimmt (52 von 55 Min) — nur die Reihenfolge nicht. Der Plan
  // nennt ein Warm-up, und die Uhr beginnt mit sechs Antritten.
  assert.deepEqual(arten(FYNN_ANTRITTE, SCHWELLEN_FYNN), ["beginn"]);
  assert.deepEqual(schwer(FYNN_ANTRITTE, SCHWELLEN_FYNN), ["beginn"]);
});

test("Fynns Mikrointervalle mit dem Hauptsatz vor UND nach dem Einlaufen fallen durch", () => {
  assert.deepEqual(arten(FYNN_MIKRO, SCHWELLEN_FYNN), ["beginn", "dauer"]);
  // 89 von 60 Min (148 %) allein waere die Grauzone — der Beginn ist der Fehler.
  assert.deepEqual(schwer(FYNN_MIKRO, SCHWELLEN_FYNN), ["beginn"]);
});

test("das Aufwaermen in einem Wiederholungsblock faellt durch (3x 10 Min Einrollen)", () => {
  assert.deepEqual(schwer(MX_SCHWELLE), ["beginn", "rahmen"]);
  assert.match(befunde(MX_SCHWELLE).find((b) => b.art === "rahmen").text, /Wiederholungsblock \(3×\)/);
});

test("die Kraft-Einheit als 5x [1.5 Min + 7 Min Aufwaermen] faellt durch", () => {
  assert.deepEqual(schwer(KRAFT_MUELL), ["rahmen"]);
});

test("Noes Rad + Kraft (150 Min) mit 106 Min ist die Grauzone: Vermutung, kein Fehler", () => {
  assert.deepEqual(arten(NOE_GEKOPPELT, SCHWELLEN_NOE), ["dauer"]);
  assert.deepEqual(schwer(NOE_GEKOPPELT, SCHWELLEN_NOE), [], "71 % — zu nah an einem Text, der selbst weniger aufzaehlt");
});

test("die Grauzone schuetzt eine text-treue Struktur vor dem Ersatz (Probe vom 07.11.: 58 von 80 Min)", () => {
  // Noe, 05.11.: Text 15 + 2x15 + 3 + 10 = 58 Min, Planzeile 80. Ein echtes
  // Modell lieferte genau das — richtig nach dem Text.
  const textTreu = {
    ...OK_NOE_TEXTKUERZER,
    plan: {
      sport: "cycling",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 15 },
        { kind: "single", stepType: "interval", durationMinutes: 15, target: { type: "power", min: 200, max: 212 } },
        { kind: "single", stepType: "recovery", durationMinutes: 3 },
        { kind: "single", stepType: "interval", durationMinutes: 15, target: { type: "power", min: 200, max: 212 } },
        { kind: "single", stepType: "cooldown", durationMinutes: 10 },
      ],
    },
  };
  assert.deepEqual(arten(textTreu, SCHWELLEN_NOE), ["dauer"]);
  assert.deepEqual(schwer(textTreu, SCHWELLEN_NOE), []);
  assert.equal(uhrNachbesserungNoetig({ detail: textTreu.detail, durationMin: 80, watchPlan: textTreu.plan }, SCHWELLEN_NOE), false, "eine Vermutung wird nicht nachgebessert");
});

// ── WIEDERHOLUNGEN IN EINEM SCHRITT (20.11.2026) ────────────────────────────

test("Noes Kurzintervalle (3 Saetze x 8x 40/20) mit den acht Wiederholungen in EINEM Schritt fallen durch", () => {
  // So lag es am 19.11. auf der Uhr: 3x [6.4 Min am Stueck bei 300-320 W, 2.67
  // Min locker, 4 Min locker]. Nichts schlug an: die Dauer (64 von 80 Min)
  // liegt im Band, und die Treue nimmt die kleinste Zahl ("3 Saetze") — drei
  // Belastungen waren da.
  assert.deepEqual(schwer(NOE_KURZINTERVALLE_GEFALTET, SCHWELLEN_NOE), ["gefaltet"]);
  const b = befunde(NOE_KURZINTERVALLE_GEFALTET, SCHWELLEN_NOE).find((x) => x.art === "gefaltet");
  assert.match(b.text, /3 Sätze × 8 Wiederholungen/);
  assert.match(b.text, /nur 3 Belastungen/);
  assert.match(b.text, /je Satz ein Wiederholungsblock mit 8 Durchgängen/);
  const zeile = { detail: NOE_KURZINTERVALLE_GEFALTET.detail, durationMin: 80, watchPlan: NOE_KURZINTERVALLE_GEFALTET.plan };
  assert.equal(uhrNachbesserungNoetig(zeile, SCHWELLEN_NOE), true, "was so schon auf der Uhr liegt, schreibt der Sammel-Push neu");
  assert.match(uhrHinweis(zeile, SCHWELLEN_NOE), /in einen Schritt zusammengefasst/);
});

test("Noes Ronnestad vom 29.10. (3 Serien a 13x) faellt auch an den Wiederholungen durch, nicht nur an der Dauer", () => {
  const b = befunde(NOE_RONNESTAD, SCHWELLEN_NOE).find((x) => x.art === "gefaltet");
  assert.ok(b, "3 Serien à 13× verlangen 39 Belastungen, auf der Uhr standen 3");
  assert.match(b.text, /3 Serien × 13 Wiederholungen/);
  assert.match(b.text, /je Serie ein Wiederholungsblock mit 13 Durchgängen/);
});

/** Dieselbe Einheit, richtig gebaut: je Satz ein Block mit acht Durchgaengen (die Form von OK_ERICH_RONNESTAD). */
const NOE_KURZINTERVALLE_RICHTIG = {
  ...NOE_KURZINTERVALLE_GEFALTET,
  plan: {
    sport: "cycling",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 15, description: "Einrollen, locker — 85-95 U/min", target: { type: "power", min: 120, max: 160 } },
      ...[1, 2, 3].flatMap((satz) => [
        {
          kind: "repeat",
          iterations: 8,
          description: `Satz ${satz}`,
          steps: [
            { kind: "single", stepType: "interval", durationMinutes: 0.67, description: "40 s @ 300-320 W", target: { type: "power", min: 300, max: 320 } },
            { kind: "single", stepType: "recovery", durationMinutes: 0.33, description: "20 s locker" },
          ],
        },
        ...(satz < 3 ? [{ kind: "single", stepType: "recovery", durationMinutes: 4, description: "4 Min locker zwischen den Sätzen" }] : []),
      ]),
      { kind: "single", stepType: "cooldown", durationMinutes: 10, description: "Ausrollen, locker — 85-95 U/min" },
    ],
  },
};

test("dieselbe Einheit richtig gebaut hat keinen Fehler — auch nicht mit „8x 40 s“ im Schrittnamen", () => {
  // 15 + 3x8 + 2x4 + 10 = 57 von 80 Min: der Text zaehlt weniger auf als die
  // Planzeile, das ist hoechstens die Grauzone der Dauer (eine Vermutung).
  assert.deepEqual(schwer(NOE_KURZINTERVALLE_RICHTIG, SCHWELLEN_NOE), []);
  assert.ok(!arten(NOE_KURZINTERVALLE_RICHTIG, SCHWELLEN_NOE).includes("gefaltet"));
  const mitZahlImNamen = structuredClone(NOE_KURZINTERVALLE_RICHTIG);
  for (const s of mitZahlImNamen.plan.steps) if (s.kind === "repeat") s.steps[0].description = "8x 40 s @ 300-320 W";
  assert.deepEqual(schwer(mitZahlImNamen, SCHWELLEN_NOE), [], "der Name nennt 8, und der Schritt laeuft 8-mal");
});

test("gefaltet erkennt der Plantext auch dann, wenn der Schrittname keine Zahl traegt", () => {
  const ohneZahl = structuredClone(NOE_KURZINTERVALLE_GEFALTET);
  ohneZahl.plan.steps[1].steps[0].description = "VO2max hart";
  assert.deepEqual(schwer(ohneZahl, SCHWELLEN_NOE), ["gefaltet"]);
  // Saetze, Serien, Bloecke, die Schreibweise mit x und mit Klammer: 24 Belastungen.
  for (const text of [
    "15 Min einrollen, 3 Sätze à 8× 40 s hart, 20 s locker, 4 Min Pause, 10 Min ausrollen.",
    "15 Min einrollen, 3 Serien a 8x 40 s / 20 s, 10 Min ausrollen.",
    "15 Min einrollen, 3 Blöcke mit je 8 × 40/20, 10 Min ausrollen.",
    "15 Min einrollen, 3x8x40 s mit 20 s locker, 10 Min ausrollen.",
    "15 Min einrollen, 3 × (8 × 40 s / 20 s), 10 Min ausrollen.",
    "15 Min einrollen, 3 Sätze à 8 Wiederholungen à 40 s, 10 Min ausrollen.",
  ]) {
    assert.deepEqual(schwer({ ...ohneZahl, detail: text }, SCHWELLEN_NOE), ["gefaltet"], text);
  }
});

test("Saetze ohne Dauer je Wiederholung (Lauf-ABC, Kraft) verlangen keine Belastungen auf der Uhr", () => {
  const ohneZahl = structuredClone(NOE_KURZINTERVALLE_GEFALTET);
  ohneZahl.plan.steps[1].steps[0].description = "VO2max hart";
  // Seit R-135 zaehlt auch die Laenge: die drei Bloecke sind die 6 Minuten aus dem Text.
  ohneZahl.plan.steps[1].steps[0].durationMinutes = 6;
  for (const text of [
    "15 Min einrollen, 2 Sätze zu je 10 Wiederholungen Lauf-ABC, dann 3x 6 Min hart, 10 Min ausrollen.",
    "15 Min einrollen, 3 Sätze x 8 Wdh. Kniebeugen, dann 3x 6 Min hart, 10 Min ausrollen.",
  ]) {
    assert.deepEqual(schwer({ ...ohneZahl, detail: text }, SCHWELLEN_NOE), [], text);
  }
});

test("ohne Saetze im Text: ein Schritt, dessen Name N Wiederholungen nennt, laeuft N-mal", () => {
  const detail = "15 Min einrollen, 2x 20 Min Sweet Spot mit 5 Min locker dazwischen, 10 Min ausrollen.";
  const gefaltet = {
    detail,
    durationMin: 70,
    plan: {
      sport: "cycling",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 15 },
        { kind: "single", stepType: "interval", durationMinutes: 45, description: "2x 20 Min Sweet Spot" },
        { kind: "single", stepType: "cooldown", durationMinutes: 10 },
      ],
    },
  };
  assert.deepEqual(schwer(gefaltet), ["gefaltet"]);
  assert.match(befunde(gefaltet).find((b) => b.art === "gefaltet").text, /„2x 20 Min Sweet Spot“ fasst 2 Wiederholungen in einen Schritt/);
  // Richtig: im Block mit zwei Durchgaengen, oder zweimal ausgeschrieben.
  const imBlock = {
    ...gefaltet,
    plan: {
      sport: "cycling",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 15 },
        { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 20, description: "2x 20 Min Sweet Spot" }, { kind: "single", stepType: "recovery", durationMinutes: 5 }] },
        { kind: "single", stepType: "cooldown", durationMinutes: 10 },
      ],
    },
  };
  assert.deepEqual(befunde(imBlock), []);
  const ausgeschrieben = {
    ...gefaltet,
    plan: {
      sport: "cycling",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 15 },
        { kind: "single", stepType: "interval", durationMinutes: 20, description: "2x 20 Min Sweet Spot" },
        { kind: "single", stepType: "recovery", durationMinutes: 5 },
        { kind: "single", stepType: "interval", durationMinutes: 20, description: "2x 20 Min Sweet Spot" },
        { kind: "single", stepType: "cooldown", durationMinutes: 10 },
      ],
    },
  };
  assert.deepEqual(befunde(ausgeschrieben), []);
  // Der Name nennt die Wiederholungen eines ANDEREN Blocks ("zwischen den 9x 3 Min").
  const nachbar = {
    detail: "15 Min einrollen, 9x 3 Min über der Schwelle mit je 1 Min locker, dazwischen Z2, 10 Min ausrollen.",
    durationMin: 72,
    plan: {
      sport: "cycling",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 15 },
        { kind: "repeat", iterations: 9, steps: [{ kind: "single", stepType: "interval", durationMinutes: 3 }, { kind: "single", stepType: "recovery", durationMinutes: 1 }] },
        { kind: "single", stepType: "interval", durationMinutes: 11, description: "Z2 zwischen den 9x 3 Min" },
        { kind: "single", stepType: "cooldown", durationMinutes: 10 },
      ],
    },
  };
  assert.deepEqual(befunde(nachbar), []);
});

test("Kraft bleibt bei ihrer eigenen Pruefung — dort sind gefaltete Saetze eine Vermutung (lib/uhrStrukturTreue.ts)", () => {
  const kraft = {
    detail: "Kniebeuge 4 Sätze à 6 Wiederholungen, 2 Min Pause.",
    durationMin: 20,
    plan: { sport: "strength", steps: [{ kind: "single", stepType: "interval", durationMinutes: 12, description: "Kniebeuge 4 Sätze" }] },
  };
  assert.ok(!arten(kraft).includes("gefaltet"));
});

test("der Ersatz traegt den Titel als Schrittnamen — auch mit „3×8“ darin ist er kein gefalteter Schritt", () => {
  const e = vereinfachterPlan({ sport: "cycling" }, "VO2max 3x 8x 40/20", 80, "Die Wiederholungen sind in einen Schritt zusammengefasst.");
  assert.deepEqual(strukturBefunde(e, { detail: NOE_KURZINTERVALLE_GEFALTET.detail, durationMin: 80 }), []);
  assert.equal(uhrNachbesserungNoetig({ detail: NOE_KURZINTERVALLE_GEFALTET.detail, durationMin: 80, watchPlan: e }), false);
});

// ── DIE RICHTIGEN: kein einziger Befund ─────────────────────────────────────

test("richtige Strukturen bleiben ohne Befund — auch wo der Text weniger aufzaehlt als die Planzeile", () => {
  for (const [name, fall, schwellen] of [
    ["Erichs Ronnestad im Lauf", OK_ERICH_RONNESTAD, SCHWELLEN_ERICH],
    ["Noes Negative Split", OK_NOE_NEGSPLIT, SCHWELLEN_NOE],
    ["Erichs Sub-Schwelle", OK_ERICH_SUBSCHWELLE, SCHWELLEN_ERICH],
    // Text 15 + 2x15 + 3 + 10 Min = 58-61, Planzeile 80: die Uhr folgt dem Text (76 %).
    ["Noes Sub-Schwelle (Text kuerzer als Planzeile)", OK_NOE_TEXTKUERZER, SCHWELLEN_NOE],
    // Steigerungen oben drauf: 50 von 42 Min (118 %).
    ["Fynns Antritte am Ende", OK_FYNN_ANTRITTE_ENDE, SCHWELLEN_FYNN],
    // Kraft schaetzt Saetze und Pausen selbst: 50 von 35 Min (143 %).
    ["Fynns Kraft", OK_FYNN_KRAFT_LAENGER, SCHWELLEN_FYNN],
    ["Bakken 5x5.5 Min", OK_BAKKEN, null],
    ["Erichs Long Run in 1x-Bloecken", OK_ERICH_LONGRUN_1X, SCHWELLEN_ERICH],
    // Noes Woche vom 16.11.: 9x 3 Min, 5x Antritte, 4x 5 Min Kadenz — je ein Block.
    ["Noes 9x 3 Min ueber der Schwelle", OK_NOE_MIKRO_9X3, SCHWELLEN_NOE],
    ["Noes Antritte am Ende", OK_NOE_ANTRITTE_5X, SCHWELLEN_NOE],
    ["Noes Kadenz-Bloecke", OK_NOE_KADENZ_4X5, SCHWELLEN_NOE],
  ]) {
    assert.deepEqual(befunde(fall, schwellen), [], `${name} darf keinen Befund haben`);
  }
});

test("ohne geplante Dauer gibt es keinen Dauer-Befund, aber die Form wird weiter geprueft", () => {
  assert.deepEqual(arten({ ...ERICH_PELOTON, durationMin: null }), []);
  assert.deepEqual(schwer({ ...MX_SCHWELLE, durationMin: null }), ["beginn", "rahmen"]);
});

test("Beginn mit Belastung zaehlt nur, wenn der Plan ein Aufwaermen nennt", () => {
  const ohneWort = { ...FYNN_ANTRITTE, detail: "6 Antritte 50 m, danach 40 Min Grundlage, 5 Min locker." };
  assert.deepEqual(arten(ohneWort, SCHWELLEN_FYNN), []);
  for (const wort of ["10 Min einlaufen", "15 Min Einrollen", "12 Min einschwingen locker", "Aufwärmen 10 Min", "10 Min anlaufen", "10 Min locker aufrollen", "Warm-up"]) {
    const mit = { ...FYNN_ANTRITTE, detail: `${wort}, dann 6 Antritte und 40 Min Grundlage.` };
    assert.deepEqual(arten(mit, SCHWELLEN_FYNN), ["beginn"], wort);
  }
});

test("eine Ausdauer-Einheit ohne Hauptteil ist ein Fehler — ein einzelner Schritt wird zum Hauptteil", () => {
  // Gebaut, nicht abgeschrieben: in der Produktion gab es den Fall nur mit
  // EINEM Schritt (Fynn, 28.10.: der ganze Lauf als "Aufwärmen"), und den
  // behebt normalisiereSchritte. Mit zwei Schritten ohne Belastung steht auf
  // der Uhr nur Aufwärmen und Ausklang — das ist nicht die Einheit.
  const ohneHauptteil = {
    detail: "45 Min locker, ganz ruhig.",
    durationMin: 45,
    plan: {
      sport: "running",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 40 },
        { kind: "single", stepType: "cooldown", durationMinutes: 5 },
      ],
    },
  };
  assert.deepEqual(schwer(ohneHauptteil), ["hauptteil"]);
  assert.match(befunde(ohneHauptteil)[0].text, /keinen Hauptteil/);
  assert.deepEqual(arten({ ...ohneHauptteil, plan: FYNN_NUR_AUFWAERMEN }), [], "ein einzelner Schritt ist nach dem Normalisieren der Hauptteil");
  // Kraft kennt keinen Hauptteil in diesem Sinn.
  assert.deepEqual(arten({ ...ohneHauptteil, plan: { ...ohneHauptteil.plan, sport: "strength" } }), []);
});

test("Kraft: ein Aufwaermen nach der ersten Uebung ist eine Vermutung — umbenannt wird es nicht", () => {
  // Aus der Probe mit echten Modellen am 07.11.: zuerst "2x leichte
  // Kniebeugen", danach "5 Min Aufwärmen". Bei Ausdauer waere das ein
  // lockerer Abschnitt (Erholung), bei Kraft steht die Uebung falsch.
  const kraft = {
    detail: "5–8 Min Aufwärmen, dazu 2×10 leichte Kniebeugen ohne Zusatzlast. Kniebeuge 2×5.",
    durationMin: 25,
    plan: {
      sport: "strength",
      steps: [
        { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 0.67, description: "Kniebeuge ohne Zusatzlast" }, { kind: "single", stepType: "rest", durationMinutes: 0.5 }] },
        { kind: "single", stepType: "warmup", durationMinutes: 5, description: "Aufwärmen: Kreislauf, Hüfte öffnen" },
        { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1.5, reps: 5, description: "Kniebeuge" }, { kind: "single", stepType: "rest", durationMinutes: 2.5 }] },
      ],
    },
  };
  assert.deepEqual(arten(kraft), ["reihenfolge"]);
  assert.deepEqual(schwer(kraft), []);
  assert.equal(normalisiereSchritte(kraft.plan).steps[1].stepType, "warmup");
  assert.match(uhrHinweis({ detail: kraft.detail, durationMin: 25, watchPlan: kraft.plan }), /Aufwärmen steht nach der ersten Übung/);
});

// ── NORMALISIEREN ───────────────────────────────────────────────────────────

test("normalisieren: ein Block mit einem Durchgang ist kein Block", () => {
  const n = normalisiereSchritte(OK_ERICH_LONGRUN_1X.plan);
  assert.ok(n.steps.every((s) => s.kind !== "repeat" || s.iterations > 1));
  assert.equal(Math.round(geschaetzteMinuten(n)), Math.round(geschaetzteMinuten(OK_ERICH_LONGRUN_1X.plan)));
  assert.equal(Math.round(geschaetzteMinuten(n)), 110);
});

test("normalisieren: ein Lauf, der nur aus Aufwaermen besteht, ist ein Lauf", () => {
  const n = normalisiereSchritte(FYNN_NUR_AUFWAERMEN);
  assert.equal(n.steps.length, 1);
  assert.equal(n.steps[0].kind, "single");
  assert.equal(n.steps[0].stepType, "interval");
  assert.deepEqual(n.steps[0].target, { type: "pace", min: 6.42, max: 6.75 });
});

test("normalisieren: der Trab nach den Steigerungen heisst Erholung, nicht Aufwaermen", () => {
  const n = normalisiereSchritte(TRAB_ALS_AUFWAERMEN);
  assert.equal(n.steps[0].stepType, "warmup", "das erste Aufwaermen bleibt");
  assert.equal(n.steps[2].stepType, "recovery");
  assert.deepEqual(strukturBefunde(n, { detail: "10 Min zart einlaufen + 4 Steigerungen, 2×13 Min, 5 Min auslaufen", durationMin: 55 }), []);
});

test("normalisieren: reps nur bei Kraft und nur positiv; der Hinweis wird bei Ausdauer zum Schrittnamen", () => {
  const lauf = normalisiereSchritte(FYNN_RADWATT.plan);
  const flach = lauf.steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s]));
  assert.ok(flach.every((s) => s.reps === undefined), "ein Lauf traegt keine Wiederholungen");
  assert.equal(flach[0].description, "sehr locker antraben, lockerer Bodenkontakt, 170-180 Schritte/min");

  const kraft = normalisiereSchritte({
    sport: "strength",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 7, reps: 0, description: "Aufwärmen" },
      { kind: "repeat", iterations: 3, steps: [{ kind: "single", stepType: "interval", durationMinutes: 0.5, reps: 5, description: "Nordic Hamstring Curl" }, { kind: "single", stepType: "rest", durationMinutes: 1.5, reps: 0 }] },
    ],
  });
  assert.equal(kraft.steps[0].reps, undefined);
  assert.equal(kraft.steps[1].steps[0].reps, 5, "echte Wiederholungen bleiben");
  assert.equal(kraft.steps[1].steps[1].reps, undefined);
  assert.equal(kraft.steps[1].steps[0].description, "Nordic Hamstring Curl", "bei Kraft wird nichts umbenannt");
});

test("normalisieren: ohne Befund bleibt es dieselbe Objektreferenz", () => {
  assert.equal(normalisiereSchritte(OK_NOE_NEGSPLIT.plan), OK_NOE_NEGSPLIT.plan);
});

// ── DER EHRLICHE ERSATZ ─────────────────────────────────────────────────────

test("der Ersatz ist EIN Block ueber die geplante Dauer, mit Titel und Grund", () => {
  const grund = befunde(ERICH_GRUNDLAUF, SCHWELLEN_ERICH).map((b) => b.text).join(" ");
  const e = vereinfachterPlan({ ...ERICH_GRUNDLAUF.plan, kurz: "Langer ruhiger Grundlauf" }, ERICH_GRUNDLAUF.titel, 88, grund);
  assert.equal(e.sport, "running");
  assert.deepEqual(e.steps, [{ kind: "single", stepType: "interval", durationMinutes: 88, description: ERICH_GRUNDLAUF.titel.slice(0, 60) }]);
  assert.equal(e.kurz, "Langer ruhiger Grundlauf");
  assert.match(e.vereinfacht, /32 Min, geplant sind 88 Min/);
  assert.deepEqual(strukturBefunde(e, { detail: ERICH_GRUNDLAUF.detail, durationMin: 88 }), [], "der Ersatz selbst ist fehlerfrei");
  assert.equal(vereinfachterPlan(ERICH_GRUNDLAUF.plan, "x", null, grund), null, "ohne geplante Dauer kein Ersatz");
});

test("uhrHinweis: Ersatz, Fehler, Vermutung — in dieser Reihenfolge", () => {
  const e = vereinfachterPlan(ERICH_GRUNDLAUF.plan, ERICH_GRUNDLAUF.titel, 88, "Auf der Uhr stünden nur 32 Min, geplant sind 88 Min.");
  assert.match(uhrHinweis({ detail: ERICH_GRUNDLAUF.detail, durationMin: 88, watchPlan: e }), /vereinfacht als ein Block über 88 Min/);
  assert.equal(vereinfachtHinweis(e), uhrHinweis({ detail: "", durationMin: 88, watchPlan: e }));
  assert.match(uhrHinweis({ detail: ERICH_LONGRUN.detail, durationMin: 108, watchPlan: ERICH_LONGRUN.plan }), /32 Min, geplant sind 108 Min/);
  assert.equal(uhrHinweis({ detail: OK_NOE_NEGSPLIT.detail, durationMin: OK_NOE_NEGSPLIT.durationMin, watchPlan: OK_NOE_NEGSPLIT.plan }), null);
  // Der gemeldete Fall vom 19.09.: seit R-135 sagt die Gegenprobe, was genau fehlt, seit dem 30.12.2026 auch ohne
  // Laenge im Text. Bis dahin blieb es dort bei der Vermutung aus lib/uhrStrukturTreue.ts.
  const gemeldet = {
    sport: "running",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 10 },
      { kind: "single", stepType: "interval", durationMinutes: 28 },
      { kind: "single", stepType: "cooldown", durationMinutes: 10 },
    ],
  };
  assert.match(
    uhrHinweis({ detail: "10 Min Z1 einlaufen, 28 Min Z2, darin 6 Antritte à 50 m, letzte 10 Min auslaufen.", durationMin: 48, watchPlan: gemeldet }),
    /^Aus dem Plan fehlt auf der Uhr: 6×50 m\.$/,
  );
  assert.match(
    uhrHinweis({ detail: "10 Min Z1 einlaufen, 28 Min Z2, darin 6 Antritte, letzte 10 Min auslaufen.", durationMin: 48, watchPlan: gemeldet }),
    /^Aus dem Plan fehlt auf der Uhr: 6 Antritte\.$/,
  );
  assert.equal(uhrHinweis({ detail: "x", durationMin: 30, watchPlan: { sport: "running", steps: [] } }), null, "leer heisst: noch nichts erzeugt");
});

// ── NACHBESSERN, WAS SCHON AUF DER UHR LIEGT ────────────────────────────────

test("nachbessern: eine falsche Struktur auf der Uhr muss neu hin, eine richtige nicht", () => {
  const zeile = (f) => ({ detail: f.detail, durationMin: f.durationMin, watchPlan: f.plan });
  assert.equal(uhrNachbesserungNoetig(zeile(ERICH_GRUNDLAUF), SCHWELLEN_ERICH), true);
  assert.equal(uhrNachbesserungNoetig(zeile(OK_ERICH_SUBSCHWELLE), SCHWELLEN_ERICH), false);
  assert.equal(uhrNachbesserungNoetig(zeile(OK_FYNN_KRAFT_LAENGER), SCHWELLEN_FYNN), false);
  // Fynns Lauf vom 13.11.: richtig gebaut, aber mit Rad-Watt als Ziel.
  assert.equal(uhrNachbesserungNoetig(zeile(FYNN_RADWATT), SCHWELLEN_FYNN), true);
  // Ohne Lauf-Schwelle ist 100-160 W nicht als falsch erkennbar — dann bleibt es.
  assert.equal(uhrNachbesserungNoetig(zeile(FYNN_RADWATT), null), false);
});

test("nachbessern konvergiert: was der Sammel-Push speichert, ist danach ohne Befund", () => {
  const zeile = (f, plan) => ({ detail: f.detail, durationMin: f.durationMin, watchPlan: plan });
  // Der Ersatz (Erich) ...
  const ersatz = vereinfachterPlan(ERICH_GRUNDLAUF.plan, ERICH_GRUNDLAUF.titel, 88, "x");
  assert.equal(uhrNachbesserungNoetig(zeile(ERICH_GRUNDLAUF, ersatz), SCHWELLEN_ERICH), false);
  // ... und die bereinigte Struktur (Fynn): normalisiert, Rad-Watt entfernt.
  const bereinigt = bereinigeZiele(normalisiereSchritte(FYNN_RADWATT.plan), SCHWELLEN_FYNN, { kadenzText: FYNN_RADWATT.detail }).plan;
  assert.equal(uhrNachbesserungNoetig(zeile(FYNN_RADWATT, bereinigt), SCHWELLEN_FYNN), false);
});

test("nachbessern ohne geplante Dauer: einmal versuchen, dann nicht bei jedem Lauf neu", () => {
  const ohneDauer = { detail: MX_SCHWELLE.detail, durationMin: null };
  assert.equal(uhrNachbesserungNoetig({ ...ohneDauer, watchPlan: MX_SCHWELLE.plan }), true);
  assert.equal(uhrNachbesserungNoetig({ ...ohneDauer, watchPlan: { ...MX_SCHWELLE.plan, nachgebaut: "2026-11-07" } }), false);
});

// ── ZIELWERTE: RAD-WATT IM LAUF, KADENZ ALS PULS ────────────────────────────

test("Lauf-Watt: Fynns Rad-Watt (100-160 W bei Lauf-CP 416 W) sind kein Ziel, seine lockeren 230-290 W schon", () => {
  const rad = pruefeZiel({ type: "power", min: 100, max: 140 }, "running", SCHWELLEN_FYNN);
  assert.equal(rad.ok, false);
  assert.match(rad.grund, /Rad-Watt statt Lauf-Watt/);
  assert.equal(pruefeZiel({ type: "power", min: 230, max: 290 }, "running", SCHWELLEN_FYNN).ok, true);
  // Auf dem Rad bleibt die weite Grenze: 80-90 W Einrollen bei FTP 200 (40 %) ist echt.
  assert.equal(pruefeZiel({ type: "power", min: 80, max: 90 }, "cycling", SCHWELLEN_FYNN).ok, true);
  const b = bereinigeZiele(normalisiereSchritte(FYNN_RADWATT.plan), SCHWELLEN_FYNN);
  assert.equal(b.verluste.filter((v) => v.art === "ziel-entfaellt").length, 2, "Einlaufen und Hauptteil verlieren die Rad-Watt");
});

test("Kadenz-Baender werden erkannt, in allen Schreibweisen des Coachs", () => {
  assert.deepEqual([...kadenzBaender("Kadenz 170–180 Schritte/min, auf dem Rad 85-95 U/min, Kadenz 90-100")].sort(), ["170-180", "85-95", "90-100"]);
  assert.equal(kadenzBaender("HF 140-155, 6:25-6:45/km").size, 0);
});

test("die Kadenz als Pulsziel faellt weg — ein gleich lautendes Pulsband im Text bleibt", () => {
  const b = bereinigeZiele(KADENZ_ALS_PULS.plan, { lthrRun: 175 }, { kadenzText: KADENZ_ALS_PULS.detail });
  assert.ok(b.plan.steps.every((s) => !s.target));
  assert.match(b.verluste[0].text, /Kadenz aus dem Plan/);
  // Ohne Text unveraendert wie bisher (175 bpm ist ein plausibler Schwellenpuls).
  assert.equal(bereinigeZiele(KADENZ_ALS_PULS.plan, { lthrRun: 175 }).plan, KADENZ_ALS_PULS.plan);
  // Steht dieselbe Zahl auch als Puls im Text, ist sie womoeglich gemeint.
  const auchPuls = bereinigeZiele(KADENZ_ALS_PULS.plan, { lthrRun: 175 }, { kadenzText: `${KADENZ_ALS_PULS.detail} Schwelle bei HF 170-180.` });
  assert.ok(auchPuls.plan.steps.every((s) => s.target), "HF 170-180 im Text: das Ziel bleibt");
  // Und die doppelte Einheit faellt ohnehin auf: an der Dauer und an den 30 Minuten, die niemand verlangt hat.
  assert.deepEqual(schwer(KADENZ_ALS_PULS), ["dauer", "gegenprobe"]);
});

test("geschaetzte Dauer rechnet Strecken mit dem Pace-Ziel des Schritts", () => {
  // 3x(20 s + 30 s) + 6x(800 m bei ~4:07/km + 2:15 Pause) = 2.5 + 33.3 Min.
  assert.equal(Math.round(geschaetzteMinuten(ALAIN_800.plan)), 36);
});
