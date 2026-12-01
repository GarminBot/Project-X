// Tageswerte von Garmin tolerant lesen — rein, ohne Importe, damit ein Test
// sie pruefen kann (Chlauslauf-Audit, 01.12.2026).
//
// Gemessen in den Logs: rund 2'100 Fehlerzeilen in 7 Tagen bei 6 Konten, fast
// alle aus Tagen ohne Messung. Ein Tag ohne Messung ist kein Fehler; ins
// Fehlerprotokoll gehoert nur ein unbekanntes Format (dieselbe Regel wie bei
// der Body Battery, lib/garminBodyBattery.ts).

/**
 * Die Herzfrequenzwerte eines Tages aus /wellness-service/wellness/dailyHeartRate.
 * Garmin schickt fuer einen Tag ohne Messung `heartRateValues: null`; das
 * SDK-Schema kennt nur "fehlt" (optional), nicht null, und warf bei jedem Takt
 * einen Validierungsfehler. Hier heisst null, fehlt oder kaputt: keine Werte.
 */
export function herzfrequenzWerte(payload: unknown): number[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
  const reihe = (payload as { heartRateValues?: unknown }).heartRateValues;
  if (!Array.isArray(reihe)) return [];
  const werte: number[] = [];
  for (const punkt of reihe) {
    if (!Array.isArray(punkt)) continue;
    const v = punkt[1];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) werte.push(v);
  }
  return werte;
}

export type HrvLage = { art: "wert"; wert: number } | { art: "leer" } | { art: "unbekannt"; felder: string[] };

/**
 * Die HRV einer Nacht aus /hrv-service/hrv/<Tag>. Eine Uhr ohne HRV (oder eine
 * Nacht ohne Uhr) liefert keine Zusammenfassung: "leer", kein Fehler. Nur eine
 * Zusammenfassung OHNE bekanntes Feld ist ein unbekanntes Format.
 */
export function hrvAusAntwort(payload: unknown): HrvLage {
  const summary = payload && typeof payload === "object" ? (payload as { hrvSummary?: unknown }).hrvSummary : null;
  if (!summary || typeof summary !== "object" || Array.isArray(summary)) return { art: "leer" };
  const s = summary as Record<string, unknown>;
  const wert = s.lastNightAvg ?? s.weeklyAvg;
  if (typeof wert === "number") return { art: "wert", wert };
  // Beide Felder da, aber null: keine Messung in dieser Nacht, kein neues Format.
  if ("lastNightAvg" in s || "weeklyAvg" in s) return { art: "leer" };
  return { art: "unbekannt", felder: Object.keys(s) };
}

/** Hoechstens so viele Tage je Body-Battery-Abfrage — Garmin antwortet bei 60 Tagen mit 400. */
export const BODY_BATTERY_MAX_TAGE = 28;

/**
 * Den Zeitraum in Abschnitte von hoechstens `maxTage` Kalendertagen teilen
 * (beide Enden eingeschlossen, wie Garmins startDate/endDate). Belegt:
 * `startDate=2026-09-26&endDate=2026-11-25` ergab 400, und der Erst-Sync hatte
 * keine einzige Body Battery.
 */
export function bodyBatteryAbschnitte(start: Date, ende: Date, maxTage = BODY_BATTERY_MAX_TAGE): { start: Date; end: Date }[] {
  const TAG = 86_400_000;
  const abschnitte: { start: Date; end: Date }[] = [];
  let von = start.getTime();
  const bis = ende.getTime();
  if (!(von <= bis)) return [{ start, end: ende }];
  while (von <= bis) {
    const ende_ = Math.min(von + (maxTage - 1) * TAG, bis);
    abschnitte.push({ start: new Date(von), end: new Date(ende_) });
    von = ende_ + TAG;
  }
  return abschnitte;
}
