// Trainingslast-Engine für /analytics: CTL/ATL/TSB (Banister-Impuls-
// Antwort-Modell, wie bei TrainingPeaks/intervals.icu), ACWR (Acute:Chronic
// Workload Ratio, gängige Verletzungsrisiko-Kennzahl) und eine daraus
// abgeleitete Injury-Risk-Komposition. Reine Funktionen, unabhängig von der
// Datenquelle testbar (wie lib/readiness.ts).
//
// WICHTIG: keine unserer Quellen (Garmin, Strava) liefert aktuell Leistungs-
// daten (Watt) — die Tageslast wird deshalb per Herzfrequenz geschätzt
// ("hrTSS", Standardformel: Stunden × (ØPuls/Schwellenpuls)² × 100). Ohne
// Ø-Puls UND ohne gesetzten Schwellenpuls greift ein grober Pauschalwert
// (siehe FALLBACK_INTENSITY unten) — klar schlechter als eine echte Messung,
// aber besser als 0. Ein "Power Profile" bleibt deshalb bewusst ein
// Leerzustand, bis Leistungsdaten erfasst werden (kein Datenpfad dafür).

import type { PerformanceSettings } from "@/db/schema";

export type LoadActivity = {
  date: string;
  type: string;
  durationMin: number;
  avgHr: number | null;
  // Optional, damit alle bestehenden Aufrufer unveraendert weiterlaufen.
  rpe?: number | null;
};

export type SportBucket = "ride" | "run" | "swim" | "other";

// Aktivitätstypen kommen aus verschiedenen Quellen und Sprachen: Strava
// liefert sie auf Deutsch ("Lauf", "Radfahrt"), Garmin auf Englisch
// ("running", "cycling"), manuell erfasste in den Worten des Athleten
// ("Fussballmatch", "Krafttraining"). Vorher wurden nur englische Begriffe
// erkannt — bei einem Athleten mit deutscher Strava-Oberfläche landete
// deshalb JEDE Einheit in "other" und rechnete mit dem pauschalen
// Ersatzfaktor statt mit seinem echten Schwellenpuls.
//
// SCHWIMMEN ist neu und war die groesste Luecke: Garmin liefert
// "lap_swimming"/"open_water_swimming", Strava "Schwimmen"/"Swim". Bisher
// landete das in "other" — und damit wurde ein Schwimm-Tempo als Lauf-Pace
// in min/km dargestellt, obwohl es niemand anders liest als in min/100m.
const RIDE_WORDS = ["bik", "cycl", "ride", "rad", "velo", "mtb", "mountain", "spinning", "handcycl"];
const RUN_WORDS = ["run", "lauf", "jog", "trail"];
const SWIM_WORDS = ["swim", "schwimm", "pool", "open_water"];

export function classifySport(type: string): SportBucket {
  const t = type.toLowerCase();
  // Schwimmen ZUERST: "open_water_swimming" enthaelt kein Rad-/Lauf-Wort,
  // aber die Reihenfolge macht die Absicht sichtbar und schuetzt vor
  // kuenftigen Ergaenzungen, die sich ueberschneiden koennten.
  if (SWIM_WORDS.some((w) => t.includes(w))) return "swim";
  if (RIDE_WORDS.some((w) => t.includes(w))) return "ride";
  if (RUN_WORDS.some((w) => t.includes(w))) return "run";
  return "other";
}

// Ohne echte Intensitätsangabe (kein Ø-Puls oder kein gesetzter
// Schwellenpuls): Annahme "lockeres Grundlagentempo", IF ≈ 0.7.
const FALLBACK_INTENSITY_FACTOR = 0.7;

function lthrFor(sport: SportBucket, settings: PerformanceSettings | null | undefined): number | undefined {
  if (!settings) return undefined;
  if (sport === "ride") return settings.lthrRide;
  // "other" (Fussball, Hyrox, Ski, Kraft …) nutzt den Lauf-Schwellenpuls als
  // beste verfügbare Näherung: er ist deutlich näher an der Wahrheit als der
  // pauschale Ersatzfaktor, sobald überhaupt ein Ø-Puls vorliegt. Der Athlet
  // kann pro Sportart eigene Zonen auf /analytics hinterlegen.
  return settings.lthrRun ?? settings.lthrRide;
}

// Subjektive Belastung als Ersatz, wenn kein Puls vorliegt (Abschnitt 5.3:
// Session-RPE-Load = RPE x Dauer, die einzige validierte Metrik ohne
// Wearable). Ohne diesen Weg zählte ein Fussballmatch oder eine Kraftsession
// ohne Uhr immer mit demselben pauschalen Faktor, egal wie hart sie war.
// Umrechnung: RPE 7 entspricht etwa dem Schwellentempo (IF 1.0) — dieselbe
// Ankerung, die auch in gängigen Trainingslast-Modellen verwendet wird.
function intensityFromRpe(rpe: number): number {
  return Math.max(0.4, Math.min(1.15, rpe / 7));
}

export function activityLoad(activity: LoadActivity, settings: PerformanceSettings | null | undefined): number {
  const hours = activity.durationMin / 60;
  const sport = classifySport(activity.type);
  const lthr = lthrFor(sport, settings);
  if (activity.avgHr && lthr) {
    const intensity = activity.avgHr / lthr;
    return hours * intensity * intensity * 100;
  }
  if (activity.rpe != null) {
    const intensity = intensityFromRpe(activity.rpe);
    return hours * intensity * intensity * 100;
  }
  return hours * FALLBACK_INTENSITY_FACTOR * FALLBACK_INTENSITY_FACTOR * 100;
}

export type DayLoad = { date: string; load: number; ctl: number; atl: number; tsb: number };

// EWMA-Zeitkonstanten wie bei TrainingPeaks: 42 Tage für CTL ("Fitness"),
// 7 Tage für ATL ("Fatigue"). TSB ("Form") = CTL - ATL desselben Tages
// (bewusst nicht um einen Tag versetzt, um die Umsetzung einfach zu halten).
const CTL_DAYS = 42;
const ATL_DAYS = 7;

// dailyLoadByDate: Summe der Tageslast pro Datum (mehrere Aktivitäten am
// selben Tag bereits aufsummiert). historyDays bestimmt, wie weit VOR dem
// ersten Ausgabetag schon "eingeschwungen" wird (Kaltstart-Bias: CTL/ATL
// starten bei 0, brauchen ein paar Wochen Vorlauf, um aussagekräftig zu
// werden — analog zum Verhalten bei jedem neuen Trainingspeaks-Konto).
export function computeLoadSeries(
  dailyLoadByDate: Map<string, number>,
  startIso: string,
  endIso: string,
  warmupDays = 56,
): DayLoad[] {
  const start = new Date(startIso + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - warmupDays);
  const end = new Date(endIso + "T00:00:00Z");

  let ctl = 0;
  let atl = 0;
  const series: DayLoad[] = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const load = dailyLoadByDate.get(iso) ?? 0;
    ctl = ctl + (load - ctl) / CTL_DAYS;
    atl = atl + (load - atl) / ATL_DAYS;
    series.push({ date: iso, load, ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10, tsb: Math.round((ctl - atl) * 10) / 10 });
  }
  return series.filter((d) => d.date >= startIso);
}

// ACWR: klassisches "gekoppeltes" Verhältnis akute (7 Tage) zu chronische
// (28-Tage-Durchschnitt pro Woche) Belastung. 0.8–1.3 gilt gemeinhin als
// "sicherer" Bereich (z.B. Gabbett 2016) — ausserhalb steigt das
// Verletzungsrisiko-Modell unten.
export function computeAcwr(dailyLoadByDate: Map<string, number>, todayIso: string): number {
  const today = new Date(todayIso + "T00:00:00Z");
  let acute = 0;
  let chronic = 0;
  for (let i = 0; i < 28; i++) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const load = dailyLoadByDate.get(d.toISOString().slice(0, 10)) ?? 0;
    chronic += load;
    if (i < 7) acute += load;
  }
  const chronicWeekly = chronic / 4;
  if (chronicWeekly <= 0) return acute > 0 ? 2 : 0;
  return Math.round((acute / chronicWeekly) * 100) / 100;
}

// CTL-Zuwachs der letzten 7 Tage, als "Punkte pro Woche" — Trainingspeaks'
// Faustregel: > 5-7 CTL-Punkte/Woche gilt als aggressiv (Übertrainings-
// risiko), > 8-10 als sehr riskant.
export function computeRampRate(series: DayLoad[]): number {
  if (series.length < 8) return 0;
  const today = series[series.length - 1];
  const weekAgo = series[series.length - 8];
  return Math.round((today.ctl - weekAgo.ctl) * 10) / 10;
}

export type InjuryRisk = { score: number; label: string; drivers: { name: string; severity: number }[] };

// Eigene, transparent dokumentierte Komposition (keine klinisch validierte
// Formel — wie computeReadiness in lib/readiness.ts ein nachvollziehbarer,
// aber selbst gewählter Trainer-Heuristik-Score, kein medizinisches Urteil).
export function computeInjuryRisk(acwr: number, rampRate: number): InjuryRisk {
  // ACWR-Risiko: 0 innerhalb 0.8–1.3, steigt in beide Richtungen ausserhalb.
  let acwrRisk = 0;
  if (acwr > 1.3) acwrRisk = clamp((acwr - 1.3) * 150, 0, 100);
  else if (acwr < 0.8) acwrRisk = clamp((0.8 - acwr) * 80, 0, 100);

  // Ramp-Rate-Risiko: 0 bis 6 Pkt/Woche, steigt danach.
  const rampRisk = clamp((rampRate - 6) * 15, 0, 100);

  const score = Math.round(clamp(0.6 * acwrRisk + 0.4 * rampRisk, 0, 100));
  const label = score >= 70 ? "Hoch" : score >= 35 ? "Moderat" : "Niedrig";

  const drivers = [
    { name: `Acwr ${acwr > 1.3 ? "Very High" : acwr < 0.8 ? "Very Low" : "Normal"}`, severity: acwrRisk },
    { name: rampRate > 6 ? "Ramp Rate High" : "Ramp Rate Normal", severity: rampRisk },
  ]
    .filter((d) => d.severity > 5)
    .sort((a, b) => b.severity - a.severity);

  return { score, label, drivers };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
