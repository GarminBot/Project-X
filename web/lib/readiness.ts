// Readiness = wie bereit der Athlet heute für Belastung ist. Berechnet aus
// echten Gesundheits- und Trainingsdaten (Garmin-Anbindung oder manuell) —
// reine Funktion, damit sie unabhängig von der Datenquelle testbar bleibt.
//
// ─────────────────────────────────────────────────────────────────────────
// ABGRENZUNG ZU computeTrainingReadiness (lib/analyticsReadiness.ts)
//
// Beide heissen "Readiness", beide gehen 0-100, und an echten Daten lagen
// sie 60 Punkte auseinander (Dashboard 68 "Moderat", /analytics 8 "REST").
// Das war zum groessten Teil ein DATENFEHLER (siehe
// health_metrics.resting_hr_method) und nicht die Abgrenzung — aber die
// Abgrenzung gehoert trotzdem festgehalten, weil beide Zahlen auch nach der
// Heilung nicht identisch sein werden und das kein Mangel ist:
//
//   HIER (Dashboard, "Tagesform"): das ABSOLUTE Erholungsniveau von HEUTE.
//   Schlaf gegen 8 Stunden, Body Battery als Rohwert, gestrige Belastung als
//   Abzug. Blickt 7 Tage zurueck. Antwortet auf: "Wie erholt bin ich?"
//
//   DORT (/analytics, "Trend"): die ABWEICHUNG VON DER EIGENEN NORM ueber
//   60 Tage (Z-Werte). Wer dauerhaft 6.5 Stunden schlaeft, bekommt dort
//   einen guten Wert, solange er seiner Norm entspricht — hier nicht.
//   Antwortet auf: "Weiche ich gerade von mir selbst ab?"
//
// Deshalb bewusst NICHT angeglichen. Was angeglichen wurde, sind die beiden
// Fehler, die beide Formeln gleichermassen betrafen: eine Baseline, die den
// heutigen Tag selbst enthaelt, und eine Baseline aus gemischten
// Ruhepuls-Methoden.
// ─────────────────────────────────────────────────────────────────────────

import { gleicheRhrMethode } from "./restingHrMethod";

export type HealthDay = {
  date: string;
  sleepHours: number | null;
  restingHr: number | null;
  /** Siehe lib/restingHrMethod.ts — entscheidet, welche Tage vergleichbar sind. */
  restingHrMethod?: string | null;
  hrv: number | null;
  bodyBattery: number | null;
};

/**
 * Wie viele VERGLEICHBARE Vortage es mindestens braucht, bevor "gegenueber
 * deiner Norm" ueberhaupt eine Aussage ist.
 *
 * Bewusst niedriger als die 7 auf /analytics: dort wird eine Streuung
 * geschaetzt (die aus wenigen Werten zusammenbricht), hier nur ein
 * Mittelwert als Bezugspunkt, und die Beitraege sind ohnehin auf 0-100
 * begrenzt. Unter drei Tagen ist der "eigene Normwert" aber auch hier
 * eine einzelne Messung mit einem anderen Etikett.
 */
const MIN_BASELINE_DAYS = 3;
export type ActivitySummary = { date: string; durationMin: number };

export type Readiness = {
  score: number; // 0–100
  status: "bereit" | "moderat" | "erholung";
  label: string;
  note: string;
  hrvBaseline: number;
  hrvTrendFalling: boolean;
  hasData: boolean;
  /**
   * Wie viele der vier Signale (HRV, Schlaf, Ruhepuls, Body Battery) heute
   * tatsaechlich in den Score eingegangen sind. Unter drei ist die Zahl eine
   * Tendenz, keine Messung — die Oberflaeche sollte das sagen duerfen.
   */
  signale: number;
};

function aufzaehlung(werte: string[]): string {
  return werte.length === 1 ? werte[0] : `${werte.slice(0, -1).join(", ")} und ${werte[werte.length - 1]}`;
}

const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));

const EMPTY: Readiness = {
  score: 0,
  status: "moderat",
  label: "Keine Daten",
  note: "Verbinde Garmin (oder ein anderes Gerät) mit Gesundheitsdaten, um deinen Readiness-Score zu sehen.",
  hrvBaseline: 0,
  hrvTrendFalling: false,
  hasData: false,
  signale: 0,
};

export function computeReadiness(healthDays: HealthDay[], activities: ActivitySummary[]): Readiness {
  // healthDays: neuester Tag zuerst.
  //
  // WAS SICH GEÄNDERT HAT: Die Berechnung setzte HRV zwingend voraus — ohne
  // einen einzigen HRV-Wert kam "Keine Daten", auch wenn Schlaf, Ruhepuls und
  // Body Battery vollständig vorlagen. In der Produktions-Datenbank trifft
  // genau das eines von zwei echten Konten: Schlaf 9.4 h und Ruhepuls 42 sind
  // da, HRV liefert das Gerät nie. Auf dem Dashboard stand deshalb dauerhaft
  // "Keine Daten" bei bester Datenlage. Viele Uhren melden keinen
  // HRV-Status, und über den Apple-Health-Kurzbefehl ist das Feld optional.
  //
  // Jetzt zählt jedes VORHANDENE Signal, die Gewichte werden auf das
  // Vorhandene normiert. Nur wenn gar nichts da ist, gibt es keinen Score.
  const days = healthDays;
  const today = days[0];
  if (!today) return EMPTY;

  // Die Baseline ist "die eigene Norm der VORTAGE" — der heutige Tag gehoert
  // nicht hinein. Vorher lief sie ueber `days` inklusive heute und dämpfte
  // damit genau das Signal, das sie messen sollte: ein hoher Ruhepuls hob
  // seinen eigenen Vergleichswert mit an.
  const vortage = days.slice(1);

  const hrvDays = vortage.filter((d) => d.hrv != null && (d.hrv ?? 0) > 0);
  const hrvBaseline =
    hrvDays.length >= MIN_BASELINE_DAYS ? hrvDays.reduce((s, d) => s + (d.hrv ?? 0), 0) / hrvDays.length : 0;

  // NUR Vortage mit DERSELBEN Ruhepuls-Methode. Ein Tagesminimum der
  // Herzfrequenzkurve und ein vom Geraet gerechneter Ruhepuls unterscheiden
  // sich an echten Daten um 4-6 bpm — bei einem Gewicht von 10 Punkten je
  // bpm haette allein dieser Definitionsunterschied 40-60 Punkte bewegt.
  const rhrDays = vortage.filter(
    (d) => d.restingHr != null && gleicheRhrMethode(d.restingHrMethod, today.restingHrMethod),
  );
  const rhrBaseline =
    rhrDays.length >= MIN_BASELINE_DAYS
      ? rhrDays.reduce((s, d) => s + (d.restingHr ?? 0), 0) / rhrDays.length
      : null;

  // [Gewicht, Wert] — nur Signale, die es heute wirklich gibt.
  const parts: [number, number][] = [];
  const missing: string[] = [];
  // Fehlt ein Signal, weil das Geraet es nicht liefert, oder weil es (noch)
  // keine vergleichbaren Vortage gibt? Der Unterschied gehoert in den Text:
  // "dein Geraet liefert das nicht" ist eine Aussage ueber die Hardware und
  // ist schlicht falsch, wenn der Wert von heute vorliegt.
  const fehltWegenVergleich: string[] = [];

  if (today.hrv != null && hrvBaseline > 0) {
    parts.push([0.35, clamp(100 + ((today.hrv - hrvBaseline) / hrvBaseline) * 400)]);
  } else {
    missing.push("HRV");
    if (today.hrv != null) fehltWegenVergleich.push("HRV");
  }
  if (today.sleepHours != null) {
    parts.push([0.25, clamp((today.sleepHours / 8) * 100)]);
  } else {
    missing.push("Schlaf");
  }
  if (today.restingHr != null && rhrBaseline != null) {
    parts.push([0.15, clamp(100 - (today.restingHr - rhrBaseline) * 10)]);
  } else {
    missing.push("Ruhepuls");
    if (today.restingHr != null) fehltWegenVergleich.push("Ruhepuls");
  }
  if (today.bodyBattery != null) {
    parts.push([0.25, today.bodyBattery]);
  } else {
    missing.push("Body Battery");
  }

  if (parts.length === 0) return EMPTY;

  const yesterdayIso = shiftDate(today.date, -1);
  const minutesYesterday = activities
    .filter((a) => a.date === yesterdayIso)
    .reduce((s, a) => s + a.durationMin, 0);
  const loadPenalty = clamp(minutesYesterday / 6, 0, 15);

  // Der Trend braucht HEUTE — anders als die Baseline, die ihn ausschliesst.
  // Ohne diese eigene Liste haette die Umstellung auf `vortage` oben den
  // Trend still um einen Tag verschoben.
  const hrvVerlauf = days.filter((d) => d.hrv != null && (d.hrv ?? 0) > 0);
  const hrvTrendFalling =
    hrvVerlauf.length >= 3 && hrvVerlauf[0].hrv! < hrvVerlauf[1].hrv! && hrvVerlauf[1].hrv! < hrvVerlauf[2].hrv!;
  const trendPenalty = hrvTrendFalling ? 15 : 0;

  const weightSum = parts.reduce((s, [w]) => s + w, 0);
  const weighted = parts.reduce((s, [w, v]) => s + w * v, 0) / weightSum;

  // WENIGER SIGNALE = NAEHER AN NEUTRAL.
  //
  // Belegt noetig: bleibt vom Ruhepuls-Kanal nur der Schlaf uebrig (das
  // Geraet des Athleten liefert weder HRV noch Body Battery, und die
  // Ruhepuls-Baseline faellt aus, solange zwei Messmethoden nebeneinander
  // liegen), dann ist `weighted` schlicht clamp(Schlaf/8*100) — bei 10.3 h
  // also 100. Auf dem Dashboard stand dann "Bereit 100/100", gestuetzt auf
  // ein einziges Signal. Das ist schlechter als der gemeldete Fehler
  // ("Readiness 7"): eine sichtbar falsche Zahl fuehrt zu einer Rueckfrage,
  // eine unsichtbar falsche nicht.
  //
  // Die Normierung auf das Vorhandene bleibt richtig — sie darf nur nicht
  // so tun, als waere die Aussage gleich sicher. Deshalb wird der Ausschlag
  // um den neutralen Punkt mit dem Anteil der vorhandenen Gewichte
  // skaliert: alle vier Signale (Summe 1.0) rechnen unveraendert, ein
  // einzelnes Signal kann den Score nur noch ein Viertel so weit von der
  // Mitte wegziehen. Zusaetzliche Wirkung: "Bereit" (ab 80) ist mit einem
  // einzigen Signal nicht mehr erreichbar, ohne dass dafuer eine eigene
  // Sonderregel noetig waere.
  const NEUTRAL = 65;
  const gedaempft = NEUTRAL + (weighted - NEUTRAL) * Math.min(1, weightSum);
  const score = Math.round(clamp(gedaempft - loadPenalty - trendPenalty));

  const status: Readiness["status"] = score >= 80 ? "bereit" : score >= 60 ? "moderat" : "erholung";
  const label = status === "bereit" ? "Bereit" : status === "moderat" ? "Moderat" : "Erholung nötig";

  let note: string;
  if (parts.length <= 1) {
    // Mit einem einzigen Signal ist "Dein Koerper braucht heute Pause" oder
    // "Voll erholt" eine Behauptung, die die Datenlage nicht traegt. Der
    // Score steht trotzdem da (gedaempft, siehe oben) — der Text sagt nur
    // nicht mehr, als er weiss.
    note = "Zu wenig Messwerte für eine belastbare Einschätzung — die Zahl bleibt deshalb nahe der Mitte.";
  } else if (hrvTrendFalling) {
    note =
      "Deine HRV sinkt den dritten Tag in Folge — ich nehme die Intensität raus, bis sich der Trend dreht. Das ist oft das erste Signal, bevor du etwas merkst.";
  } else if (status === "erholung") {
    note = "Dein Körper braucht heute Pause — besser Ruhetag oder ganz lockeres Traben.";
  } else if (loadPenalty >= 8) {
    note = "Gut erholt — aber die letzte Belastung steckt noch in den Beinen. Heute lieber locker bleiben.";
  } else if (status === "bereit") {
    note = "Voll erholt — heute darfst du Gas geben, wenn der Plan es hergibt.";
  } else {
    note = "Okay, aber nicht top — heute lieber locker bleiben und auf den Körper hören.";
  }

  // Ehrlich dazusagen, worauf der Wert NICHT beruht — sonst wirkt ein Score
  // aus zwei Signalen so sicher wie einer aus vier.
  //
  // Und ehrlich WARUM: seit die Baseline nur noch vergleichbare Vortage
  // nimmt, kann ein Signal auch dann fehlen, wenn das Geraet es sehr wohl
  // liefert — es gibt nur (noch) zu wenige Tage zum Vergleichen. "Dein
  // Geraet liefert das nicht" waere dann schlicht falsch.
  if (missing.length > 0) {
    // Pro Signal getrennt, statt einer pauschalen Begruendung fuer alle:
    // vorher stand bei einem Athleten, dessen Uhr sehr wohl einen Ruhepuls
    // liefert, "dein Geraet liefert das nicht" — obwohl in Wahrheit nur die
    // Vergleichstage fehlten.
    const ohneGeraet = missing.filter((m) => !fehltWegenVergleich.includes(m));
    const teile: string[] = [];
    if (ohneGeraet.length > 0) teile.push(`${aufzaehlung(ohneGeraet)} (liefert dein Gerät nicht)`);
    if (fehltWegenVergleich.length > 0)
      teile.push(`${aufzaehlung(fehltWegenVergleich)} (Wert da, aber noch keine vergleichbaren Vortage)`);
    note += ` (Berechnet ohne ${teile.join(" und ohne ")}.)`;
  }

  return { score, status, label, note, hrvBaseline, hrvTrendFalling, hasData: true, signale: parts.length };
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
