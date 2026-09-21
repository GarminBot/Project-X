// Pace-Zonen: die Grenzen aus der Schwellenpace, und die Zeit je Zone aus den
// Runden der Uhr.
//
// Anlass (21.09.2026): "unten bei den Pulszonen sollen auch die Pace-Zonen
// eingebaut sein, damit man sieht, wie lange man in welcher Pace-Zone
// gelaufen ist". Die Uhr liefert keine Zeit je Pace-Zone — nur Runden mit
// Sekunden und Tempo. Geprueft wird die ZUSAGE der Rechnung: welche Runde in
// welche Zone faellt, wann die Runden zaehlen und wann die Ø-Pace der ganzen
// Einheit einspringt, und dass es NICHT die Watt-Tabelle ist (ein lockerer
// Dauerlauf muss in Zone 2 landen, nicht in Zone 3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PACE_FAKTOR, PCT_FTP, paceZone } from "../lib/uhr/zielUmrechnung.ts";
import { RUNDEN_MINDESTDECKUNG, paceBereiche, paceZonenGrenzen, paceZonenZeit } from "../lib/paceZonen.ts";
import { paceMinSek } from "../lib/zeitformat.ts";
import { formatPace } from "../lib/analyticsShaping.ts";
import { formatWert } from "../lib/svgChart.ts";

// Ein Laeufer mit Schwellenpace 4:30 — die Zahl, an der sich alles unten misst.
const T = 4.5;

test("die Zonengrenzen aus der Schwellenpace", async (t) => {
  await t.test("4:30 ergibt >5:48 / 5:08–5:48 / 4:46–5:08 / 4:27–4:46 / <4:27", () => {
    const g = paceZonenGrenzen(T);
    assert.ok(g);
    assert.deepEqual(paceBereiche(g, "/km"), [">5:48/km", "5:08–5:48/km", "4:46–5:08/km", "4:27–4:46/km", "<4:27/km"]);
  });

  await t.test("Z1 ist die GROESSTE Zahl: bei Pace heisst groesser langsamer", () => {
    const g = paceZonenGrenzen(T);
    assert.ok(g.z1 > g.z2 && g.z2 > g.z3 && g.z3 > g.z4, "die Grenzen fallen von Z1 nach Z4");
  });

  await t.test("ohne Schwellenpace keine Grenzen — statt Grenzen um null herum", () => {
    for (const v of [null, undefined, 0, -1, NaN]) assert.equal(paceZonenGrenzen(v), null, String(v));
  });
});

test("welche Pace in welche Zone faellt", async (t) => {
  await t.test("die typischen Einheiten eines 4:30-Laeufers", () => {
    assert.equal(paceZone(6.0, T), 1, "6:00 ist Erholung");
    assert.equal(paceZone(5.67, T), 2, "5:40 ist Grundlage");
    assert.equal(paceZone(5.08, T), 3, "5:05 ist Tempo");
    assert.equal(paceZone(4.75, T), 4, "4:45 ist Schwelle");
    assert.equal(paceZone(4.33, T), 5, "4:20 ist darueber");
  });

  await t.test("eine Pace genau auf der Grenze zaehlt zur langsameren Zone — wie beim Puls", () => {
    assert.equal(paceZone(T * PACE_FAKTOR.z1, T), 1);
    assert.equal(paceZone(T * PACE_FAKTOR.z2, T), 2);
    assert.equal(paceZone(T * PACE_FAKTOR.z3, T), 3);
    assert.equal(paceZone(T * PACE_FAKTOR.z4, T), 4);
  });

  await t.test("und es ist NICHT die Watt-Tabelle: 80 % der Schwellengeschwindigkeit sind Grundlage, nicht Tempo", () => {
    // Der Grund, warum die Pace eine eigene Tabelle hat: nach Coggan (PCT_FTP)
    // laege ein Anteil von 0.8 in Zone 3 — ein lockerer Dauerlauf als
    // "Tempo", und die Locker-Quote der Analyse waere systematisch zu tief.
    const anteil = 0.8;
    const cogganZone = PCT_FTP.findIndex((p) => anteil <= p) + 1;
    assert.equal(cogganZone, 3, "die Watt-Tabelle sagt Zone 3 (das ist der Fehler, den es zu vermeiden gilt)");
    assert.equal(paceZone(T / anteil, T), 2, "die Pace-Tabelle sagt Zone 2");
  });
});

// Eine Runde: Sekunden und Pace. Puls und Distanz spielen hier keine Rolle.
const runde = (sekunden, pace) => ({ sekunden, paceMinProKm: pace });
const lauf = (durationMin, avgPace, runden) => ({ type: "running", durationMin, avgPaceMinPerKm: avgPace, runden });

test("die Zeit je Zone aus den Runden", async (t) => {
  await t.test("jede Runde zaehlt mit ihren Sekunden in die Zone ihrer Pace", () => {
    // 60 Minuten: 10 Min einlaufen (Z1), 40 Min Grundlage (Z2), 10 Min Schwelle (Z4).
    const z = paceZonenZeit([lauf(60, 5.4, [runde(600, 6.2), runde(1200, 5.5), runde(1200, 5.6), runde(600, 4.6)])], T);
    assert.deepEqual(z.minuten.map((m) => Math.round(m)), [10, 40, 0, 10, 0]);
    assert.equal(z.gemessen, 1);
    assert.equal(z.geschaetzt, 0);
  });

  await t.test("ohne Runden zaehlt die GANZE Einheit nach ihrer Ø-Pace — und wird als Schaetzung gezaehlt", () => {
    const z = paceZonenZeit([lauf(45, 5.5, null)], T);
    assert.deepEqual(z.minuten, [0, 45, 0, 0, 0]);
    assert.equal(z.gemessen, 0);
    assert.equal(z.geschaetzt, 1);
  });

  await t.test("decken die Runden weniger als zwei Drittel der Einheit ab, sagt ihre Summe nichts mehr", () => {
    // Der Fall aus der lokalen Datenbank: 6 Intervall-Runden a 3 Minuten in
    // einer 68-Minuten-Einheit. Aus den Runden allein waere die Einheit zu
    // 100 % Zone 5 — der Rest (Einlaufen, Pausen, Auslaufen) waere verschwunden.
    const intervalle = Array.from({ length: 6 }, () => runde(177, 3.65));
    const z = paceZonenZeit([lauf(68, 5.2, intervalle)], T);
    assert.equal(z.gemessen, 0, "die Runden zaehlen nicht");
    assert.equal(z.geschaetzt, 1, "stattdessen die Ø-Pace der Einheit");
    assert.deepEqual(z.minuten, [0, 68, 0, 0, 0], "5:12 ist Zone 2 (5:08–5:48) — und die 68 Minuten sind vollstaendig");
    assert.ok(RUNDEN_MINDESTDECKUNG > 0.5 && RUNDEN_MINDESTDECKUNG < 1, "die Schwelle liegt zwischen der Haelfte und allem");
  });

  await t.test("Runden ohne Tempo (Pausen im Stand, Altbestand) zaehlen nicht zur Deckung", () => {
    // 40 Minuten Runden mit Tempo, 30 Minuten ohne: 40/70 < 2/3 → Schaetzung.
    const z = paceZonenZeit([lauf(70, 5.3, [runde(1200, 5.5), runde(1200, 5.5), { sekunden: 1800 }])], T);
    assert.equal(z.gemessen, 0);
    assert.equal(z.geschaetzt, 1);
    assert.equal(z.minuten.reduce((a, b) => a + b, 0), 70);
  });

  await t.test("nur Laeufe — eine Radfahrt mit Runden bleibt draussen, ohne dass der Aufrufer filtern muss", () => {
    const z = paceZonenZeit([{ type: "cycling", durationMin: 90, avgPaceMinPerKm: 2.1, runden: [runde(5400, 2.1)] }, lauf(30, 5.5, null)], T);
    assert.deepEqual(z.minuten, [0, 30, 0, 0, 0]);
    assert.equal(z.geschaetzt, 1);
  });

  await t.test("ein Lauf ohne Runden UND ohne Ø-Pace fehlt in der Summe — und wird gezaehlt, damit die Kopfzeile es sagen kann", () => {
    const z = paceZonenZeit([lauf(30, null, null)], T);
    assert.deepEqual(z.minuten, [0, 0, 0, 0, 0]);
    assert.equal(z.ohne, 1);
  });
});

test("eine Schreibweise fuer die Pace: m:ss", async (t) => {
  await t.test("4.75 ist 4:45, 4.5 ist 4:30, und 59.6 Sekunden runden in die naechste Minute", () => {
    assert.equal(paceMinSek(4.75), "4:45");
    assert.equal(paceMinSek(4.5), "4:30");
    assert.equal(paceMinSek(4.999), "5:00");
    assert.equal(paceMinSek(5), "5:00");
    assert.equal(paceMinSek(4.05), "4:03");
  });

  await t.test("die zwei aelteren Formatierer liefern dasselbe — eine Implementierung", () => {
    for (const v of [3.2, 4.18, 4.68, 4.999, 5.72, 6.0]) {
      assert.equal(formatPace(v), `${paceMinSek(v)}/km`, String(v));
      assert.equal(formatWert(v, "pace"), paceMinSek(v), String(v));
    }
  });
});
