// Plausibilitaetsgrenzen fuer Gesundheitswerte — an EINER Stelle, weil sie
// bisher nur an einer von sechs galten.
//
// ── WARUM DAS EIN EIGENES MODUL IST ────────────────────────────────────────
//
// Die Grenzen lebten in lib/healthLogTool.ts, also ausgerechnet auf dem Weg
// mit der geringsten Fehlerquote: wenn der Athlet dem Coach einen Wert nennt,
// liest ein Mensch mit. Ungeprueft blieben die Wege, auf denen niemand
// hinschaut — der Apple-Health-Ingest (zwei Pfade: Kurzbefehl mit
// Query-Parametern und App-Payload) und jeder Geraete-Sync.
//
// Das ist nicht theoretisch. lib/appleHealthPayload.ts gibt bei fehlender
// Einheit den ROHWERT zurueck, weil die Metrik-Bezeichner der Export-Apps
// nicht verbindlich dokumentiert sind und zwischen Versionen wechseln. Eine
// Schlafdauer, die als 444 statt 7.4 ankommt, war damit ein gueltiger
// Datensatz — und Schlaf speist die Aufwach-Erkennung, die Baseline der
// Trainingsbereitschaft und die Ueberlastungs-Signale.
//
// ── WARUM FELDWEISE STATT DATENSATZ VERWERFEN ──────────────────────────────
//
// Ein Payload traegt mehrere Messwerte. Faellt die Schlafdauer durch, sind
// Ruhepuls und HRV desselben Tages deswegen nicht falsch. Den ganzen
// Datensatz zu verwerfen wuerde aus einem Einheitenfehler einen Datenverlust
// machen.

export const HEALTH_LIMITS = {
  sleepHours: { min: 0, max: 24, unit: "Stunden" },
  restingHr: { min: 25, max: 120, unit: "bpm" },
  hrv: { min: 5, max: 250, unit: "ms" },
  weightKg: { min: 25, max: 300, unit: "kg" },
  // 5.2: "Subjektiver Stress-Score (1-10, analog Session-RPE)". Die Grenze ist
  // hier nicht Plausibilitaet, sondern Skalentreue: eine 40 waere Garmins
  // 0-100-Wert, und der ist eine andere Groesse (siehe db/schema.ts).
  stressScore: { min: 1, max: 10, unit: "Punkte" },
  // Garmins Body Battery und WHOOPs Recovery-Score teilen sich diese Spalte,
  // beide 0-100 (siehe lib/whoop.ts).
  bodyBattery: { min: 0, max: 100, unit: "Punkte" },
  // Obergrenze grosszuegig: 100k Schritte ist ein Ultramarsch, alles darueber
  // ein Einheiten- oder Doppelzaehlfehler (iPhone+Watch summiert).
  steps: { min: 0, max: 100000, unit: "Schritte" },
  // Apple "Cardio Fitness" bzw. Geraeteschaetzung in ml/kg/min. Unter 15 ist
  // klinisch, ueber 95 uebermenschlich — beides waere ein anderes Feld.
  vo2max: { min: 15, max: 95, unit: "ml/kg/min" },
  // Aktive Kalorien: 15'000 ist ein Ultra-Tag; darueber hat jemand Gesamt-
  // statt Aktivenergie geliefert oder kJ als kcal.
  activeKcal: { min: 0, max: 15000, unit: "kcal" },
  exerciseMin: { min: 0, max: 1440, unit: "Minuten" },
  // Unter 2 % ist nicht lebensfaehig, ueber 70 % kein Messwert einer Waage.
  bodyFatPct: { min: 2, max: 70, unit: "%" },
} as const;

export type HealthLimitFeld = keyof typeof HEALTH_LIMITS;

const FELDER = Object.keys(HEALTH_LIMITS) as HealthLimitFeld[];

export type VerworfenerWert = { feld: HealthLimitFeld; wert: number; grenze: string };

/** Text fuer eine Fehlermeldung an den Athleten. */
export function grenzeText(feld: HealthLimitFeld): string {
  const { min, max, unit } = HEALTH_LIMITS[feld];
  return `${min}–${max} ${unit}`;
}

export function istPlausibel(feld: HealthLimitFeld, wert: number): boolean {
  const { min, max } = HEALTH_LIMITS[feld];
  return Number.isFinite(wert) && wert >= min && wert <= max;
}

/**
 * Entfernt unplausible Felder aus einem Messwert-Datensatz und meldet, welche.
 *
 * Der Datensatz wird nur kopiert, wenn tatsaechlich etwas wegfaellt — der
 * Normalfall (alles plausibel) reicht das Original unveraendert weiter.
 */
export function filtereUnplausible<T extends Partial<Record<HealthLimitFeld, number | null | undefined>>>(
  item: T,
): { item: T; verworfen: VerworfenerWert[] } {
  const verworfen: VerworfenerWert[] = [];
  for (const feld of FELDER) {
    const wert = item[feld];
    if (wert == null) continue;
    if (typeof wert !== "number" || !istPlausibel(feld, wert)) {
      verworfen.push({ feld, wert: Number(wert), grenze: grenzeText(feld) });
    }
  }
  if (verworfen.length === 0) return { item, verworfen };

  const kopie = { ...item } as T & { restingHrMethod?: string | null };
  for (const v of verworfen) (kopie as Record<string, unknown>)[v.feld] = null;
  // Eine Methode ohne Wert waere eine Aussage ueber nichts — und
  // upsertHealthMetrics entscheidet anhand der Methode, ob ein gespeicherter
  // Geraetewert ueberschrieben werden darf.
  if (verworfen.some((v) => v.feld === "restingHr")) kopie.restingHrMethod = null;
  return { item: kopie, verworfen };
}
