// Was gespeichert wird, muss auch stimmen, wenn es angezeigt wird.
//
// Diese Runde hat mehrere Felder aus der Datenbank auf die Oberflaeche geholt
// (Startzeit, Leistung, RPE, Zonen, Runden, Segmente, Schlafphasen, einzelne
// Mahlzeiten, Kalendertermine). Zwei davon koennen still falsch werden, ohne
// dass Typecheck oder Build etwas merken — genau die stehen hier.
import { test } from "node:test";
import assert from "node:assert/strict";
import { leseSchlafDetail } from "../lib/garminSleep.ts";
import { ortszeitAusStempel } from "../lib/time.ts";

// ── 1. Startzeit: die Ziffern SIND die Ortszeit ────────────────────────────
//
// Garmin legt "startTimeLocal" ab, Strava "start_date_local" — und Stravas
// Fassung traegt ein "Z", obwohl es keine UTC-Zeit ist. Wer das durch
// new Date() schickt, verschiebt jede Strava-Zeile um den Zonenversatz.
test("Startzeit wird textlich gelesen, nie umgerechnet", () => {
  assert.equal(ortszeitAusStempel("2026-08-30T07:42:11Z"), "07:42", "Stravas falsches Z darf nicht verschieben");
  assert.equal(ortszeitAusStempel("2026-08-30 07:42:11"), "07:42", "Garmins Form ohne Zone");
  assert.equal(ortszeitAusStempel("2026-08-30T07:42:11+02:00"), "07:42", "mit Versatz bleibt die Wanduhr");
  assert.equal(ortszeitAusStempel("2026-08-30T00:05:00Z"), "00:05", "kurz nach Mitternacht kippt nicht auf den Vortag");
});

test("ohne lesbaren Stempel gibt es keine geratene Uhrzeit", () => {
  assert.equal(ortszeitAusStempel(null), null);
  assert.equal(ortszeitAusStempel(""), null);
  assert.equal(ortszeitAusStempel("unlesbar"), null);
  assert.equal(ortszeitAusStempel("30.08.2026 07:42"), null, "anderes Datumsformat wird nicht geraten");
});

// ── 2. Schlafphasen: der Balken darf nicht wachsen ─────────────────────────
//
// sleepHours ist die SCHLAFzeit ohne Wachphasen. Wer "wach" mitstapelt, macht
// den Balken auf /analytics hoeher als die Zahl auf der Dashboard-Kachel —
// zwei Werte fuer dieselbe Nacht.
const std = (min) => (min != null && min > 0 ? Math.round((min / 60) * 100) / 100 : null);
function gestapelt(detail, sleepHours) {
  const d = leseSchlafDetail(detail);
  const summe = (std(d?.tiefMin) ?? 0) + (std(d?.remMin) ?? 0) + (std(d?.leichtMin) ?? 0);
  const rest = sleepHours != null && sleepHours - summe > 0.05 ? Math.round((sleepHours - summe) * 100) / 100 : null;
  return summe + (rest ?? 0);
}

test("gestapelte Phasen ergeben genau die Schlafzeit", () => {
  const d = { tiefMin: 82, leichtMin: 255, remMin: 102, wachMin: 18 };
  assert.ok(Math.abs(gestapelt(d, 7.4) - 7.4) < 0.02);
  // Wach ist bewusst NICHT dabei: mit den 18 Minuten waere es 7.7 h.
  const mitWach = (82 + 255 + 102 + 18) / 60;
  assert.ok(mitWach > 7.6, "Gegenprobe: mit Wachzeit waere der Balken zu hoch");
});

test("unvollstaendige Phasen fallen in 'ohne Aufteilung' statt zu fehlen", () => {
  assert.ok(Math.abs(gestapelt({ tiefMin: 60 }, 7) - 7) < 0.02);
  assert.ok(Math.abs(gestapelt(null, 6.5) - 6.5) < 0.02);
});

test("gespeichertes Detail wird geprueft, nicht gecastet", () => {
  assert.equal(leseSchlafDetail(null), null);
  assert.equal(leseSchlafDetail("kaputt"), null);
  assert.equal(leseSchlafDetail([1, 2]), null);
  assert.equal(leseSchlafDetail({ fremdesFeld: 1 }), null, "kein lesbares Feld = kein Detail");
  assert.equal(leseSchlafDetail({ tiefMin: -5 }), null, "negative Minuten sind kein Wert");
  const d = leseSchlafDetail({ tiefMin: 60, scoreLabel: "GOOD", spo2Prozent: 96 });
  assert.equal(d.tiefMin, 60);
  assert.equal(d.scoreLabel, "GOOD");
  assert.equal(d.remMin, null);
});

// ── 3. Handgelenktemperatur: geschrieben seit der Sync-App, gerendert seit 08.09. ──
test("Handgelenktemperatur und Atmungsstoerungen erscheinen in der Phasen-Zeile", async () => {
  const { renderSchlafDetail } = await import("../lib/garminSleep.ts");
  const d = leseSchlafDetail({ tiefMin: 80, remMin: 100, leichtMin: 270, wachMin: 10, handgelenkTempC: 35.83, atemstoerungen: 3 });
  assert.equal(d.handgelenkTempC, 35.83);
  assert.equal(d.atemstoerungen, 3);
  const text = renderSchlafDetail(d);
  assert.match(text, /Handgelenk 35\.83 °C/);
  assert.match(text, /3 Atmungsstoerungen/);
  // Ohne die Felder tauchen sie auch nicht als "null" auf — Garmin, WHOOP und
  // Polar kennen sie nicht.
  const garmin = leseSchlafDetail({ tiefMin: 80, score: 82 });
  assert.equal("handgelenkTempC" in garmin, false);
  assert.doesNotMatch(renderSchlafDetail(garmin), /Handgelenk/);
});
