// Das kleine Intervall-Profil rechts in der Tageskarte auf /plan (23.11.2026,
// Fynn mit einem Screenshot von RestorTrain: Einlaufen, Bloecke, Pausen und
// Auslaufen als Balken, so breit, wie sie dauern, so hoch, wie sie hart sind).
//
// Die Abschnitte kommen aus der gespeicherten Uhr-Struktur (watchPlan): das ist
// dieselbe Schrittfolge, die auf die Uhr geht, und dieselbe, die der Aufbau in
// der aufgeklappten Karte zeigt (lib/uhr/aufbau.ts). Gibt es noch keine
// Struktur, zeigt die Karte einen einzelnen Balken in der Farbe der Haerte
// (`profilOhneStruktur`) — ohne einen Aufbau zu erfinden, den niemand geplant hat.
//
// Wie hart ein Intervall-Schritt ist, sagt der Typ der Einheit, nicht sein
// Zielwert: die Schwellen des Athleten kennt die Ansicht nicht, und ein
// Zielband ohne Schwelle einzuordnen hiesse raten. In einer lockeren Einheit
// ist ein Intervall-Schritt Grundlage, in einer Schwelleneinheit Schwelle, in
// Intervallen und im Wettkampf hart. Einlaufen, Pausen und Auslaufen sind leicht.
//
// Kraft, Yoga, Pilates und HIIT bekommen kein Profil: dort sind die Schritte
// Uebungen, keine Belastungsstufen.
//
// Ohne Imports ausser Typen: rein, ohne Datenbank testbar (tests/intensitaetsProfil.test.mjs).

import type { WatchPlan, WatchSingleStep, WatchStep } from "@/db/schema";

export type ProfilStufe = "leicht" | "grundlage" | "schwelle" | "hart";

export type ProfilAbschnitt = {
  /** Anteil an der ganzen Einheit, 0 bis 1. */
  anteil: number;
  stufe: ProfilStufe;
};

/** Sportarten mit Uebungen statt Belastungsstufen — kein Profil. */
const OHNE_PROFIL = new Set(["strength", "hiit", "yoga", "pilates", "cardio", "other"]);

/** Minuten je Kilometer, um einen Schritt nach Strecke in eine Dauer zu wandeln — nur fuer die Breite. */
const MIN_JE_KM: Record<string, number> = { running: 5.5, walking: 11, hiking: 13, cycling: 2.2, swimming: 20, rowing: 4.5, elliptical: 6 };

/** Die Stufe eines Intervall-Schritts nach dem Typ der Einheit. */
function stufeDesTyps(sessionTyp: string | null | undefined): ProfilStufe {
  if (sessionTyp === "hit" || sessionTyp === "wettkampf") return "hart";
  if (sessionTyp === "schwelle") return "schwelle";
  return "grundlage";
}

function minutenDes(s: WatchSingleStep, planSport: string): number {
  // Endet auf Tastendruck: was daneben steht, ist nur ein Ersatzmass.
  if (s.offen) return 0;
  if (typeof s.durationMinutes === "number" && s.durationMinutes > 0) return s.durationMinutes;
  if (typeof s.distanceMeters === "number" && s.distanceMeters > 0) return (s.distanceMeters / 1000) * (MIN_JE_KM[s.sport ?? planSport] ?? 6);
  return 0;
}

function stufeDes(s: WatchSingleStep, sessionTyp: string | null | undefined): ProfilStufe {
  return s.stepType === "interval" ? stufeDesTyps(sessionTyp) : "leicht";
}

/**
 * Das Profil aus der Uhr-Struktur, oder null, wenn es keine gibt oder die
 * Einheit keine Belastungsstufen hat (Kraft & Co.). Nebeneinanderliegende
 * Schritte derselben Stufe werden ein Abschnitt; ganz schmale (unter 1 %)
 * fallen weg, sie waeren nicht zu sehen.
 *
 * Am Renntag stehen in den Schritten das Einlaufen und hoechstens ein offener
 * Schritt fuer das Rennen (lib/renntag.ts). Das Rennen ist dann der Rest von
 * `dauerMin`: die Karte zeigt den Tag, nicht nur das, was auf der Uhr ist.
 */
export function intensitaetsProfil(plan: WatchPlan | null | undefined, sessionTyp: string | null | undefined, dauerMin?: number | null): ProfilAbschnitt[] | null {
  if (!plan || !Array.isArray(plan.steps) || plan.steps.length === 0) return null;
  if (OHNE_PROFIL.has(plan.sport)) return null;
  if (sessionTyp === "kraft" || sessionTyp === "ruhe") return null;
  const roh: { min: number; stufe: ProfilStufe }[] = [];
  const dazu = (min: number, stufe: ProfilStufe) => {
    if (!(min > 0)) return;
    const letzter = roh[roh.length - 1];
    if (letzter && letzter.stufe === stufe) letzter.min += min;
    else roh.push({ min, stufe });
  };
  for (const step of plan.steps as WatchStep[]) {
    if (step.kind === "repeat") {
      const n = Math.max(1, Math.min(60, Math.round(step.iterations ?? 1)));
      for (let i = 0; i < n; i++) for (const k of step.steps ?? []) if (k) dazu(minutenDes(k, plan.sport), stufeDes(k, sessionTyp));
    } else if (step) {
      dazu(minutenDes(step, plan.sport), stufeDes(step, sessionTyp));
    }
  }
  if (plan.renntag) dazu((dauerMin ?? 0) - roh.reduce((a, r) => a + r.min, 0), "hart");
  const summe = roh.reduce((a, r) => a + r.min, 0);
  if (summe <= 0) return null;
  const abschnitte = roh.map((r) => ({ anteil: r.min / summe, stufe: r.stufe })).filter((a) => a.anteil >= 0.01);
  return abschnitte.length > 0 ? abschnitte : null;
}

/**
 * Ohne Uhr-Struktur: ein einzelner Balken in der Stufe des Typs. Kein Profil
 * fuer Kraft, Ruhetag, festen Termin und eine Einheit ohne Dauer — dort sagt
 * ein Balken nichts.
 */
export function profilOhneStruktur(sessionTyp: string | null | undefined, dauerMin: number | null | undefined): ProfilAbschnitt[] | null {
  if (!dauerMin || dauerMin <= 0) return null;
  if (sessionTyp == null || sessionTyp === "kraft" || sessionTyp === "ruhe" || sessionTyp === "fix") return null;
  return [{ anteil: 1, stufe: stufeDesTyps(sessionTyp) }];
}
