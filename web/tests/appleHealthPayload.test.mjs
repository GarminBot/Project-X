// Der Apple-Health-Parser gegen die ERSTMALS BELEGTEN echten Kennungen.
//
// Am 27.08.2026, 22:07 kam in Produktion der erste automatische Push von
// Health Auto Export an (connections.meta.letzterEingang) — mit zehn
// Metrik-Namen, die bis dahin nirgends verbindlich dokumentiert waren.
// Ergebnis war korrekt "ohne werte": lauter Schritt-/Geh-Metriken, keine
// davon fuer uns. Diese Datei haelt beide Haelften fest: die zehn belegten
// Namen bleiben ignoriert (wer die Praefix-Liste "aufraeumt" und z.B.
// "walking_running_distance" faelschlich als Distanz uebernimmt, faellt
// hier auf), und die RICHTIGEN Metriken in Health-Auto-Export-Form werden
// verwertet — der naechste Stolperstein nach der Metrik-Auswahl waere ein
// Parser, der die Form nicht liest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAppleHealthPayload, istAppleHealthPayload } from "../lib/appleHealthPayload.ts";

// Die zehn Namen WOERTLICH aus der Produktions-Spur vom 27.08.2026.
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
  "step_count",
];

const metrik = (name, units, data) => ({ name, units, data });

test("der echte Produktions-Push (10 Schritt-/Geh-Metriken) bleibt vollstaendig ignoriert", () => {
  const body = {
    data: {
      metrics: PRODUKTION_IGNORIERT.map((name) =>
        metrik(name, "count", [{ date: "2026-08-27 00:00:00 +0200", qty: 1234 }]),
      ),
    },
  };
  assert.ok(istAppleHealthPayload(body));
  const r = parseAppleHealthPayload(body);
  assert.equal(r.tage.length, 0, "eine Schritt-Metrik wurde faelschlich als Gesundheitswert uebernommen");
  assert.equal(r.erkannt.length, 0);
  assert.deepEqual([...r.ignoriert].sort(), [...PRODUKTION_IGNORIERT].sort());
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

test("gemischter Push: Schritt-Metriken ignoriert, Schlaf daneben trotzdem verwertet", () => {
  // Der realistische naechste Zustand: der Athlet hakt Sleep Analysis AN,
  // laesst die Schritt-Metriken aber angehakt. Ein Parser, der bei der
  // ersten unbekannten Metrik aussteigt, wuerde hier den Schlaf verlieren.
  const body = {
    data: {
      metrics: [
        metrik("step_count", "count", [{ date: "2026-08-28 00:00:00 +0200", qty: 9843 }]),
        metrik("sleep_analysis", "hr", [{ date: "2026-08-28 06:55:00 +0200", asleep: 6.9, sleepEnd: "2026-08-28 06:55:00 +0200" }]),
      ],
    },
  };
  const r = parseAppleHealthPayload(body);
  assert.equal(r.tage.length, 1);
  assert.equal(r.tage[0].sleepHours, 6.9);
  assert.deepEqual(r.ignoriert, ["step_count"]);
  assert.deepEqual(r.erkannt, ["sleep_analysis"]);
});
