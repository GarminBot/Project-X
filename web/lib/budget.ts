// Budget-Guard pro Athlet: stufenweise Drosselung statt harter Abschaltung.
//
// WARUM STUFENWEISE: eine binaere Grenze ("Budget weg, kein Coach mehr") ist
// fuer den Athleten die schlechteste Variante — er merkt es genau dann, wenn
// er etwas braucht. Die Stufen unten degradieren zuerst das, was er am
// wenigsten spuert (kuerzere Antworten), dann das Teure (Sonnet, Plaene), und
// erst ganz am Ende die Verfuegbarkeit.
//
// WICHTIG — was NICHT gedrosselt wird: gesundheitsrelevante proaktive
// Nachrichten. Ein Athlet, dessen Budget aufgebraucht ist, soll trotzdem
// erfahren, wenn seine Werte auf Ueberlastung deuten. Das ist eine bewusste
// Ausnahme und steht in `istGeschuetzt`.

import { leseKostenlage, type Kostenlage } from "./usage";

/** Monatsbudget pro Athlet in US-Dollar. Ueber Umgebungsvariable aenderbar. */
export const BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5");
/** Tages-Soft-Limit: so viele Athleten-Nachrichten werden pro Tag verarbeitet. */
export const TAGES_LIMIT_NACHRICHTEN = Number(process.env.COACH_TAGES_LIMIT || "20");

export const STUFE_KURZ = 0.6;
export const STUFE_KEIN_SONNET = 0.8;
export const STUFE_VOLL = 1.0;

/** max_tokens fuer Haiku ab 60 % Budgetverbrauch. */
export const HAIKU_MAX_TOKENS_GEDROSSELT = 400;

/**
 * Etiketten, die das Budget NIE blockiert.
 *
 * "alert" ist der Gesundheitsalarm (HRV/Ruhepuls/Schlaf ausserhalb der Norm).
 * Den zurueckzuhalten, weil ein Dollar-Budget erschoepft ist, waere die
 * falsche Abwaegung — es ist die einzige Nachricht, bei der Schweigen dem
 * Athleten schaden kann.
 */
const GESCHUETZT = new Set(["alert"]);

export function istGeschuetzt(label: string): boolean {
  return GESCHUETZT.has(label);
}

export type BudgetLage = {
  /** 0.0 bis (offen nach oben) — Anteil des Monatsbudgets. */
  anteil: number;
  monatUsd: number;
  tagUsd: number;
  chatHeute: number;
  /** Antworten kuerzen (ab 60 %). */
  kurzfassen: boolean;
  /** Sonnet gesperrt, alles laeuft auf Haiku (ab 80 %). */
  sonnetGesperrt: boolean;
  /** Budget aufgebraucht (ab 100 %) — nur noch 1 Antwort pro Tag. */
  erschoepft: boolean;
  /** Tages-Soft-Limit erreicht. */
  tageslimitErreicht: boolean;
};

export async function leseBudget(userId: string): Promise<BudgetLage> {
  return bewerte(await leseKostenlage(userId));
}

export function bewerte(k: Kostenlage): BudgetLage {
  const anteil = BUDGET_USD > 0 ? k.monatUsd / BUDGET_USD : 0;
  return {
    anteil,
    monatUsd: k.monatUsd,
    tagUsd: k.tagUsd,
    chatHeute: k.chatHeute,
    kurzfassen: anteil >= STUFE_KURZ,
    sonnetGesperrt: anteil >= STUFE_KEIN_SONNET,
    erschoepft: anteil >= STUFE_VOLL,
    tageslimitErreicht: k.chatHeute >= TAGES_LIMIT_NACHRICHTEN,
  };
}

export type Entscheid =
  | { erlaubt: true; budget: BudgetLage }
  | { erlaubt: false; budget: BudgetLage; nachricht: string };

/**
 * Darf eine Athleten-Nachricht verarbeitet werden?
 *
 * Bei 100 % bleibt bewusst EINE Antwort pro Tag uebrig, statt komplett
 * abzuschalten: der Athlet soll den Coach noch erreichen koennen, nur nicht
 * mehr in Gespraechslaenge.
 */
export async function darfChatten(userId: string): Promise<Entscheid> {
  const budget = await leseBudget(userId);
  if (budget.erschoepft && budget.chatHeute >= 1) {
    return {
      erlaubt: false,
      budget,
      nachricht:
        "Dein Monatsbudget für den Coach ist aufgebraucht — ab morgen antworte ich wieder (eine Nachricht pro Tag), " +
        "und mit dem neuen Monat läuft alles wieder normal. Dein Plan, deine Daten und die Auswertungen bleiben unverändert verfügbar.",
    };
  }
  if (budget.tageslimitErreicht) {
    return {
      erlaubt: false,
      budget,
      nachricht: `Für heute haben wir das Nachrichtenlimit erreicht (${TAGES_LIMIT_NACHRICHTEN}). Morgen bin ich wieder da — dein Plan und deine Daten stehen wie gewohnt bereit.`,
    };
  }
  return { erlaubt: true, budget };
}

/**
 * Darf eine PROAKTIVE Nachricht raus?
 *
 * Sie zaehlt nicht gegen das Tages-Nachrichtenlimit (das gilt fuer das, was
 * der Athlet selbst ausloest), wohl aber gegen das Monatsbudget — ausser bei
 * geschuetzten Etiketten.
 */
export async function darfProaktiv(userId: string, label: string): Promise<Entscheid> {
  const budget = await leseBudget(userId);
  if (istGeschuetzt(label)) return { erlaubt: true, budget };
  if (budget.erschoepft) {
    return { erlaubt: false, budget, nachricht: `Budget aufgebraucht — ${label} ausgesetzt.` };
  }
  return { erlaubt: true, budget };
}
