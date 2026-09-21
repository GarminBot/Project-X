/**
 * Der Eigen-Check (AUFTRAG-TRAININGSPARTNER.md, E5 Fall B): der Termin steht,
 * die Lage aendert sich — passt die Verabredung noch zu MEINEM Plan und
 * meinem Zustand?
 *
 * REIN, und bewusst nur das eigene Konto: "meine Verabredung gegen meinen
 * Plan". Nur Fall A (absehbar, vor dem Anlegen) braucht den Partner-Vergleich
 * (lib/partnerMatch.ts). Hier verlaesst keine Gesundheitsinformation das
 * Konto — der Athlet entscheidet, die App schickt von sich aus nichts.
 *
 * Drei Wege, immer dieselben: halten / halten, aber kleiner / absagen.
 * Option 2 ist trainingswissenschaftlich der beste Ausgang und sozial auch:
 * der Termin haelt, die Belastung stimmt.
 */

import type { GemeinsamTyp } from "./partnerTermine";
import type { Kategorie } from "./partnerMatch";

export type Empfehlung = "halten" | "kleiner" | "absagen";

export const EMPFEHLUNG_LABEL: Record<Empfehlung, string> = {
  halten: "Termin halten wie geplant",
  kleiner: "Termin halten, aber kleiner",
  absagen: "absagen",
};

export type EigenCheck = {
  /** true = der Athlet sollte gefragt werden, nicht stillschweigend weiter. */
  konflikt: boolean;
  /** Warum — oder ein Hinweis ohne Konflikt. null = nichts zu sagen. */
  grund: string | null;
  empfehlung: Empfehlung;
};

/**
 * Die Gate-Wirkung des Tages, soweit sie fuer den Check zaehlt.
 * "unveraendert" | "volumen" | "eine-stufe-runter" | "zwei-stufen-runter" |
 * "ruhetag-anbieten" | "praevention-erhoehen" (lib/gating.ts GateWirkung.art);
 * dazu "reduzieren" als Ueberlastungslage (lib/overload.ts), wenn kein
 * Tages-Gate vorliegt.
 */
export type GateLage = { art: string; grund?: string | null } | null;

export function pruefeVerabredung(
  termin: { typ: GemeinsamTyp; dauerMin: number | null; art: "partner" | "runclub" },
  eigen: { kategorie: Kategorie; dauerMin: number | null } | null,
  gate: GateLage,
): EigenCheck {
  // 1. Der Zustand — Gate oder Ueberlastung. Ruhetag-Angebot: absagen; jede
  //    Reduktion: halten, aber kleiner (die gemeinsame Einheit wird leichter).
  if (gate && gate.art === "ruhetag-anbieten") {
    return {
      konflikt: true,
      grund: `Dein Gate schlägt für diesen Tag einen Ruhetag vor${gate.grund ? ` (${gate.grund})` : ""}.`,
      empfehlung: termin.typ === "locker" ? "kleiner" : "absagen",
    };
  }
  if (gate && gate.art !== "unveraendert" && gate.art !== "praevention-erhoehen") {
    return {
      konflikt: true,
      grund: `Dein Zustand spricht für weniger an diesem Tag${gate.grund ? ` (${gate.grund})` : ""}.`,
      empfehlung: "kleiner",
    };
  }

  // 2. Der eigene Plan.
  if (!eigen || eigen.kategorie === "kein-plan") return { konflikt: false, grund: null, empfehlung: "halten" };

  if (eigen.kategorie === "wettkampf") {
    return { konflikt: true, grund: "An diesem Tag hast du einen Wettkampf.", empfehlung: "absagen" };
  }
  if (eigen.kategorie === "fix" && termin.art === "partner") {
    return { konflikt: true, grund: "An diesem Tag hast du einen festen Termin.", empfehlung: "absagen" };
  }
  if (eigen.kategorie === "ruhe") {
    return {
      konflikt: true,
      grund: "Dein Plan sieht an diesem Tag einen Ruhetag vor.",
      empfehlung: termin.typ === "locker" ? "kleiner" : "absagen",
    };
  }

  // 3. Struktur passt nicht ganz — kein Konflikt, aber ein Hinweis.
  if (termin.typ === "hart" && (eigen.kategorie === "locker" || eigen.kategorie === "lang")) {
    return {
      konflikt: false,
      grund: "Dein Plan sieht locker vor — mach die gemeinsame Einheit in deiner Intensität, nicht in seiner.",
      empfehlung: "halten",
    };
  }
  if (termin.typ === "lang" && eigen.dauerMin != null && termin.dauerMin != null && eigen.dauerMin + 30 < termin.dauerMin) {
    return {
      konflikt: false,
      grund: `Dein Plan sieht ${eigen.dauerMin} Min vor, die Verabredung ${termin.dauerMin} — steig früher aus, statt anzuhängen.`,
      empfehlung: "halten",
    };
  }
  if (termin.typ === "kraft" && eigen.kategorie !== "kraft") {
    return {
      konflikt: false,
      grund: "Dein Plan sieht keine Krafteinheit vor — Kraft zu zweit funktioniert nur, wenn beide Kraft machen.",
      empfehlung: "halten",
    };
  }
  return { konflikt: false, grund: null, empfehlung: "halten" };
}

/** Ein Satz fuer den Coach-Kontext, wenn der Check etwas zu sagen hat. */
export function eigenCheckText(check: EigenCheck): string | null {
  if (!check.grund) return null;
  if (!check.konflikt) return `Hinweis: ${check.grund}`;
  return `KONFLIKT: ${check.grund} Frag den Athleten: ${EMPFEHLUNG_LABEL.halten} / ${EMPFEHLUNG_LABEL.kleiner} / ${EMPFEHLUNG_LABEL.absagen} — empfohlen: ${EMPFEHLUNG_LABEL[check.empfehlung]}. Er entscheidet auf /freunde; du schickst nichts an den Partner.`;
}
