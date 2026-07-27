// Leistungsschwellen (LTHR, Schwellenpace, FTP) automatisch bestimmen.
//
// WARUM: Auf /analytics standen fünf leere Eingabefelder, die der Athlet von
// Hand füllen sollte. Die wenigsten kennen ihre LTHR auswendig, und ohne diese
// Werte rechnet die halbe App mit Ersatzannahmen: die Trainingslast fällt auf
// einen pauschalen Intensitätsfaktor zurück (lib/trainingLoad.ts), die
// Zonen-Anzeige zeigt %-Bereiche ohne Bezug, und Uhr-Workouts bekommen keine
// Pulsziele. Vom Nutzer so gefordert: die Werte sollen von der verbundenen App
// kommen, der Athlet soll sie nur noch ANPASSEN können — und es soll immer
// etwas drinstehen.
//
// Zwei Quellen, in dieser Reihenfolge:
//  1. Garmin selbst (`/userprofile-service/userprofile/user-settings`). Das ist
//     die Wahrheit — dort steht, was der Athlet auf der Uhr eingestellt hat.
//     Der Pfad ist NICHT vom SDK abgedeckt und deshalb tolerant behandelt:
//     schlägt er fehl oder liefert unerwartete Felder, gilt einfach Quelle 2.
//  2. Schätzung aus den eigenen Aktivitäten. Kein Ratespiel, sondern die
//     üblichen Feld-Näherungen (siehe Kommentare an den Funktionen).
//
// Alles, was von hier kommt, ist als Schätzung gekennzeichnet und wird NIE
// über einen Wert geschrieben, den der Athlet selbst gesetzt hat.

import type { PerformanceSettings } from "@/db/schema";
import { classifySport } from "./trainingLoad";

export type ThresholdSource = "garmin" | "geschaetzt";

export type ThresholdEstimate = {
  lthrRun?: number;
  lthrRide?: number;
  thresholdPaceMinPerKm?: number;
  ftpWatts?: number;
  source: ThresholdSource;
  // Kurze, ehrliche Herleitung für die Anzeige unter dem Formular.
  begruendung: string[];
};

type ActivityForEstimate = {
  date: string;
  type: string;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
};

// Einheiten unter dieser Dauer taugen nicht als Schwellen-Indiz: ein
// 8-Minuten-Einlaufen mit hohem Puls sagt nichts über die Dauerleistung.
const MIN_MINUTES = 20;

/**
 * LTHR aus dem höchsten Ø-Puls einer längeren Einheit.
 *
 * Feld-Näherung: Der Ø-Puls einer harten Einheit von mindestens 20 Minuten
 * liegt nahe an der Schwelle. Weil ein Ø über die ganze Einheit auch lockere
 * Abschnitte enthält, wird der Bestwert leicht nach oben korrigiert (Faktor
 * 1.02) — konservativ, damit die Zonen eher zu tief als zu hoch liegen.
 * Deutlich besser als der pauschale Ersatzfaktor, den es sonst gibt.
 */
function schaetzeLthr(activities: ActivityForEstimate[], bucket: "run" | "ride"): number | undefined {
  const kandidaten = activities
    .filter((a) => classifySport(a.type) === bucket && a.durationMin >= MIN_MINUTES && a.avgHr != null)
    .map((a) => a.avgHr as number);
  if (kandidaten.length < 3) return undefined; // zu dünn für eine Aussage
  const best = Math.max(...kandidaten);
  return Math.round(best * 1.02);
}

/**
 * Schwellenpace aus der schnellsten längeren Einheit.
 *
 * Die schnellste Ø-Pace über mindestens 20 Minuten entspricht in der Praxis
 * grob einem Tempolauf. Da ein reiner Bestwert auch ein Wettkampf sein kann,
 * wird um 3 % nach unten korrigiert (langsamer), damit daraus abgeleitete
 * Zielvorgaben nicht zu scharf werden.
 */
function schaetzeSchwellenpace(activities: ActivityForEstimate[]): number | undefined {
  const kandidaten = activities
    .filter(
      (a) =>
        classifySport(a.type) === "run" &&
        a.durationMin >= MIN_MINUTES &&
        a.avgPaceMinPerKm != null &&
        a.avgPaceMinPerKm > 2 &&
        a.avgPaceMinPerKm < 12,
    )
    .map((a) => a.avgPaceMinPerKm as number);
  if (kandidaten.length < 3) return undefined;
  const schnellste = Math.min(...kandidaten);
  return Math.round(schnellste * 1.03 * 100) / 100;
}

/** Nur die Felder, die Garmin selbst sicher liefert — alles andere bleibt leer. */
function ausGarminUserSettings(payload: Record<string, unknown> | null): Partial<ThresholdEstimate> | null {
  if (!payload) return null;
  const daten = (payload.userData ?? payload) as Record<string, unknown>;
  const zahl = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

  const lthr = zahl(daten.lactateThresholdHeartRate);
  // Garmin liefert die Schwellengeschwindigkeit in m/s; min/km = 1000 / (v * 60).
  const speed = zahl(daten.lactateThresholdSpeed);
  const ftp = zahl(daten.ftpAutoDetected) ?? zahl(daten.functionalThresholdPower);

  if (lthr === undefined && speed === undefined && ftp === undefined) return null;
  return {
    lthrRun: lthr,
    thresholdPaceMinPerKm: speed ? Math.round((1000 / (speed * 60)) * 100) / 100 : undefined,
    ftpWatts: ftp ? Math.round(ftp) : undefined,
  };
}

/**
 * Bestimmt Schwellenwerte — erst bei Garmin fragen, sonst aus den eigenen
 * Trainings schätzen. `holeGarmin` wird injiziert, damit diese Datei testbar
 * bleibt und keine Garmin-Abhängigkeit mitschleppt.
 */
export async function bestimmeSchwellen(
  activities: ActivityForEstimate[],
  holeGarmin?: () => Promise<Record<string, unknown> | null>,
): Promise<ThresholdEstimate | null> {
  if (holeGarmin) {
    try {
      const ausGarmin = ausGarminUserSettings(await holeGarmin());
      if (ausGarmin) {
        const begruendung: string[] = [];
        if (ausGarmin.lthrRun) begruendung.push(`Schwellenpuls ${ausGarmin.lthrRun} bpm — direkt aus deinem Garmin-Profil.`);
        if (ausGarmin.thresholdPaceMinPerKm) begruendung.push(`Schwellenpace aus deinem Garmin-Profil.`);
        if (ausGarmin.ftpWatts) begruendung.push(`FTP ${ausGarmin.ftpWatts} W — aus deinem Garmin-Profil.`);
        return { ...ausGarmin, source: "garmin", begruendung };
      }
    } catch {
      // Der Pfad ist nicht Teil des SDK und darf jederzeit wegfallen — dann
      // gilt einfach die Schätzung unten.
    }
  }

  const lthrRun = schaetzeLthr(activities, "run");
  const lthrRide = schaetzeLthr(activities, "ride");
  const pace = schaetzeSchwellenpace(activities);
  if (lthrRun === undefined && lthrRide === undefined && pace === undefined) return null;

  const begruendung: string[] = [];
  if (lthrRun) begruendung.push(`Schwellenpuls Laufen ~${lthrRun} bpm, geschätzt aus deiner härtesten längeren Laufeinheit.`);
  if (lthrRide) begruendung.push(`Schwellenpuls Rad ~${lthrRide} bpm, geschätzt aus deiner härtesten längeren Ausfahrt.`);
  if (pace) begruendung.push(`Schwellenpace ~${pace} min/km, geschätzt aus deiner schnellsten Einheit ab 20 Minuten.`);
  begruendung.push("Schätzwerte aus deinen eigenen Trainings — überschreib sie, sobald du echte Testwerte hast.");
  return { lthrRun, lthrRide, thresholdPaceMinPerKm: pace, source: "geschaetzt", begruendung };
}

/**
 * Füllt NUR Lücken. Ein Wert, den der Athlet selbst eingetragen hat, wird nie
 * überschrieben — die Schätzung ist ein Startpunkt, keine Bevormundung.
 */
export function ergaenzeSchwellen(
  vorhanden: PerformanceSettings | null,
  schaetzung: ThresholdEstimate | null,
): { settings: PerformanceSettings; veraendert: boolean } {
  const settings: PerformanceSettings = { ...(vorhanden ?? {}) };
  if (!schaetzung) return { settings, veraendert: false };

  let veraendert = false;
  const setze = <K extends keyof PerformanceSettings>(key: K, wert: PerformanceSettings[K] | undefined) => {
    if (wert === undefined) return;
    if (settings[key] != null) return;
    settings[key] = wert;
    veraendert = true;
  };
  setze("lthrRun", schaetzung.lthrRun);
  setze("lthrRide", schaetzung.lthrRide);
  setze("thresholdPaceMinPerKm", schaetzung.thresholdPaceMinPerKm);
  setze("ftpWatts", schaetzung.ftpWatts);
  return { settings, veraendert };
}
