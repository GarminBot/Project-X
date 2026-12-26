// «Ich reiche dir die Werte nach, sobald sie heute da sind» — und genau das passiert, einmal.
//
// R-143 (F-11): ging der Bericht ohne die Nacht raus und trifft sie spaeter ein, bekommt der
// Athlet die Werte nachgereicht. Ohne Modellaufruf, wie die Schlaf-Korrektur (lib/schlafKorrektur.ts):
// der Inhalt steht fest. Und ohne Urteil: der Tag ist geplant, und der Plan aendert sich daraus nicht.
//
// Rein: Datenbank und Versand liegen in lib/proactive.ts.

import type { WakeState } from "@/db/schema";
import { STARTWERTE } from "./startwerte";
import { gleicheRhrMethode } from "./restingHrMethod";
import { schlafScoreAus } from "./garminSleep";
import type { NachtStand } from "./nachtLage";

type Nachtwerte = {
  sleepHours?: number | null;
  sleepDetail?: unknown;
  restingHr?: number | null;
  restingHrMethod?: string | null;
  hrv?: number | null;
};

const zahl = (n: number, stellen: number) => n.toFixed(stellen).replace(/\.0$/, "");

/** Mittel der Vortage, ab fuenf Werten — dieselbe Schwelle wie im Bericht (rohwerteZeilen). */
function norm(werte: (number | null | undefined)[]): number | null {
  const v = werte.filter((x): x is number => x != null);
  return v.length >= 5 ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/**
 * Die Nachricht: die Werte der Nacht, je mit seinem Schnitt, sonst nichts. null = es gibt nichts zu nennen.
 * `noch` aus lib/tagesStand.ts nochTraining: ist das Training des Tages gemacht, steht nichts mehr dazu.
 */
export function nachreichText(heute: Nachtwerte, vortage: readonly Nachtwerte[], noch: boolean | null = null): string | null {
  if (heute.sleepHours == null) return null;
  const teile: string[] = [];
  const mit = (text: string, n: number | null, stellen: number) => teile.push(n == null ? text : `${text} (dein Schnitt ${zahl(n, stellen)})`);
  mit(`${zahl(heute.sleepHours, 1)} h Schlaf`, norm(vortage.map((t) => t.sleepHours)), 1);
  const score = schlafScoreAus(heute.sleepDetail ?? null);
  if (score) teile.push(`Schlafscore ${score.score}`);
  if (heute.restingHr != null) {
    const gleiche = vortage.filter((t) => gleicheRhrMethode(t.restingHrMethod, heute.restingHrMethod));
    mit(`Ruhepuls ${heute.restingHr}`, norm(gleiche.map((t) => t.restingHr)), 0);
  }
  if (heute.hrv != null) mit(`HRV ${zahl(heute.hrv, 0)} ms`, norm(vortage.map((t) => t.hrv)), 0);
  const liste = teile.length > 1 ? `${teile.slice(0, -1).join(", ")} und ${teile[teile.length - 1]}` : teile[0];
  return `Deine Nacht ist jetzt da: ${liste}.${noch === false ? "" : " Dein Training für heute bleibt, wie es ist."}`;
}

/**
 * Ist das Nachreichen faellig? Nur nach einem Bericht ohne Nacht, nur mit fertiger Nacht, einmal,
 * und nicht mehr am spaeten Abend.
 */
export function nachreichenFaellig(p: {
  /** Ging der heutige Bericht ohne die Nacht raus? */
  zustand: Pick<WakeState, "date" | "ohneNacht"> | null | undefined;
  heute: string;
  berichtHeuteGesendet: boolean;
  nacht: NachtStand;
  sleepHours: number | null;
  /** Die Dauer hat er selbst genannt: dann kennt er sie schon. */
  vonHand: boolean;
  /**
   * Bewegt sich der Wert nicht mehr? Nachgereicht wird nur einmal, also nie ein Zwischenstand:
   * das Geraet meldet die Nacht als fertig, oder der letzte Lauf sah denselben Wert.
   */
  ruhig: boolean;
  stunde: number;
}): boolean {
  return (
    p.berichtHeuteGesendet &&
    p.zustand?.date === p.heute &&
    p.zustand.ohneNacht === true &&
    p.nacht === "fertig" &&
    p.sleepHours != null &&
    !p.vonHand &&
    p.ruhig &&
    p.stunde < STARTWERTE.morgenbericht.nachreichenBisStunde
  );
}
