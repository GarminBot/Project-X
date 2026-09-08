// Werte, die als eigene HealthKit-Samples kommen, aber zu einer Einheit
// gehoeren (lib/healthkit/einheitVerknuepfung.ts): Anstrengung (RPE),
// Apples Schaetzung, Laufdynamik.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fensterAus, verknuepfeWerte, EFFORT_TYP, EFFORT_GESCHAETZT_TYP } from "../lib/healthkit/einheitVerknuepfung.ts";

const Q = "HKQuantityTypeIdentifier";
const s = (type, value, over = {}) => ({ type, value, unit: null, startAt: new Date("2026-09-04T05:30:00Z"), endAt: new Date("2026-09-04T06:30:00Z"), ...over });

test("das Fenster einer Einheit aus Ortszeit-Stempel, Dauer und Geraete-Offset", () => {
  const f = fensterAus({ externalId: "hk-1", startedAt: "2026-09-04 07:30:00", durationMin: 60 }, 120);
  assert.equal(f.start.toISOString(), "2026-09-04T05:30:00.000Z");
  assert.equal(f.end.toISOString(), "2026-09-04T06:30:00.000Z");
  assert.equal(fensterAus({ externalId: null, startedAt: "2026-09-04 07:30:00", durationMin: 60 }, 120), null);
  assert.equal(fensterAus({ externalId: "hk-1", startedAt: null, durationMin: 60 }, 120), null);
  assert.equal(fensterAus({ externalId: "hk-1", startedAt: "07:30", durationMin: 60 }, 120), null);
});

test("die EINGEGEBENE Anstrengung wird RPE, Apples Schaetzung nur ein Detailfeld — und die spaetere Eingabe gewinnt", () => {
  const v = verknuepfeWerte([
    s(EFFORT_TYP, 6, { endAt: new Date("2026-09-04T06:31:00Z") }),
    s(EFFORT_TYP, 8, { endAt: new Date("2026-09-04T09:00:00Z") }), // spaeter korrigiert
    s(EFFORT_GESCHAETZT_TYP, 7.4),
  ]);
  assert.equal(v.rpe, 8);
  assert.equal(v.detail.anstrengungGeschaetzt, 7.4);
  // Nur die Schaetzung: kein RPE — die Selbstauskunft bleibt dem Athleten.
  const nurSchaetzung = verknuepfeWerte([s(EFFORT_GESCHAETZT_TYP, 5)]);
  assert.equal(nurSchaetzung.rpe, null);
  assert.equal(nurSchaetzung.detail.anstrengungGeschaetzt, 5);
  // Ausserhalb der Skala: nichts.
  assert.equal(verknuepfeWerte([s(EFFORT_TYP, 12)]).rpe, null);
});

test("Laufdynamik als Mittel, in den Einheiten, die HealthKit liefert", () => {
  const v = verknuepfeWerte([
    s(Q + "RunningGroundContactTime", 240, { unit: "ms" }),
    s(Q + "RunningGroundContactTime", 0.26, { unit: "s" }),
    s(Q + "RunningVerticalOscillation", 8.4, { unit: "cm" }),
    s(Q + "RunningVerticalOscillation", 0.086, { unit: "m" }),
    s(Q + "RunningStrideLength", 1.32, { unit: "m" }),
    s(Q + "RunningStrideLength", 128, { unit: "cm" }),
    // Ausreisser fallen weg.
    s(Q + "RunningGroundContactTime", 5000, { unit: "ms" }),
  ]);
  assert.equal(v.detail.bodenkontaktMs, 250);
  assert.equal(v.detail.vertikaleBewegungCm, 8.5);
  assert.equal(v.detail.schrittlaengeM, 1.3);
  assert.equal(v.rpe, null);
});

test("nichts Verwertbares -> leeres Ergebnis, nicht null-Felder", () => {
  const v = verknuepfeWerte([s(Q + "HeartRate", 150), s(EFFORT_TYP, null)]);
  assert.equal(v.rpe, null);
  assert.deepEqual(v.detail, {});
});
