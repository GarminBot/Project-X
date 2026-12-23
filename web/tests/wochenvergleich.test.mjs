/**
 * Die letzten sieben Tage gegen die sieben davor (lib/wochenvergleich.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { baueWochenvergleich } from "../lib/wochenvergleich.ts";

const heute = "2026-09-02";
const a = (date, t = {}) => ({ date, durationMin: 60, distanceKm: 10, avgHr: 140, type: "running", title: "Lauf", ...t });

test("Fenster: heute und die sechs Tage davor; davor die sieben davor", () => {
  const v = baueWochenvergleich([a("2026-09-02"), a("2026-08-27"), a("2026-08-26"), a("2026-08-19")], heute);
  assert.equal(v.von, "2026-08-27");
  assert.equal(v.bis, "2026-09-02");
  const einheiten = v.kennzahlen.find((k) => k.label === "Einheiten");
  assert.equal(einheiten.wert, "2", "02.09. und 27.08.");
  assert.equal(einheiten.vorher, "war 1", "26.08. ist die Vorwoche (20.08.-26.08.), 19.08. ist raus");
  assert.equal(einheiten.delta, "+100 %");
});

test("Volumen, Distanz und Prozent", () => {
  const v = baueWochenvergleich(
    [a("2026-09-01", { durationMin: 90, distanceKm: 15 }), a("2026-08-25", { durationMin: 60, distanceKm: 10 })],
    heute,
  );
  const vol = v.kennzahlen.find((k) => k.label === "Volumen");
  // Std/Min statt Dezimalstunde: "1.5" war die Angabe, die niemand im Kopf umrechnet.
  assert.equal(vol.wert, "1 Std 30 Min");
  assert.equal(vol.delta, "+50 %");
  const dist = v.kennzahlen.find((k) => k.label === "Distanz Laufen");
  assert.equal(dist.wert, "15.0");
  assert.equal(dist.vorher, "war 10.0 km");
});

test("Distanz zaehlt nur eine Sportart: Rad- und Laufkilometer werden nie addiert (R-153)", () => {
  const woche = [
    a("2026-09-01", { distanceKm: 12 }),
    a("2026-08-31", { type: "cycling", title: "Ausfahrt", distanceKm: 64 }),
    a("2026-08-25", { distanceKm: 10 }),
    a("2026-08-24", { type: "cycling", title: "Ausfahrt", distanceKm: 50 }),
  ];
  const kacheln = (o) => baueWochenvergleich(woche, heute, o).kennzahlen.filter((k) => k.einheit === "km");
  assert.deepEqual(kacheln().map((k) => [k.label, k.wert, k.vorher]), [["Distanz Laufen", "12.0", "war 10.0 km"]]);
  assert.deepEqual(kacheln({ reihenfolge: ["rad", "lauf"] }).map((k) => [k.label, k.wert, k.vorher]), [["Distanz Rad", "64.0", "war 50.0 km"]]);
});

test("Analyse: ueber mehreren Sportarten steht keine Kilometersumme, bei Zeit schon", async () => {
  const { readFileSync } = await import("node:fs");
  const quelle = readFileSync(new URL("../components/analytics/klartext/Wochenbalken.tsx", import.meta.url), "utf8");
  // Die Regel ist eine reine Funktion in einer Client-Datei mit JSX: hier nur sie ausfuehren.
  const rumpf = quelle.match(/export const mitSumme = \([^)]*\): boolean =>([\s\S]*?);\n/)[1];
  const mitSumme = new Function("a", "g", `return (${rumpf})`);
  const zwei = { segmente: [{ wert: 21 }, { wert: 64 }] };
  const eine = { segmente: [{ wert: 21 }, { wert: 0 }] };
  assert.equal(mitSumme({ jeSportart: true }, zwei), false);
  assert.equal(mitSumme({ jeSportart: true }, eine), true);
  assert.equal(mitSumme({}, zwei), true);
  // Beide Stellen mit einer Summe fragen sie: der Satz (auch fuer den Screenreader) und die Zahl ueber dem Balken.
  assert.equal(quelle.match(/mitSumme\(a, g\)/g).length, 2);
  const seite = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /name: "Distanz", einheit: "km"[^}]*jeSportart: true/);
});

test("Ø Tempo nur aus Laeufen, Radfahrten zaehlen dort nicht mit", () => {
  const v = baueWochenvergleich(
    [
      a("2026-09-01", { durationMin: 60, distanceKm: 10 }), // 6:00/km
      a("2026-08-31", { type: "cycling", title: "Rad", durationMin: 60, distanceKm: 30 }),
      a("2026-08-25", { durationMin: 65, distanceKm: 10 }), // 6:30/km vorher
    ],
    heute,
  );
  const tempo = v.kennzahlen.find((k) => k.label === "Ø Tempo Laufen");
  assert.equal(tempo.wert, "6:00");
  assert.equal(tempo.vorher, "war 6:30/km");
  assert.equal(tempo.delta, "−30 s/km");
  assert.equal(tempo.deltaTon, "gut", "schneller ist gut");
});

test("Ø Puls dauergewichtet; tiefer ist gut, hoeher neutral", () => {
  const v = baueWochenvergleich(
    [a("2026-09-01", { durationMin: 30, avgHr: 150 }), a("2026-08-31", { durationMin: 90, avgHr: 130 }), a("2026-08-25", { avgHr: 140 })],
    heute,
  );
  const puls = v.kennzahlen.find((k) => k.label === "Ø Puls");
  assert.equal(puls.wert, "135"); // (150*30 + 130*90)/120
  assert.equal(puls.delta, "−5 bpm");
  assert.equal(puls.deltaTon, "gut");
});

test("Rhythmus: sieben Tage chronologisch, die Woche davor gleich ausgerichtet, Sportanteile absteigend", () => {
  const v = baueWochenvergleich(
    [
      a("2026-09-02", { durationMin: 40 }), // Mi, heute
      a("2026-08-31", { type: "cycling", title: "Rad", durationMin: 120, distanceKm: 45 }), // Mo
      a("2026-08-31", { title: "Lauf abends", durationMin: 30 }), // Mo, zweite Einheit
      a("2026-08-24", { durationMin: 50 }), // Mo der Woche davor
    ],
    heute,
  );
  assert.equal(v.tage.length, 7);
  assert.equal(v.tage[0].date, "2026-08-27");
  assert.equal(v.tage[6].date, "2026-09-02", "heute zuletzt");
  assert.equal(v.vorherTage[0].date, "2026-08-20");
  assert.equal(v.vorherTage[4].date, "2026-08-24", "gleicher Versatz: tage[4] ist Mo 31.08., vorherTage[4] Mo 24.08.");
  assert.equal(v.tage[4].date, "2026-08-31");
  assert.equal(v.tage[4].minuten, 150, "zwei Einheiten am Montag summiert");
  assert.equal(v.tage[4].einheiten.length, 2);
  assert.equal(v.vorherTage[4].minuten, 50);
  assert.equal(v.tage[5].minuten, 0, "Dienstag leer");
  assert.deepEqual(
    v.sportAnteile.map((s) => [s.label, s.minuten, s.einheiten]),
    [
      ["Rad", 120, 1],
      ["Laufen", 70, 2],
    ],
    "absteigend nach Minuten",
  );
  assert.deepEqual(v.sportAnteileVorher.map((s) => [s.label, s.minuten]), [["Laufen", 50]]);
  assert.equal(v.trainingstage, 2, "Mo und Mi");
  assert.equal(v.trainingstageVorher, 1);
  assert.equal(v.laengste.titel, "Rad");
  assert.equal(v.laengste.minuten, 120);
  assert.equal(v.laengste.date, "2026-08-31");
});

test("ohne Einheiten: leere Tage, keine Anteile, keine laengste", () => {
  const v = baueWochenvergleich([], heute);
  assert.equal(v.tage.length, 7);
  assert.ok(v.tage.every((t) => t.minuten === 0 && t.einheiten.length === 0));
  assert.deepEqual(v.sportAnteile, []);
  assert.equal(v.trainingstage, 0);
  assert.equal(v.laengste, null);
});

test("ohne Vorwoche kein Delta, ohne Laeufe kein Tempo", () => {
  const v = baueWochenvergleich([a("2026-09-01", { type: "cycling", title: "Rad" })], heute);
  assert.equal(v.kennzahlen.find((k) => k.label === "Einheiten").delta, null);
  assert.equal(v.kennzahlen.find((k) => k.label === "Ø Tempo Laufen").wert, null);
});
