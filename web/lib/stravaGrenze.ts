// Die Grenze um Strava (Entscheid Fynn, 23.12.2026: «wir machen es genau so»,
// nach dem Vorbild von athletedata).
//
// Sniixx braucht Strava-Daten fuer genau zwei Dinge:
//   1. Der Athlet sieht seine eigenen Strava-Einheiten der letzten Tage, nur er
//      (getStravaEinheitenFuerAnzeige, components/StravaEinheiten.tsx).
//   2. Eine Zeile in der Beschreibung einer neuen Aktivitaet, abschaltbar auf
//      /verbindungen (lib/stravaBeschreibungAblauf.ts).
//
// Sonst nichts: kein Coach, kein Plan, keine Auswertung, keine Bilder und
// Karten, keine KI-Apps — auch nichts Abgeleitetes. Stravas API-Policy
// (Fassung 01.06.2026) verlangt genau das: 5.3 und 5.10 (keine KI, auch nicht
// im Kontextfenster), 5.4 (nicht mit anderen Daten zusammenfuehren), 6.2
// (hoechstens sieben Tage speichern).
//
// Gehalten wird die Grenze in lib/repo.ts (OHNE_STRAVA in jeder lesenden
// Abfrage) und geprueft in tests/stravaGrenze.test.mjs. Rein und importfrei,
// damit auch Client-Code die Konstanten nehmen kann.

/** Unter diesem Namen stehen Zeilen aus der Strava-API in activities.source. */
export const STRAVA_QUELLE = "Strava";

/** So viele Kalendertage bleiben Strava-Einheiten bei uns, heute mitgezaehlt (Policy 6.2). */
export const STRAVA_TAGE = 7;

/** Der aelteste Tag, dessen Strava-Einheiten bei uns liegen duerfen. */
export function stravaAb(heuteIso: string): string {
  const d = new Date(`${heuteIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (STRAVA_TAGE - 1));
  return d.toISOString().slice(0, 10);
}
