// ── Welche Mahlzeiten-Eintraege eines Tages ZAEHLEN — die EINE Aufloesung ───
//
// Die Doppelzaehlungs-Regel (EXTERNE_TAGESBILANZ_QUELLEN, db/schema.ts) stand
// dreimal fast gleich im Code: /ernaehrung (nutritionStore), Coach-Kontext
// (coach.ts) und Naehrstoff-Check (nutrition.ts). Und sie hatte eine falsche
// Grundannahme: dass eine externe Tagesbilanz (Cronometer ueber Apple Health)
// immer der VOLLSTAENDIGE Tag ist.
//
// DER VORFALL (29.08.2026): der Athlet loggte ueber Chat und Foto ~2'900 kcal
// (Zopf, Hackfleisch, Smashburger), in Cronometer stand nur EINE Mahlzeit
// (Tortelloni, 594 kcal). Der Abend-Export lieferte 594 kcal als "Tagesbilanz",
// und die Ersetzen-Regel blendete daraufhin alle echten Eintraege aus — in der
// App, im Coach-Kontext UND im Naehrstoff-Check, der ihm um 18:21 schrieb, er
// habe "nur ~594 kcal" gegessen und muesse dringend mehr essen. Der Coach trug
// die unsichtbaren Mahlzeiten daraufhin mehrfach neu ein (Duplikate), weil
// auch er sie nicht sehen konnte.
//
// DIE KORRIGIERTE REGEL: die Bilanz ersetzt die Einzeleintraege nur, wenn sie
// plausibel der GANZE Tag sein kann — also mindestens so gross ist wie das
// einzeln Erfasste (mit Toleranz fuer Schaetzfehler der Foto-Analyse).
// Liegt das einzeln Erfasste DEUTLICH darueber, ist die Bilanz beweisbar
// unvollstaendig: dann zaehlen die Einzeleintraege, und die verworfene Bilanz
// wird benannt statt verschwiegen.
//
// Die Asymmetrie ist Absicht: zaehlen wir faelschlich die Einzeleintraege,
// ist die Summe um den Schaetzfehler daneben. Zaehlen wir faelschlich die
// unvollstaendige Bilanz, verschwinden real erfasste Mahlzeiten und der Coach
// erzaehlt dem Athleten, er esse zu wenig — der deutlich schlimmere Fehler.
import { EXTERNE_TAGESBILANZ_QUELLEN } from "@/db/schema";

/**
 * Toleranz, bis zu der die Bilanz trotz kleinerem Wert als vollstaendig gilt.
 *
 * Foto-/Chat-Schaetzungen streuen; liegt das einzeln Erfasste nur wenig ueber
 * der Bilanz, ist das Messrauschen, kein Beweis fuer Unvollstaendigkeit — dann
 * gewinnt weiterhin die (gemessene) Bilanz. Erst ab +20 % ist die Bilanz
 * beweisbar unvollstaendig. Im Vorfall lag der Faktor bei 4.9.
 */
export const BILANZ_TOLERANZ = 1.2;

type MahlzeitMin = { source?: string | null; calories: number; dish?: string | null };

/**
 * Der Anfang JEDER Tagesbilanz-Zeile — geschrieben von upsertDailyNutrition
 * (lib/repo.ts), fuer jede Quelle gleich. Er ist das zweite Erkennungsmerkmal
 * neben der Quellenliste: die Sync-App liefert die Tagessumme jeder
 * Ernaehrungs-App, die nach Apple Health schreibt, und deren Namen kennt
 * keine Liste vollstaendig (Lifesum, FatSecret, "Apple Health" selbst …).
 * Eine Zeile, die so heisst, ist per Konstruktion eine Tagessumme — egal wie
 * die App heisst.
 */
export const TAGESBILANZ_PRAEFIX = "Tagesbilanz aus ";

export function istTagesbilanz(m: MahlzeitMin): boolean {
  return EXTERNE_TAGESBILANZ_QUELLEN.has(m.source ?? "") || (m.dish ?? "").startsWith(TAGESBILANZ_PRAEFIX);
}

export type TagesAufloesung<T extends MahlzeitMin> = {
  /** Die Eintraege, die fuer diesen Tag zaehlen. */
  wirksam: T[];
  /** true = die externe Tagesbilanz ersetzt die Einzeleintraege (Normalfall). */
  bilanzGilt: boolean;
  /** Summe der Einzeleintraege (Foto/Chat), unabhaengig davon, wer gewinnt. */
  einzelKcal: number;
  /** Die externe Tagesbilanz (bei mehreren Apps die groesste); null, wenn keine vorliegt. */
  bilanzKcal: number | null;
  /** Nur gesetzt, wenn eine Bilanz vorliegt, aber als unvollstaendig verworfen wurde. */
  verworfeneBilanzKcal?: number;
  /** Name der Ernaehrungs-App der Bilanz, fuer den Hinweistext. */
  bilanzQuelle?: string;
};

export function wirksameTagesMahlzeiten<T extends MahlzeitMin>(meals: T[]): TagesAufloesung<T> {
  // Zwei Apps, die beide den Tag melden, kennen dasselbe Essen: Garmin Connect
  // etwa liest MyFitnessPal mit. Es zaehlt die vollstaendigere, nie die Summe.
  const bilanz = meals.filter(istTagesbilanz).sort((a, b) => (b.calories || 0) - (a.calories || 0)).slice(0, 1);
  const einzel = meals.filter((m) => !istTagesbilanz(m));
  const einzelKcal = einzel.reduce((s, m) => s + (m.calories || 0), 0);
  if (bilanz.length === 0) return { wirksam: meals, bilanzGilt: false, einzelKcal, bilanzKcal: null };

  const bilanzKcal = bilanz.reduce((s, m) => s + (m.calories || 0), 0);
  const bilanzQuelle = bilanz[0].source?.trim() || "der Ernaehrungs-App";
  if (einzelKcal > bilanzKcal * BILANZ_TOLERANZ) {
    return { wirksam: einzel, bilanzGilt: false, einzelKcal, bilanzKcal, verworfeneBilanzKcal: bilanzKcal, bilanzQuelle };
  }
  return { wirksam: bilanz, bilanzGilt: true, einzelKcal, bilanzKcal, bilanzQuelle };
}

/**
 * Der ehrliche Satz zur verworfenen Bilanz — EINMAL formuliert, damit App,
 * Coach-Kontext und Naehrstoff-Check nicht drei Fassungen erzaehlen. null im
 * Normalfall (keine Bilanz, oder sie gilt).
 */
export function bilanzHinweis(a: TagesAufloesung<MahlzeitMin>): string | null {
  if (a.verworfeneBilanzKcal == null) return null;
  const app = a.bilanzQuelle ?? "Cronometer";
  return (
    `Die ${app}-Tagesbilanz (${Math.round(a.verworfeneBilanzKcal)} kcal) liegt deutlich unter dem einzeln ` +
    `Erfassten (${Math.round(a.einzelKcal)} kcal) — der Export ist unvollstaendig und wird nicht als Tagessumme ` +
    `verwendet; es zaehlen die einzeln erfassten Mahlzeiten. Was NUR in ${app} steht, fehlt dann in der Summe.`
  );
}
