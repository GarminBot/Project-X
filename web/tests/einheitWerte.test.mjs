// Alle Messwerte einer Einheit als Text (lib/einheitWerte.ts): was der Coach
// nach dem Training liest und auf Nachfrage nachschlaegt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { entwicklungText, rundeWerteText, vergleichText, verlaufText, verlaufZeilen, werteKurz, werteZeilen } from "../lib/einheitWerte.ts";
import { renderRunden } from "../lib/garminActivityDetail.ts";

const LAUF = {
  type: "running", date: "2026-12-24", title: "Dauerlauf", distanceKm: 10, durationMin: 50, avgHr: 150, calories: 657,
  avgWatts: 280, normalizedWatts: 290, maxWatts: 410, elevationGainM: 82, elevationLossM: 80,
  garminDetail: {
    startZeit: "2026-12-24T09:00:00", maxHr: 178, minHr: 96, trittfrequenz: 171.6, frequenzMax: 188, schritte: 8580,
    bodenkontaktMs: 240, bodenkontaktLinksPct: 49.6, schrittlaengeM: 1.14, vertikaleBewegungCm: 9.5, vertikalesVerhaeltnisPct: 8.3,
    bestesTempoMinProKm: 3.75, bewegtSek: 3000, gesamtSek: 3190, hoeheMinM: 402, hoeheMaxM: 455, atmungAvg: 34, atmungMin: 21, atmungMax: 44,
    trainingslastUhr: 142, vo2max: 54, trainingseffektAerob: 3.5, trainingseffektAnaerob: 0.4, tssUhr: 71.2, intensitaetUhr: 0.86, sensoren: ["Pulssensor"],
    phasen: [{ art: "gelaufen", sekunden: 2900, distanzM: 9800, puls: 151 }, { art: "gegangen", anzahl: 2, sekunden: 100, distanzM: 200 }],
    wetter: { tempC: 3, gefuehltC: 0, wind: "12 km/h N", feuchte: 81, einheit: "C" },
  },
};

test("Lauf: jeder Messwert steht da, mit Einheit", () => {
  assert.deepEqual(werteZeilen(LAUF), [
    "Zeit: 50:00 in Bewegung, mit Stopps 53:10",
    "Aufgeteilt: gelaufen 48:20 9.80 km Ø 151 bpm; gegangen 2-mal 1:40 200 m",
    "Schnellstes Tempo: 3:45/km",
    "Puls: tiefster 96 bpm",
    "Schrittfrequenz: Ø 172 Schritte/min, höchste 188, zusammen 8580 Schritte",
    "Laufdynamik (Ø der ganzen Einheit): Bodenkontakt 240 ms (links 49.6 %, rechts 50.4 %), Schrittlänge 1.14 m, vertikale Bewegung 9.5 cm (8.3 % der Schrittlänge)",
    "Laufleistung (nicht mit Radwatt vergleichbar): Ø 280 W, normalisiert 290 W, höchste 410 W",
    "Höhe: 82 m bergauf, 80 m bergab, zwischen 402 und 455 m ü. M.",
    "Atmung: Ø 34/min, 21 bis 44/min",
    "Wetter: 3 °C, gefühlt 0 °C, Wind 12 km/h N, 81 % Luftfeuchte",
    "Rechnung der Uhr: Trainingslast 142 (Skala der Uhr, nicht die Belastung aus dem Kontext), VO2max 54",
    "Angeschlossene Sensoren: Pulssensor",
  ]);
  assert.equal(
    werteKurz(LAUF),
    "Schrittfrequenz Ø 172 Schritte/min, Bodenkontakt 240 ms (links 49.6 %, rechts 50.4 %), Schrittlänge 1.14 m, vertikale Bewegung 9.5 cm (8.3 % der Schrittlänge), Atmung Ø 34/min",
  );
});

test("im Chat steht eine kurze Zeile zur neuesten Einheit, mit Datum und ohne Urteil", async () => {
  const { zonenZeile } = await import("../lib/coach.ts");
  const zeile = (liste) => zonenZeile(liste).split("\n").filter((z) => z.startsWith("- Weitere Messwerte"));
  const [kurz, ...rest] = zeile([LAUF, { ...LAUF, date: "2026-12-22" }]);
  assert.deepEqual(rest, [], "nur die neueste");
  assert.match(kurz, /^- Weitere Messwerte, Ø der ganzen Einheit \(2026-12-24, Dauerlauf\): Schrittfrequenz Ø 172 Schritte\/min, Bodenkontakt 240 ms/);
  assert.match(kurz, /ausser der Frequenz ohne Soll/);
  assert.ok(kurz.length < 330, `zu lang fuer jede Nachricht: ${kurz.length}`);
  assert.deepEqual(zeile([{ ...LAUF, garminDetail: { trittfrequenz: 171 } }]), ["- Weitere Messwerte, Ø der ganzen Einheit (2026-12-24, Dauerlauf): Schrittfrequenz Ø 171 Schritte/min"]);
  assert.deepEqual(zeile([{ ...LAUF, garminDetail: { kalorien: 600 } }]), []);
});

test("auf Anfrage kommt dazu, was sonst schon woanders steht oder verwechselt wuerde", () => {
  const ohne = werteZeilen(LAUF).join("\n");
  const mit = werteZeilen(LAUF, { anfrage: true }).join("\n");
  for (const m of [/höchster 178 bpm, tiefster 96 bpm/, /657 kcal/, /Trainingseffekt aerob 3\.5\/5, anaerob 0\.4\/5/, /TSS 71\.2 nach der Schwelle auf der Uhr/, /Intensität 0\.86 nach/]) {
    assert.match(mit, m);
    assert.doesNotMatch(ohne, m);
  }
});

test("Rad: Trittfrequenz, Leistung und Pedalwerte, geschaetzte Watt heissen so", () => {
  const fahrt = {
    type: "cycling", avgWatts: 210, normalizedWatts: 232, maxWatts: 640, deviceWatts: true,
    garminDetail: {
      trittfrequenz: 88, balanceLinksPct: 49, drehmomentLinksPct: 82, drehmomentRechtsPct: 80, trittruheLinksPct: 21, stehendSek: 95, stehendAnzahl: 3, arbeitKj: 756,
      leistungsZonenMinuten: [{ zone: 1, von: 0, bis: 140, minuten: 12 }, { zone: 7, von: 380, minuten: 1 }, { zone: 2, minuten: 0 }],
    },
  };
  assert.deepEqual(werteZeilen(fahrt), [
    "Trittfrequenz: Ø 88 U/min",
    "Leistung: Ø 210 W, normalisiert 232 W, höchste 640 W, Arbeit 756 kJ",
    "Zeit je Leistungszone: Z1 (0-140 W) 12 Min, Z7 (ab 380 W) 1 Min",
    "Tritt: links 49 %, rechts 51 %, Drehmoment-Wirksamkeit links 82 %, rechts 80 %, Gleichmässigkeit links 21 %, im Stehen 1:35 (3-mal)",
  ]);
  assert.match(werteZeilen({ ...fahrt, deviceWatts: false })[1], /geschätzt, ohne Leistungsmesser/);
});

test("Kraft und Schwimmen: Saetze mit Pausen, Zuege und Bahnen", () => {
  const satz = { uebung: "bench press", wiederholungen: 8, gewichtKg: 60, dauerSek: 40, pauseSek: 90 };
  const kraft = { type: "strength_training", garminDetail: { kraftSaetze: [satz, { ...satz, gewichtKg: 62.5, pauseSek: 100 }, { uebung: "plank", dauerSek: 65 }, { wiederholungen: 10 }] } };
  assert.deepEqual(werteZeilen(kraft), ["Kraftsätze: bench press 8x 60 kg in 0:40, 8x 62.5 kg in 0:40; plank 1:05; Übung ohne Namen 10x, Pausen Ø 1:35"]);
  const schwimmen = { type: "lap_swimming", garminDetail: { trittfrequenz: 28, bahnen: 40, beckenM: 25, zuege: 720, zuegeJeBahn: 18, swolf: 43, schwimmstil: "Kraul" } };
  assert.deepEqual(werteZeilen(schwimmen), ["Zugfrequenz: Ø 28 Züge/min", "Im Wasser: 40 Bahnen zu 25 m, 720 Züge, 18 je Bahn, SWOLF 43 (Sekunden plus Züge je Bahn), Kraul"]);
});

test("ohne Messwerte keine Zeile, und ein kurzer Halt ist keine Meldung wert", () => {
  for (const garminDetail of [null, undefined, {}, { maxHr: 170 }, { bewegtSek: 3000, gesamtSek: 3030 }, { hoeheMinM: 400, hoeheMaxM: 404 }]) {
    assert.deepEqual(werteZeilen({ type: "running", garminDetail }), [], JSON.stringify(garminDetail));
    assert.equal(werteKurz({ type: "running", garminDetail }), "");
  }
  // Unter Dach gilt kein Wetter (R-153).
  assert.doesNotMatch(werteZeilen({ ...LAUF, title: "Laufband" }).join("\n"), /Wetter/);
});

test("je Runde: die weiteren Werte stehen in Klammern, aber nur auf Wunsch", () => {
  const detail = {
    runden: [{ art: "belastung", distanzM: 1000, sekunden: 230, paceMinProKm: 3.83, puls: 172, frequenz: 182 }, { art: "pause", distanzM: 200, sekunden: 90, puls: 150 }],
    rundenMehr: [{ maxPuls: 179, bodenkontaktMs: 221, schrittlaengeM: 1.43, atmung: 41, hmAuf: 3, hmAb: 0 }, {}],
  };
  assert.equal(renderRunden(detail, "running"), "- Runden: 1. Belastung, 1.00 km, 3:50, 3:50/km, 172 bpm, 182 Schritte/min | 2. Pause, 200 m, 1:30, 150 bpm");
  assert.equal(
    renderRunden(detail, "running", undefined, true),
    "- Runden: 1. Belastung, 1.00 km, 3:50, 3:50/km, 172 bpm, 182 Schritte/min (max. 179 bpm, Bodenkontakt 221 ms, Schrittlänge 1.43 m, Atmung 41/min, +3/-0 Hm) | 2. Pause, 200 m, 1:30, 150 bpm",
  );
  assert.equal(rundeWerteText({ normWatt: 250, maxWatt: 400, balanceLinksPct: 48.5 }, "cycling"), "normalisiert 250 W, max. 400 W, Leistung links 48.5 %, rechts 51.5 %");
  assert.equal(rundeWerteText({ normWatt: 250, maxWatt: 400 }, "running"), "", "Laufwatt je Runde ist keine Radleistung");
  assert.equal(rundeWerteText({ bahnen: 4, zuegeJeBahn: 18, swolf: 44 }, "lap_swimming"), "4 Bahnen, 18 Züge je Bahn, SWOLF 44");
});

test("viele Runden: Art, Frequenz und Technik stehen je Gruppe, mit dem Verlauf", () => {
  // 20x 30/15: die Bodenkontaktzeit steigt im letzten Drittel.
  const runden = Array.from({ length: 40 }, (_, i) => (i % 2 ? { art: "pause", sekunden: 15, puls: 170 } : { art: "belastung", sekunden: 30, paceMinProKm: 3.5, puls: 180, frequenz: 190 }));
  const rundenMehr = runden.map((r, i) => (r.art === "belastung" ? { bodenkontaktMs: i < 26 ? 200 : 214 } : {}));
  const zeile = renderRunden({ runden, rundenMehr }, "running", undefined, true);
  assert.match(zeile, /20x Belastung, 0:30: Ø 3:30\/km, 180 bpm, 190 Schritte\/min, Bodenkontakt 205 ms, erstes bis letztes Drittel/);
  assert.match(zeile, /Bodenkontakt 200 ms → 3:30\/km, 180 bpm, 190 Schritte\/min, Bodenkontakt 200 ms → 3:30\/km, 180 bpm, 190 Schritte\/min, Bodenkontakt 214 ms \| 20x Pause, 0:15/);
  assert.doesNotMatch(renderRunden({ runden, rundenMehr }, "running"), /Bodenkontakt/, "ungefragt bleibt die Zeile kurz");
});

test("Verlauf: auch die Werte aus dem groeberen Raster, je Abschnitt der richtige Teil", () => {
  const n = 600;
  const jeSek = (f) => Array.from({ length: n }, (_, i) => f(i));
  const v = {
    schrittSek: 1, startAt: "2026-12-24T09:00:00Z",
    reihen: { heartRate: jeSek((i) => 140 + Math.floor(i / 60)), distance: jeSek(() => 10 / 3), cadence: jeSek((i) => (i < 300 ? 176 : 168)), altitude: jeSek(() => 400) },
    zusatz: { schrittSek: 10, reihen: { bodenkontaktMs: Array.from({ length: 60 }, (_, i) => (i < 54 ? 240 : 260)), schrittlaengeCm: new Array(60).fill(113), atmung: new Array(60).fill(null).fill(38, 6, 12) } },
  };
  const zeilen = verlaufZeilen({ type: "running", workoutSeries: v });
  assert.equal(zeilen.length, 10);
  assert.equal(zeilen[0], "0-10%: 140 bpm, 5:00/km, 400 m ü. M., 176 Schritte/min, Bodenkontakt 240 ms, Schrittlänge 1.13 m");
  assert.match(zeilen[1], /Atmung 38\/min$/);
  assert.equal(zeilen[9], "90-100%: 149 bpm, 5:00/km, 400 m ü. M., 168 Schritte/min, Bodenkontakt 260 ms, Schrittlänge 1.13 m");
  assert.deepEqual(verlaufZeilen({ type: "running", workoutSeries: null }), []);
});

/** 20x 30/15 Sekunden als Messreihe: schnell 190 Schritte und 4 m/s, in der Pause 160 und 2 m/s. */
const INTERVALLE = {
  schrittSek: 1, startAt: "2026-12-24T09:00:00Z",
  reihen: {
    heartRate: new Array(900).fill(172), altitude: new Array(900).fill(410), power: new Array(900).fill(300),
    cadence: Array.from({ length: 900 }, (_, i) => (i % 45 < 30 ? 190 : 160)),
    distance: Array.from({ length: 900 }, (_, i) => (i % 45 < 30 ? 4 : 2)),
  },
  zusatz: { schrittSek: 10, reihen: { bodenkontaktMs: new Array(90).fill(230), atmung: new Array(90).fill(44), balanceLinksPct: new Array(90).fill(49) } },
};
const RUNDEN = Array.from({ length: 40 }, (_, i) => (i % 2 ? { sekunden: 15, paceMinProKm: 8.33 } : { sekunden: 30, paceMinProKm: 4.17 }));
const verlauf = (runden, mehr = {}) => verlaufText({ type: "running", workoutSeries: INTERVALLE, garminDetail: runden && { runden }, ...mehr }, "\n").split("\n");

test("Verlauf: wo ein Abschnitt schnelle Runden und Pausen mischt, stehen Tempo und Frequenz nicht da", () => {
  const [kopf, ...zeilen] = verlauf(RUNDEN);
  assert.match(kopf, /^Verlauf in 10 Abschnitten zu 1:30, nur mit Puls, Höhe und Atmung\. .* mischt schnelle Runden und Pausen, .* steht bei den Runden:$/);
  assert.deepEqual(zeilen, Array.from({ length: 10 }, (_, i) => `${i * 10}-${i * 10 + 10}%: 172 bpm, 410 m ü. M., Atmung 44/min`));
  // Eine Pause im Stehen hat kein Tempo.
  assert.match(verlauf(RUNDEN.map((r, i) => (i % 2 ? { sekunden: 15 } : r)))[0], /nur mit Puls/);
  // Beim Rad zaehlen die Watt: gleich schnell, aber 300 gegen 120.
  const rad = RUNDEN.map((r, i) => ({ ...r, paceMinProKm: 1.8, watt: i % 2 ? 120 : 300 }));
  assert.match(verlauf(rad, { type: "cycling" })[0], /nur mit Puls/);
  assert.match(verlauf(rad)[0], /je ein Mittelwert/, "beim Laufen zaehlt das Tempo");
});

test("Verlauf: sonst steht alles da, und die Ueberschrift sagt, dass ein Abschnitt mittelt", () => {
  const alles = (runden, warum) => {
    const [kopf, ...zeilen] = verlauf(runden);
    assert.match(kopf, /^Verlauf in 10 Abschnitten zu 1:30, je ein Mittelwert \(was kürzer war als ein Abschnitt, ist darin gemischt\):$/, warum);
    assert.deepEqual(zeilen, verlaufZeilen({ type: "running", workoutSeries: INTERVALLE }), warum);
    assert.match(zeilen[0], /^0-10%: 172 bpm, 5:00\/km, 300 W, 410 m ü\. M\., 180 Schritte\/min, Bodenkontakt 230 ms, Leistung links 49/, warum);
  };
  alles(null, "ohne Runden");
  alles(RUNDEN.map((r) => ({ ...r, paceMinProKm: 5 })), "automatische Runden im gleichen Tempo");
  alles(RUNDEN.map(({ sekunden }) => ({ sekunden })), "Runden ohne Tempo");
  alles(RUNDEN.map((r, i) => ({ ...r, paceMinProKm: i < 34 ? 5 : r.paceMinProKm })), "nur ein paar Antritte am Schluss");
  alles(RUNDEN.slice(0, 3), "zu wenige Runden");
  alles([{ sekunden: 300, paceMinProKm: 4 }, { sekunden: 60, paceMinProKm: 7 }, { sekunden: 300, paceMinProKm: 4 }, { sekunden: 240, paceMinProKm: 6 }], "Runden laenger als ein Abschnitt");
  assert.equal(verlaufText({ type: "running", workoutSeries: null }, " | "), "", "ohne Messreihe auch keine Ueberschrift");
});

test("geraffte Runden ohne Kennzeichnung der Uhr sagen, welche die schnellen sind", () => {
  const text = (runden, typ = "running") => renderRunden({ runden }, typ);
  assert.match(text(RUNDEN), /20x 0:30 \(die schnellen\): Ø 4:10\/km.* \| 20x 0:15 \(die langsamen dazwischen\): Ø 8:20\/km/);
  assert.match(text(RUNDEN.map((r, i) => ({ ...r, art: i % 2 ? "pause" : "belastung" }))), /20x Belastung, 0:30: Ø .* \| 20x Pause, 0:15: Ø/);
  // Gleich schnell oder ohne Tempo: keine Behauptung.
  assert.doesNotMatch(text(RUNDEN.map((r) => ({ ...r, paceMinProKm: 5 }))), /schnellen|langsamen/);
  assert.doesNotMatch(text(RUNDEN.map(({ sekunden }) => ({ sekunden, puls: 150 }))), /schnellen|langsamen/);
});

const frueher = (tag, mehr = {}, detail = {}) => ({
  type: "running", date: `2026-12-${tag}`, distanceKm: 10, durationMin: 51, avgHr: 152, ...mehr, garminDetail: { trittfrequenz: 168, bodenkontaktMs: 250, ...detail },
});

test("Vergleich: nur seine aehnlich schnellen Einheiten, ab drei Stueck", () => {
  const drei = [frueher(20), frueher(18), frueher(16, {}, { trittfrequenz: 171, bodenkontaktMs: 247 })];
  assert.equal(vergleichText(LAUF, drei), "Seine letzten 3 ähnlich schnellen Einheiten im Schnitt: 5:06/km, Ø Puls 152, 169 Schritte/min, Bodenkontakt 249 ms");
  assert.equal(vergleichText(LAUF, drei.slice(1)), "", "zwei sind kein Massstab");
  const ungeeignet = {
    "viel langsamer": frueher(14, { durationMin: 62 }),
    Intervalle: frueher(14, {}, { runden: [{ art: "belastung", sekunden: 30 }] }),
    "dieselbe Einheit": frueher(24),
    "ohne Frequenz": frueher(14, {}, { trittfrequenz: undefined }),
    "andere Sportart": frueher(14, { type: "trail_running" }),
  };
  for (const [name, x] of Object.entries(ungeeignet)) assert.equal(vergleichText(LAUF, [drei[0], drei[1], x]), "", name);
  assert.equal(vergleichText({ ...LAUF, garminDetail: { ...LAUF.garminDetail, runden: [{ art: "belastung" }] } }, drei), "", "Intervalle sind kein Schnitt");
  assert.equal(vergleichText({ ...LAUF, type: "cycling" }, drei.map((x) => ({ ...x, type: "cycling" }))), "");
});

test("Entwicklung: je Einheit eine Zeile und der Schnitt je Monat", () => {
  const alt = { ...frueher(10, { durationMin: 55 }, { trittfrequenz: 164, bodenkontaktMs: 262 }), date: "2026-11-10" };
  const text = entwicklungText([LAUF, frueher(20), { ...frueher(19), garminDetail: { maxHr: 170 } }, alt]);
  const zeilen = text.split("\n");
  assert.match(zeilen[1], /^2026-12-24 running: 10 km, 5:00\/km, Ø Puls 150, Schrittfrequenz Ø 172 Schritte\/min, Bodenkontakt 240 ms/);
  assert.equal(zeilen[3], "2026-11-10 running: 10 km, 5:30/km, Ø Puls 152, Schrittfrequenz Ø 164 Schritte/min, Bodenkontakt 262 ms");
  assert.deepEqual(zeilen.slice(4, 7), [
    "Schnitt je Monat:",
    "2026-12 running (2): 5:03/km, Ø Puls 151, 170 Schritte/min, Bodenkontakt 245 ms",
    "2026-11 running (1): 5:30/km, Ø Puls 152, 164 Schritte/min, Bodenkontakt 262 ms",
  ]);
  assert.match(zeilen[7], /vergleich nur ähnlich schnelle Einheiten/);
  assert.equal(entwicklungText([{ ...LAUF, garminDetail: null }]), "");
  assert.doesNotMatch(entwicklungText([LAUF, frueher(20)]), /je Monat/, "ein Monat allein ist kein Verlauf");
  assert.match(entwicklungText(Array.from({ length: 30 }, () => frueher(20))), /^Messwerte je Einheit, neueste zuerst \(20 von 30\):/);
});
