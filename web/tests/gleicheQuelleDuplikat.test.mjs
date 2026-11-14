// Dieselbe Einheit, zweimal von DERSELBEN Quelle.
//
// Christof (0240b3d0) faehrt auf der Rolle mit Zwift: Garmin fuehrt die Fahrt
// dann als virtual_ride (von Zwift) UND als indoor_cycling (von der Uhr), und
// Strava hat beide als Kopie. Die Erkennung nahm an, eine Quelle liefere eine
// Einheit nur einmal — am 28.10.2026 standen deshalb zwei Einheiten da, mit
// zwei verschiedenen Rueckmeldungen. Die Zeilen unten sind die echten Werte
// dieses Tages (ohne Kennungen).
import { test } from "node:test";
import assert from "node:assert/strict";

const { groupLikelyDuplicateActivities } = await import("../lib/analyticsShaping.ts");

const zeile = (id, source, type, startedAt, durationMin, distanceKm = 0) => ({
  id,
  date: "2026-10-28",
  title: type,
  type,
  distanceKm,
  durationMin,
  avgHr: null,
  avgPaceMinPerKm: null,
  source,
  startedAt,
});

test("Rolle mit Zwift (28.10.): vier Zeilen aus zwei Quellen sind EINE Einheit", () => {
  const gruppen = groupLikelyDuplicateActivities([
    zeile("g1", "Garmin", "virtual_ride", "2026-10-28 16:40:45", 40, 19.29),
    zeile("g2", "Garmin", "indoor_cycling", "2026-10-28 16:40:42", 41, 19.3),
    zeile("s1", "Strava", "Rad", "2026-10-28T16:40:45Z", 40, 19.29),
    zeile("s2", "Strava", "Rad", "2026-10-28T16:40:42Z", 41, 19.3),
    zeile("k1", "Garmin", "strength_training", "2026-10-28 17:45:10", 33),
    zeile("k2", "Strava", "Kraft", "2026-10-28T17:45:10Z", 33),
  ]);
  const rad = gruppen.find((g) => g.activities.some((a) => a.id === "g1"));
  assert.deepEqual(rad.activities.map((a) => a.id).sort(), ["g1", "g2", "s1", "s2"], "die Rollenfahrt ist eine Einheit");
  const kraft = gruppen.find((g) => g.activities.some((a) => a.id === "k1"));
  assert.deepEqual(kraft.activities.map((a) => a.id).sort(), ["k1", "k2"], "die Kraft danach bleibt eine eigene Einheit");
  assert.equal(gruppen.length, 2);
});

test("Doppeltag: zwei gleich lange Laeufe derselben Quelle zu verschiedenen Zeiten bleiben zwei", () => {
  const gruppen = groupLikelyDuplicateActivities([
    zeile("m", "Garmin", "running", "2026-10-28 06:05:30", 45, 8.1),
    zeile("a", "Garmin", "running", "2026-10-28 18:10:00", 45, 8.1),
  ]);
  assert.equal(gruppen.length, 2);
});

test("Dieselbe Quelle ohne Startzeit (von Hand erfasst): zwei Einheiten, wie bisher", () => {
  const gruppen = groupLikelyDuplicateActivities([
    zeile("x", "Manuell", "Kraft", null, 30),
    zeile("y", "Manuell", "Kraft", null, 30),
  ]);
  assert.equal(gruppen.length, 2);
});

test("Gleicher Start, aber eine andere Sportart derselben Quelle: zwei Einheiten", () => {
  const gruppen = groupLikelyDuplicateActivities([
    zeile("r", "Garmin", "indoor_cycling", "2026-10-28 16:40:42", 40),
    zeile("l", "Garmin", "running", "2026-10-28 16:41:00", 40),
  ]);
  assert.equal(gruppen.length, 2);
});

// Bis zum 14.11.2026 stand hier das Gegenteil ("deutlich andere Dauer: zwei
// Einheiten"). Seit der Regel "derselbe Zeitraum ist dieselbe Einheit"
// (tests/dublettenZeitraum.test.mjs) ist das EIN Ereignis: die kurze Zeile
// liegt ganz im Zeitraum der langen — zwei Geraete, von denen eines frueher
// aufhoerte. Als zwei Einheiten gezaehlt waeren es 115 Minuten statt 75.
test("Gleicher Start, andere Dauer derselben Quelle: derselbe Zeitraum, eine Einheit", () => {
  const gruppen = groupLikelyDuplicateActivities([
    zeile("a", "Garmin", "indoor_cycling", "2026-10-28 16:40:42", 40),
    zeile("b", "Garmin", "indoor_cycling", "2026-10-28 16:41:30", 75),
  ]);
  assert.equal(gruppen.length, 1);
});

test("Gleicher Start derselben Quelle OHNE Dauer: der Zeitraum sagt nichts, es bleibt bei zwei", () => {
  const gruppen = groupLikelyDuplicateActivities([
    zeile("a", "Garmin", "indoor_cycling", "2026-10-28 16:40:42", 0),
    zeile("b", "Garmin", "indoor_cycling", "2026-10-28 16:41:30", 75),
  ]);
  assert.equal(gruppen.length, 2);
});
