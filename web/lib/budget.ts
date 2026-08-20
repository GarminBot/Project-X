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

import { leseGesamtkosten, leseKostenlage, type Kostenlage } from "./usage";

/** Monatsbudget pro Athlet in US-Dollar. Ueber Umgebungsvariable aenderbar. */
export const BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5");
/** Tages-Soft-Limit: so viele Athleten-Nachrichten werden pro Tag verarbeitet. */
export const TAGES_LIMIT_NACHRICHTEN = Number(process.env.COACH_TAGES_LIMIT || "20");

/**
 * Obergrenze fuer die GESAMTE Installation im Monat, in US-Dollar.
 *
 * Das Budget pro Athlet deckelt den Einzelnen, nicht die Summe: zweihundert
 * Konten unter je 5 $ ergeben 1000 $, und bis hierher gab es keine Zahl, die
 * dabei rot geworden waere.
 *
 * 25 $ ist mit Absicht deutlich ueber dem gemessenen Verbrauch (August bisher:
 * 7.73 $ fuer die ganze Installation) — die Grenze soll den Normalbetrieb
 * nicht anfassen, sondern ein Weglaufen auffangen.
 *
 * WAS BEIM ERREICHEN PASSIERT: alles laeuft auf dem guenstigsten Modell weiter
 * und die ungefragten Nachrichten pausieren. Niemand wird ausgesperrt — eine
 * harte Abschaltung traefe genau die Athleten, die nichts dafuer koennen.
 */
export const GESAMT_BUDGET_USD = Number(process.env.COACH_GESAMT_BUDGET_USD || "25");

/**
 * Ist die Installation als GANZES ueber der Grenze?
 *
 * Bewusst mit einem kurzen Zwischenspeicher: die Abfrage laeuft sonst bei
 * jeder einzelnen Modellwahl ueber die komplette Abrechnungstabelle, und die
 * Antwort aendert sich in einer Minute nicht nennenswert.
 */
let gesamtStand: { wert: number; bis: number } | null = null;
const GESAMT_CACHE_MS = 60_000;

export async function gesamtbudgetUeberschritten(): Promise<boolean> {
  if (GESAMT_BUDGET_USD <= 0) return false;
  try {
    if (!gesamtStand || Date.now() > gesamtStand.bis) {
      gesamtStand = { wert: await leseGesamtkosten(), bis: Date.now() + GESAMT_CACHE_MS };
    }
    if (gesamtStand.wert >= GESAMT_BUDGET_USD) {
      console.warn(
        `[Kosten] Gesamtbudget erreicht: ${gesamtStand.wert.toFixed(2)} von ${GESAMT_BUDGET_USD} $ — alles laeuft auf dem guenstigsten Modell.`,
      );
      return true;
    }
    return false;
  } catch (err) {
    // Im Zweifel NICHT drosseln: ein Datenbankproblem darf den Coach nicht
    // stillschweigend verschlechtern.
    console.error("gesamtbudgetUeberschritten fehlgeschlagen:", err);
    return false;
  }
}

/** Nur fuer die Anzeige auf /admin — ohne Zwischenspeicher, immer frisch. */
export async function gesamtlage(): Promise<{ ausgegebenUsd: number; grenzeUsd: number; anteil: number }> {
  const ausgegebenUsd = await leseGesamtkosten();
  return {
    ausgegebenUsd,
    grenzeUsd: GESAMT_BUDGET_USD,
    anteil: GESAMT_BUDGET_USD > 0 ? ausgegebenUsd / GESAMT_BUDGET_USD : 0,
  };
}

// ANGEHOBEN am 18.08.2026 von 0.6. Die Stufe kuerzt die Antworten (siehe
// KURZFASSEN_SUFFIX) und ist damit eine bewusste Qualitaetseinbusse. Bei 0.6
// setzte sie schon bei 3 $ von 5 $ ein — also mitten im Normalbetrieb, und
// zwar dauerhaft bis zum Monatsende. Gemessen an den echten Zeilen vom
// 18.08.: eine Chat-Nachricht auf DeepSeek Flash kostet 0.0022 $, auf Haiku
// 0.0317 $ — ein Athlet auf Flash erreicht 3 $ praktisch nie, einer auf
// Haiku schon, und genau der wuerde dann zusaetzlich gekuerzte Antworten
// bekommen.
//
// IN DER REIHENFOLGE, IN DER SIE GREIFEN. Sie standen hier als 0.85 / 0.8 /
// 1.0 und lasen sich damit wie eine aufsteigende Leiter — wer eine Stufe
// ergaenzt, setzt sie dann an die falsche Stelle, und das faellt erst auf,
// wenn ein Athlet ins Budget laeuft. Das Verhalten war korrekt (jede Stufe
// wird unabhaengig mit >= verglichen), die Darstellung nicht.
//
// Der alte Begruendungssatz sprach zudem von "den letzten 15 % als Puffer" —
// tatsaechlich wird bei 80 % bereits Sonnet gesperrt, der Puffer ist also
// 20 % und der Normalbetrieb wird schon vorher angefasst.
export const STUFE_KEIN_SONNET = 0.8;
export const STUFE_KURZ = 0.85;
export const STUFE_VOLL = 1.0;

/**
 * max_tokens fuer Haiku ab 85 % Budgetverbrauch.
 *
 * WAR 400 UND HAT DAMIT DAS GEGENTEIL BEWIRKT. An den echten Chat-Aufrufen der
 * letzten sieben Tage gemessen: Median 615 Output-Tokens, p90 1358, Maximum
 * 2051 — **44 von 60 Antworten (73 %) liegen ueber 400**. Die Stufe haette also
 * nicht "gekuerzt", sondern fast jede Antwort mitten im Satz abgeschnitten.
 *
 * Schlimmer bei Werkzeugen: ein `tool_use`-Block ist Teil der Modellantwort und
 * zaehlt gegen max_tokens. Wird er abgeschnitten, kommt WEDER Text NOCH eine
 * Aenderung — genau das Fehlerbild, das dieses Projekt fuenf Sessions lang
 * beschaeftigt hat, hier absichtlich herbeigefuehrt, und zwar bei den
 * aktivsten Testern mit dem wertvollsten Feedback.
 *
 * 2500 deckt das beobachtete Maximum mit Reserve ab. Das kostet nichts: bezahlt
 * werden die tatsaechlich erzeugten Tokens, nicht die Obergrenze.
 */
export const HAIKU_MAX_TOKENS_GEDROSSELT = 2500;

/**
 * Und DAS ist der Teil, der tatsaechlich spart.
 *
 * Eine niedrige Obergrenze spart kein Geld — sie schneidet nur ab. Gespart wird
 * erst, wenn das Modell WEISS, dass es sich kurz fassen soll. Genau diese
 * Anweisung fehlte: `kurzfassen` senkte ausschliesslich max_tokens und wurde
 * sonst nirgends gelesen.
 */
export const KURZFASSEN_SUFFIX = `

## Kurzfassung
Der Athlet ist nah an seinem Monatsbudget. Fass dich ab jetzt spuerbar kuerzer:
komm ohne Vorrede zum Punkt, hoechstens drei bis vier Saetze, keine
Aufzaehlungen von Zahlen, die er nicht gefragt hat. Werkzeug-Aufrufe machst du
trotzdem vollstaendig und ohne Abkuerzung — daran wird nicht gespart.`;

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
  /** Antworten kuerzen (ab 85 %). */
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

/**
 * Eine Lage ohne Athletenbezug — Ausgangspunkt, wenn nur die GESAMTGRENZE
 * greift und der Aufrufer keine Einzelwerte mitgegeben hat. Bewusst statt
 * einer Abfrage mit leerer Nutzer-Kennung: die haette null geliefert und dafuer
 * eine Datenbankrunde gekostet.
 */
export const NEUTRALE_BUDGETLAGE: BudgetLage = {
  anteil: 0,
  monatUsd: 0,
  tagUsd: 0,
  chatHeute: 0,
  kurzfassen: false,
  sonnetGesperrt: false,
  erschoepft: false,
  tageslimitErreicht: false,
};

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
  // Der Gesundheitsalarm bleibt IMMER erlaubt — auch wenn die Installation als
  // Ganzes ueber der Grenze liegt. Ein aufgebrauchtes Budget darf keine
  // Warnung verschlucken; dieselbe Ausnahme wie beim Einzelbudget.
  if (istGeschuetzt(label)) return { erlaubt: true, budget };
  if (await gesamtbudgetUeberschritten()) {
    return { erlaubt: false, budget, nachricht: `Gesamtbudget der Installation erreicht — ${label} ausgesetzt.` };
  }
  if (budget.erschoepft) {
    return { erlaubt: false, budget, nachricht: `Budget aufgebraucht — ${label} ausgesetzt.` };
  }
  return { erlaubt: true, budget };
}
