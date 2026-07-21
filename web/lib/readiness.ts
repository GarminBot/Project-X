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
  // healthDays: neuester Tag zuerst, mind. genug Werte mit HRV für eine Baseline.
  const days = healthDays.filter((d) => d.hrv != null);
  if (days.length === 0) return EMPTY;

  const today = days[0];
  const hrvBaseline = days.reduce((s, d) => s + (d.hrv ?? 0), 0) / days.length;
  const rhrDays = days.filter((d) => d.restingHr != null);
  const rhrBaseline =
    rhrDays.length > 0 ? rhrDays.reduce((s, d) => s + (d.restingHr ?? 0), 0) / rhrDays.length : null;

  const hrvScore = clamp(100 + (((today.hrv ?? hrvBaseline) - hrvBaseline) / hrvBaseline) * 400);
  const sleepScore = today.sleepHours != null ? clamp((today.sleepHours / 8) * 100) : 70;
  const rhrScore =
    today.restingHr != null && rhrBaseline != null ? clamp(100 - (today.restingHr - rhrBaseline) * 10) : 70;
  const bodyBatteryScore = today.bodyBattery ?? 70;

  const yesterdayIso = shiftDate(today.date, -1);
  const minutesYesterday = activities
    .filter((a) => a.date === yesterdayIso)
    .reduce((s, a) => s + a.durationMin, 0);
  const loadPenalty = clamp(minutesYesterday / 6, 0, 15);

  const hrvTrendFalling = days.length >= 3 && days[0].hrv! < days[1].hrv! && days[1].hrv! < days[2].hrv!;
  const trendPenalty = hrvTrendFalling ? 15 : 0;

  const score = Math.round(
    clamp(0.35 * hrvScore + 0.25 * sleepScore + 0.15 * rhrScore + 0.25 * bodyBatteryScore - loadPenalty - trendPenalty),
  );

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

  return { score, status, label, note, hrvBaseline, hrvTrendFalling, hasData: true };
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
