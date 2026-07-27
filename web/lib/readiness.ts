// Readiness = wie bereit der Athlet heute für Belastung ist. Berechnet aus
// echten Gesundheits- und Trainingsdaten (Garmin-Anbindung oder manuell) —
// reine Funktion, damit sie unabhängig von der Datenquelle testbar bleibt.

export type HealthDay = { date: string; sleepHours: number | null; restingHr: number | null; hrv: number | null; bodyBattery: number | null };
export type ActivitySummary = { date: string; durationMin: number };

export type Readiness = {
  score: number; // 0–100
  status: "bereit" | "moderat" | "erholung";
  label: string;
  note: string;
  hrvBaseline: number;
  hrvTrendFalling: boolean;
  hasData: boolean;
};

const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));

const EMPTY: Readiness = {
  score: 0,
  status: "moderat",
  label: "Keine Daten",
  note: "Verbinde Garmin (oder ein anderes Gerät) mit Gesundheitsdaten, um deinen Readiness-Score zu sehen.",
  hrvBaseline: 0,
  hrvTrendFalling: false,
  hasData: false,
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

  const hrvDays = days.filter((d) => d.hrv != null);
  const hrvBaseline = hrvDays.length > 0 ? hrvDays.reduce((s, d) => s + (d.hrv ?? 0), 0) / hrvDays.length : 0;
  const rhrDays = days.filter((d) => d.restingHr != null);
  const rhrBaseline =
    rhrDays.length > 0 ? rhrDays.reduce((s, d) => s + (d.restingHr ?? 0), 0) / rhrDays.length : null;

  // [Gewicht, Wert] — nur Signale, die es heute wirklich gibt.
  const parts: [number, number][] = [];
  const missing: string[] = [];

  if (today.hrv != null && hrvBaseline > 0) {
    parts.push([0.35, clamp(100 + ((today.hrv - hrvBaseline) / hrvBaseline) * 400)]);
  } else {
    missing.push("HRV");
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

  const hrvTrendFalling =
    hrvDays.length >= 3 && hrvDays[0].hrv! < hrvDays[1].hrv! && hrvDays[1].hrv! < hrvDays[2].hrv!;
  const trendPenalty = hrvTrendFalling ? 15 : 0;

  const weightSum = parts.reduce((s, [w]) => s + w, 0);
  const weighted = parts.reduce((s, [w, v]) => s + w * v, 0) / weightSum;
  const score = Math.round(clamp(weighted - loadPenalty - trendPenalty));

  const status: Readiness["status"] = score >= 80 ? "bereit" : score >= 60 ? "moderat" : "erholung";
  const label = status === "bereit" ? "Bereit" : status === "moderat" ? "Moderat" : "Erholung nötig";

  let note: string;
  if (hrvTrendFalling) {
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
  if (missing.length > 0) {
    const liste =
      missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} und ${missing[missing.length - 1]}`;
    note += ` (Berechnet ohne ${liste} — dein Gerät liefert das nicht.)`;
  }

  return { score, status, label, note, hrvBaseline, hrvTrendFalling, hasData: true };
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
