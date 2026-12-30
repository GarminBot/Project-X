// Ein erfundener Laeufer fuer die Tests zu Zielleiter und Aussagen-Schutz: 24 lockere Laeufe, ein
// 20-Minuten-Test am 05.12., Ziel 10 km in 35:00 und ein Rennen ueber 7.5 km neun Tage nach dem
// Stichtag. Gerechnet wird mit den echten Funktionen, gesetzt sind nur seine Daten.
import { bereiteLaeufeVor, berechneEigenePrognose } from "../lib/eigenePrognose.ts";
import { shiftIsoDate } from "../lib/time.ts";
import { ziellageAus } from "../lib/ziellage.ts";

export const HEUTE = "2026-12-22";
/** 20 Minuten, 5 km: 4:00/km im Test, Schwelle nach der Umrechnung 4:12.6/km. */
export const LAUFTEST = { datum: "2026-12-05", label: "20-Minuten-Test", km: 5, sek: 1200, schwellePace: 4.21, gelaufen: true };
export const SCHWELLEN = { thresholdPaceMinPerKm: 4.21, testVerlauf: [{ datum: "2026-12-05", feld: "thresholdPaceMinPerKm", wert: 4.21, protokoll: "20min_lauf", faktor: 0.95 }] };

export const laeufe = (o = {}) =>
  Array.from({ length: o.anzahl ?? 24 }, (_, i) => {
    const km = i % 6 === 0 ? 15 : 8;
    return { id: `l${String(i).padStart(3, "0")}`, date: shiftIsoDate("2026-12-20", -3 * i), type: "running", title: "Lauf", source: "Garmin", distanceKm: km, durationMin: Math.round(km * 5.7), avgHr: 140, avgPaceMinPerKm: 5.7, maxHr: 155, hoehenmeter: 20, runden: null };
  });

export const prognose = (o = {}) => berechneEigenePrognose(bereiteLaeufeVor(o.laeufe ?? laeufe(), 2005, o.tests ?? [LAUFTEST]), o.heute ?? HEUTE);

export const DORFLAUF = { name: "Dorflauf Musterwil", date: "2026-12-31", priority: "A", sport: "laufsport", kind: "wettkampf", note: "7.5 km, Ziel 4:00/km (rund 30:00)" };

export const lage = (o = {}) =>
  ziellageAus({
    heute: HEUTE,
    goal: "10 km unter 35 Minuten",
    sport: "laufsport",
    races: [DORFLAUF],
    prognose: prognose(),
    schwellen: SCHWELLEN,
    trainingAgeYears: 3,
    wiedereinstieg: false,
    ...o,
  });
