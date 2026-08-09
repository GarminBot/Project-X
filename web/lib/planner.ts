// Generiert einen 7-Tage-Trainingsplan aus dem Trainings-Wissenschafts-Framework
// (lib/framework.ts) — löst die frühere Fynn-spezifische Mock-Plan-Liste ab.
// Bewusst nicht persistiert: wird bei jedem Aufruf frisch aus Sport/Level/
// Mesozyklus-Woche berechnet, damit eine Sport-/Level-Änderung sofort den
// richtigen Plan zeigt statt einen veralteten DB-Eintrag.

import { getCocktail, hasStrengthSlot, mesocyclePhase, type Level, type MesocycleWeek, type Sport } from "./framework";
import type { SessionTyp } from "./gating";

// Watch-Felder nur gesetzt, wenn der Tag aus einer individuellen, vom Coach
// erstellten Zeile stammt (siehe lib/plan.ts getActivePlan) — der generierte
// Standardplan hat keine DB-Zeile und kann daher nie auf die Uhr gepusht
// werden.
export type WatchDayStatus = "none" | "pending_approval" | "pushed" | "push_failed";

export type PlanDay = {
  date: string; // ISO
  day: string; // Mo, Di, ...
  title: string;
  detail: string;
  status: "heute" | "geplant";
  id?: string;
  watchEligible?: boolean;
  watchStatus?: WatchDayStatus;
  watchPushError?: string | null;
  /** Session-Typ nach 16.1 — steuert, wie stark diese Einheit gegatet wird. */
  sessionTyp?: SessionTyp;
};

const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

export function generateWeekPlan(sport: Sport, level: Level, week: MesocycleWeek, startIso?: string): PlanDay[] {
  const cocktail = getCocktail(sport, level);
  const strength = hasStrengthSlot(sport);
  const isBlockWeek = level !== "einsteiger" && week === 1;

  // Wochenmuster: 0 = heute, ... 6 = in 6 Tagen.
  // "H" = HIT/Schwelle (cocktail.hit), "L" = LIT (cocktail.lit), "K" = Kraft, "R" = Ruhetag.
  let pattern: ("H" | "L" | "K" | "R")[];
  if (level === "einsteiger") {
    // Kein Block-Zyklus (Framework §1) — konstante, lineare Struktur.
    pattern = ["L", "R", "H", "R", "L", "R", "L"];
  } else if (isBlockWeek) {
    pattern = ["H", strength ? "K" : "R", "H", strength ? "K" : "R", "H", "L", "R"];
  } else {
    // LIT-Woche mit genau 1 HIT-/Schwelleneinheit (Framework §1).
    pattern = ["L", strength ? "K" : "R", "H", strength ? "K" : "R", "L", "L", "R"];
  }

  const start = startIso ? new Date(startIso + "T12:00:00") : new Date();
  start.setHours(12, 0, 0, 0);

  return pattern.map((kind, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const date = d.toISOString().slice(0, 10);
    const day = WEEKDAYS[d.getDay()];

    let title: string;
    let detail: string;
    // Der Fallback-Planer kennt den Typ seines eigenen Musters exakt — hier
    // muss nichts aus dem Titel geraten werden (16.1).
    let sessionTyp: SessionTyp;
    switch (kind) {
      case "H":
        title = isBlockWeek ? "HIT-Einheit (Blockwoche)" : "Schwelleneinheit";
        detail = cocktail.hit;
        sessionTyp = isBlockWeek ? "hit" : "schwelle";
        break;
      case "L":
        title = "Lockere Einheit (LIT)";
        detail = cocktail.lit;
        sessionTyp = "z1z2";
        break;
      case "K":
        title = "Krafttraining";
        sessionTyp = "kraft";
        detail =
          level === "einsteiger"
            ? "Eigengewicht/GPP, Bewegungsqualität vor Last"
            : "Maximalkraft, 3–6 Wdh., Grundübungen (Kniebeuge, Kreuzheben, Ausfallschritt, Rumpf)";
        break;
      default:
        title = "Ruhetag";
        detail = "";
        sessionTyp = "ruhe";
    }

    return { date, day, title, detail, sessionTyp, status: i === 0 ? "heute" : "geplant" };
  });
}

export function currentPhaseLabel(week: MesocycleWeek, level: Level) {
  return mesocyclePhase(week, level);
}
