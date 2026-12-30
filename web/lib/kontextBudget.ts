// Das Token-Budget je Aufruf-Art (R-137): die Zielgroesse der Eingabe, gemessen an api_usage.
//
// ZIELE, KEINE SPERREN. Wer darueber liegt, laeuft weiter; die Zahl steht auf /admin/technik, und
// ausserhalb der Produktion schreibt lib/llm/eingabeGrenze.ts eine Zeile. Die harte Grenze (kein
// Aufruf ueber `eingabeMax`) steht dort.
//
// Die Umplanung (30'000) ist der kleine Aufruf fuer EINE Woche (lib/umplanung.ts). Betrifft ein
// Ereignis mehr als eine Woche, plant der Neuaufbau, und der traegt das Etikett des Wochenplans.
//
// Rein: nur Startwerte.

import { STARTWERTE } from "./startwerte";

export type AufrufArt = keyof typeof STARTWERTE.kosten.budget;

export const AUFRUF_ARTEN: readonly { art: AufrufArt; name: string; etiketten: readonly string[] }[] = [
  { art: "chat", name: "Chat", etiketten: ["chat"] },
  { art: "wochenplan", name: "Wochenplan", etiketten: ["plan"] },
  { art: "umplanung", name: "Umplanung", etiketten: ["umplanung"] },
  { art: "morgen", name: "Morgenbericht", etiketten: ["briefing"] },
  { art: "nachTraining", name: "Nachricht nach dem Training", etiketten: ["post-workout"] },
  { art: "uhrSchritte", name: "Uhr-Schritte", etiketten: ["uhr-schritte"] },
];

export const artVon = (etikett: string) => AUFRUF_ARTEN.find((a) => a.etiketten.includes(etikett)) ?? null;

/** Das Ziel in Token, oder null: fuer diese Aufruf-Art ist keines festgelegt. */
export function tokenBudget(etikett: string): number | null {
  const a = artVon(etikett);
  return a ? STARTWERTE.kosten.budget[a.art] : null;
}
