// Der Apple-Health-Parser gegen die ERSTMALS BELEGTEN echten Kennungen.
//
// Am 27.08.2026, 22:07 kam in Produktion der erste automatische Push von
// Health Auto Export an (connections.meta.letzterEingang) — mit zehn
// Metrik-Namen, die bis dahin nirgends verbindlich dokumentiert waren.
// Diese Datei haelt fest, was davon verwertet wird und was nicht: die
// Geh-Analyse-Metriken bleiben ignoriert (wer die Praefix-Liste "aufraeumt"
// und z.B. "walking_running_distance" faelschlich als Distanz uebernimmt,
// faellt hier auf), waehrend "step_count" seit dem Schritte-Ausbau
// (TDEE-Alltagsanteil) VERWERTET wird — vorher war es bewusst ignoriert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAppleHealthPayload, istAppleHealthPayload } from "../lib/appleHealthPayload.ts";

// Neun der zehn Namen WOERTLICH aus der Produktions-Spur vom 27.08.2026 —
// alle ohne Abnehmer bei uns. Der zehnte (step_count) steht unten im
// eigenen Test, weil er inzwischen verwertet wird.
const PRODUKTION_IGNORIERT = [
  "active_energy",
  "headphone_audio_exposure",
  "walking_double_support_percentage",
  "flights_climbed",
  "walking_running_distance",
  "walking_asymmetry_percentage",
  "walking_speed",
  "basal_energy_burned",
  "walking_step_length",
];

const metrik = (name, units, data) => ({ name, units, data });

test("die neun Geh-Analyse-Metriken des Produktions-Pushs bleiben ignoriert", () => {
  const body = {
    data: {
      metrics: PRODUKTION_IGNORIERT.map((name) =>
        metrik(name, "count", [{ date: "2026-08-27 00:00:00 +0200", qty: 1234 }]),
      ),
    },
  };
  assert.ok(istAppleHealthPayload(body));
  const r = parseAppleHealthPayload(body);
  assert.equal(r.tage.length, 0, "eine Geh-Metrik wurde faelschlich als Gesundheitswert uebernommen");
  assert.equal(r.erkannt.length, 0);
  assert.deepEqual([...r.ignoriert].sort(), [...PRODUKTION_IGNORIERT].sort());
});

test("step_count wird seit dem Schritte-Ausbau verwertet — als Tagessumme", () => {
  const body = {
    data: {
      metrics: [
        // Zwei Intraday-Scheiben desselben Tages: summieren, nicht mitteln.
        metrik("step_count", "count", [
          { date: "2026-08-28 00:00:00 +0200", qty: 4000 },
          { date: "2026-08-28 12:00:00 +0200", qty: 5843 },
        ]),
      ],
    },
  };
  const r = parseAppleHealthPayload(body);
  assert.equal(r.tage.length, 1);
  assert.equal(r.tage[0].steps, 9843);
  assert.deepEqual(r.erkannt, ["step_count"]);
  assert.equal(r.ignoriert.length, 0);
});

test("die RICHTIGEN Metriken in Health-Auto-Export-Form werden verwertet", () => {
  // Genau die vier, die die /verbindungen-Anzeige zum Anhaken nennt —
  // Schlaf in der Objektform der App (asleep + sleepEnd, units "hr").
  const body = {
    data: {
      metrics: [
        metrik("sleep_analysis", "hr", [
          { date: "2026-08-28 07:12:33 +0200", asleep: 7.4, inBed: 8.1, sleepStart: "2026-08-27 22:58:00 +0200", sleepEnd: "2026-08-28 07:12:33 +0200" },
        ]),
        metrik("resting_heart_rate", "count/min", [{ date: "2026-08-28 00:00:00 +0200", qty: 47 }]),
        metrik("heart_rate_variability", "ms", [{ date: "2026-08-28 00:00:00 +0200", qty: 62 }]),
        metrik("weight_body_mass", "lb", [{ date: "2026-08-28 00:00:00 +0200", qty: 165.3 }]),
      ],
    },
  };
  const r = parseAppleHealthPayload(body);
  assert.equal(r.tage.length, 1);
  const t = r.tage[0];
  assert.equal(t.date, "2026-08-28", "Schlaf gehoert auf den Aufwach-Tag");
  assert.equal(t.sleepHours, 7.4, "asleep, nicht inBed — Bettzeit waere systematisch zu hoch");
  assert.ok(t.sleepEndAt instanceof Date, "ohne Nachtende faellt die Aufwach-Erkennung auf die Heuristik zurueck");
  assert.equal(t.restingHr, 47);
  assert.equal(t.hrv, 62);
  assert.equal(t.weightKg, 75, "165.3 lb sind 75 kg — sonst waere es die Pfund-Falle");
  assert.equal(r.ignoriert.length, 0);
  assert.equal(r.erkannt.length, 4);
});

test("Schlafphasen der Watch landen als Minuten unter den Garmin-Feldnamen", () => {
  // Apples "Kernschlaf" (core) ist der Leichtschlaf der anderen Anbieter —
  // lib/coach.ts rendert sleep_detail ueber renderSchlafDetail ohne
  // Apple-Sonderfall, deshalb MUESSEN die Feldnamen uebereinstimmen.
  const body = {
    data: {
      metrics: [
        metrik("sleep_analysis", "hr", [
          {
            date: "2026-08-28 07:12:33 +0200",
            asleep: 7.4,
            deep: 1.2,
            core: 4.5,
            rem: 1.7,
            awake: 0.3,
            sleepEnd: "2026-08-28 07:12:33 +0200",
          },
        ]),
      ],
    },
  };
  const r = parseAppleHealthPayload(body);
  assert.deepEqual(r.tage[0].sleepDetail, { tiefMin: 72, leichtMin: 270, remMin: 102, wachMin: 18 });
});

test("ohne Phasenfelder bleibt sleepDetail null statt eines leeren Objekts", () => {
  const body = {
    data: {
      metrics: [
        metrik("sleep_analysis", "hr", [{ date: "2026-08-28 06:55:00 +0200", asleep: 6.9, sleepEnd: "2026-08-28 06:55:00 +0200" }]),
      ],
    },
  };
  assert.equal(parseAppleHealthPayload(body).tage[0].sleepDetail, null);
});

test("VO2max (Cardio Fitness) wird als Schaetzung gemittelt, nicht summiert", () => {
  const body = {
    data: {
      metrics: [
        metrik("vo2_max", "mL/min·kg", [
          { date: "2026-08-28 08:00:00 +0200", qty: 44.1 },
          { date: "2026-08-28 18:00:00 +0200", qty: 44.5 },
        ]),
      ],
    },
  };
  const r = parseAppleHealthPayload(body);
  assert.equal(r.tage[0].vo2max, 44.3);
  assert.deepEqual(r.erkannt, ["vo2_max"]);
});

test("gemischter Push: ignorierte Metrik daneben verliert den Schlaf nicht", () => {
  // Ein Parser, der bei der ersten unbekannten Metrik aussteigt, wuerde hier
  // den Schlaf verlieren.
  const body = {
    data: {
      metrics: [
        metrik("active_energy", "kJ", [{ date: "2026-08-28 00:00:00 +0200", qty: 5400 }]),
        metrik("sleep_analysis", "hr", [{ date: "2026-08-28 06:55:00 +0200", asleep: 6.9, sleepEnd: "2026-08-28 06:55:00 +0200" }]),
      ],
    },
  };
  const r = parseAppleHealthPayload(body);
  assert.equal(r.tage.length, 1);
  assert.equal(r.tage[0].sleepHours, 6.9);
  assert.deepEqual(r.ignoriert, ["active_energy"]);
  assert.deepEqual(r.erkannt, ["sleep_analysis"]);
});
