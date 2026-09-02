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
  assert.equal(vol.wert, "1.5");
  assert.equal(vol.delta, "+50 %");
  const dist = v.kennzahlen.find((k) => k.label === "Distanz");
  assert.equal(dist.wert, "15.0");
  assert.equal(dist.vorher, "war 10.0 km");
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

test("ohne Vorwoche kein Delta, ohne Laeufe kein Tempo", () => {
  const v = baueWochenvergleich([a("2026-09-01", { type: "cycling", title: "Rad" })], heute);
  assert.equal(v.kennzahlen.find((k) => k.label === "Einheiten").delta, null);
  assert.equal(v.kennzahlen.find((k) => k.label === "Ø Tempo Laufen").wert, null);
});
