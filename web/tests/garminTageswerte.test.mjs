// Garmin-Tageswerte tolerant lesen (Chlauslauf-Audit, 01.12.2026): ein Tag
// ohne Messung ist kein Fehler.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { herzfrequenzWerte } = await import("../lib/garminTageswerte.ts");
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("Herzfrequenz: heartRateValues null heisst keine Werte, kein Fehler", () => {
  assert.deepEqual(herzfrequenzWerte({ calendarDate: "2026-11-30", heartRateValues: null }), []);
  assert.deepEqual(herzfrequenzWerte({}), []);
  assert.deepEqual(herzfrequenzWerte(null), []);
  assert.deepEqual(herzfrequenzWerte({ heartRateValues: [[1, 52], [2, null], [3, 61], "kaputt", [4]] }), [52, 61]);
});

test("Verdrahtung: die Herzfrequenz geht nicht mehr ueber das Schema des SDK", () => {
  const g = lies("lib/garminConnect.ts");
  assert.doesNotMatch(g, /sdk\.health\.getHeartRate\(/, "das SDK wirft bei heartRateValues: null");
  assert.match(g, /garminRawGet\(userId, `\/wellness-service\/wellness\/dailyHeartRate\/\$\{displayName\}`, \{ date: iso \}\)/);
  assert.match(g, /const values = herzfrequenzWerte\(hr\);/);
});
