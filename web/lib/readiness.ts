// Readiness = wie bereit der Athlet heute für Belastung ist. Berechnet aus den
// Mock-Gesundheitsdaten (HRV vs. 7-Tage-Baseline, Schlaf, Ruhepuls, Body Battery)
// plus gestriger Trainingsbelastung. In Phase 1 kommen die Werte aus echten
// Garmin-/Oura-Daten; die Formel bleibt bewusst einfach und erklärbar.

import { activities, healthDays } from "./mockdata";

export type Readiness = {
  score: number; // 0–100
  status: "bereit" | "moderat" | "erholung";
  label: string;
  note: string; // proaktive Coach-Einordnung — erscheint im Dashboard und im Athletenkontext
  hrvBaseline: number;
  hrvTrendFalling: boolean; // HRV an 3 aufeinanderfolgenden Tagen gesunken
};

const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));

export function computeReadiness(): Readiness {
  const days = healthDays; // neuester Tag zuerst
  const today = days[0];
  const hrvBaseline = days.reduce((s, d) => s + d.hrv, 0) / days.length;
  const rhrBaseline = days.reduce((s, d) => s + d.restingHr, 0) / days.length;

  // Teilwerte je 0–100: HRV relativ zur eigenen Baseline (−10 % ≈ 60 Punkte),
  // Schlaf relativ zu 8 h, Ruhepuls relativ zur Baseline (+2 bpm ≈ 80 Punkte).
  const hrvScore = clamp(100 + ((today.hrv - hrvBaseline) / hrvBaseline) * 400);
  const sleepScore = clamp((today.sleepHours / 8) * 100);
  const rhrScore = clamp(100 - (today.restingHr - rhrBaseline) * 10);

  // Gestrige Belastung dämpft die Readiness — ein Longrun steckt noch in den Beinen.
  const yesterdayIso = shiftDate(today.date, -1);
  const minutesYesterday = activities
    .filter((a) => a.date === yesterdayIso)
    .reduce((s, a) => s + a.durationMin, 0);
  const loadPenalty = clamp(minutesYesterday / 6, 0, 15);

  const hrvTrendFalling = days[0].hrv < days[1].hrv && days[1].hrv < days[2].hrv;
  const trendPenalty = hrvTrendFalling ? 15 : 0;

  const score = Math.round(
    clamp(
      0.35 * hrvScore +
        0.25 * sleepScore +
        0.15 * rhrScore +
        0.25 * today.bodyBattery -
        loadPenalty -
        trendPenalty,
    ),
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
    note =
      "Gut erholt — aber der lange Lauf von gestern steckt noch in den Beinen. Der lockere Regenerationslauf heute ist genau richtig.";
  } else if (status === "bereit") {
    note = "Voll erholt — heute darfst du Gas geben, wenn der Plan es hergibt.";
  } else {
    note = "Okay, aber nicht top — heute lieber locker bleiben und auf den Körper hören.";
  }

  return { score, status, label, note, hrvBaseline, hrvTrendFalling };
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
