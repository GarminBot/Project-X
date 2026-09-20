/**
 * Das Jahresfenster zeigt Monate statt Wochen.
 *
 * Der Anlass (gemeldet am 20.09.2026): "ich sehe auf den ersten blick kein
 * grosser unterschied". Ein Deckel bei 26 Wochen machte "1 Jahr" und
 * "6 Monate" zu derselben Ansicht — der Schalter tat dort nichts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMonthlyVolume, computeWeeklyVolume } from "../lib/analyticsShaping.ts";

const lauf = (date, min, km) => ({ date, type: "Laufen", durationMin: min, distanceKm: km });
const rad = (date, min, km) => ({ date, type: "Radfahren", durationMin: min, distanceKm: km });

test("zwoelf Monate, aelteste zuerst, der letzte ist der laufende", () => {
  const m = computeMonthlyVolume([], "2026-09-20", 12);
  assert.equal(m.length, 12);
  assert.equal(m[0].weekStart, "2025-10-01");
  assert.equal(m[11].weekStart, "2026-09-01");
  assert.ok(m[0].weekStart < m[11].weekStart, "chronologisch");
});

test("eine Einheit landet in ihrem Monat, nicht im Nachbarmonat", () => {
  // Der 31.08. ist der letzte Tag des Monats — die Grenze muss ihn noch
  // fassen, sonst faellt jeder Monatsletzte heraus.
  const m = computeMonthlyVolume([lauf("2026-08-31", 60, 12), lauf("2026-09-01", 30, 5)], "2026-09-20", 12);
  const august = m.find((x) => x.weekStart === "2026-08-01");
  const september = m.find((x) => x.weekStart === "2026-09-01");
  assert.equal(august.runHours, 1);
  assert.equal(august.runKm, 12);
  assert.equal(september.runHours, 0.5);
  assert.equal(september.runSessions, 1);
});

test("der Februar stimmt auch im Schaltjahr", () => {
  // Tag 0 des Folgemonats statt einer gerechneten Monatslaenge: 2024 hatte
  // einen 29. Februar, und der gehoert in den Februar.
  const m = computeMonthlyVolume([lauf("2024-02-29", 45, 9)], "2024-03-15", 3);
  const feb = m.find((x) => x.weekStart === "2024-02-01");
  assert.equal(feb.runSessions, 1, "der 29. Februar faellt nicht durch");
  assert.equal(feb.runKm, 9);
});

test("Sportarten werden getrennt, Schwimmen zaehlt zu Anderes", () => {
  const m = computeMonthlyVolume(
    [rad("2026-09-05", 120, 60), lauf("2026-09-06", 60, 11), { date: "2026-09-07", type: "Schwimmen", durationMin: 40, distanceKm: 1.5 }],
    "2026-09-20",
    1,
  );
  assert.equal(m[0].rideHours, 2);
  assert.equal(m[0].runHours, 1);
  assert.ok(m[0].otherHours > 0, "Schwimmen faellt nicht heraus");
});

test("das Label nennt den Monat, nicht eine Woche", () => {
  const m = computeMonthlyVolume([], "2026-09-20", 2);
  assert.match(m[1].label, /September/);
  assert.doesNotMatch(m[1].label, /Wk|Woche/);
});

test("ein Jahr in Monaten zeigt mehr als ein halbes Jahr in Wochen — und beide sind lesbar", () => {
  // Der eigentliche Befund: vorher waren 6 Monate und 1 Jahr beide 26 Balken.
  const halbjahr = computeWeeklyVolume([], "2026-09-20", 26);
  const jahr = computeMonthlyVolume([], "2026-09-20", 12);
  assert.equal(halbjahr.length, 26);
  assert.equal(jahr.length, 12);
  const spanne = (Date.parse("2026-09-20") - Date.parse(jahr[0].weekStart)) / 86_400_000;
  assert.ok(spanne > 330, `das Jahresfenster deckt wirklich ein Jahr ab (${Math.round(spanne)} Tage)`);
});
