// Kostenmessung und Notbremsen — pro Athlet und fuer die Installation.
//
// KEINE DROSSELUNG (Entscheid des Betreibers, 22.08. und 07.09.2026). Der
// Auftrag lautet woertlich: "ich brauche keine drosselung, einfach ein
// sicherheitsmechanismus, dass mein api key nicht ausgenutzt werden kann."
// Deshalb gibt es hier nur zwei Sorten von Zahlen:
//
//   1. MESSUNG — anteil, monatUsd, tagUsd, chatHeute. Sie stehen auf /admin
//      und aendern das Verhalten NICHT.
//   2. NOTBREMSEN — harte Grenzen, die einen Missbrauch oder einen
//      Programmfehler in ihren Kosten begrenzen. Keine Sparstufe, kein
//      guenstigeres Modell, keine kuerzeren Antworten: entweder laeuft alles
//      normal, oder es stoppt. (Die Stufen 60/80/85 % gab es bis zum 22.08.,
//      ihr Rest bis zum 07.09.; sie sparten per Konstruktion nichts — bezahlt
//      werden erzeugte Tokens, nicht Obergrenzen — und schnitten nur ab.)
//
// WAS DIE NOTBREMSEN NICHT KOENNEN: einen GESTOHLENEN Schluessel schuetzen.
// Wer OPENROUTER_API_KEY selbst besitzt, ruft OpenRouter direkt — an dieser
// Datei vorbei. Dagegen helfen drei Dinge, und keines davon ist Code hier:
// der Schluessel liegt ausschliesslich serverseitig (kein NEXT_PUBLIC_, kein
// Client-Bundle — Sicherheits-Audit vom 05.09.2026), beim Anbieter steht ein
// Ausgabenlimit (bei OpenRouter vom Betreiber gesetzt), und ein Verdacht
// heisst rotieren. Diese Datei begrenzt, was ueber die APP moeglich ist: mit
// einem gestohlenen Cookie, einem Skript, einem Fehler in unserem Code.
//
// DIE DREI STUFEN, die ein Missbrauch ueber die App durchlaufen muss:
//   1. lib/rateLimit.ts — 30 Chat-Nachrichten je 10 Minuten und Konto.
//   2. Notbremse je Athlet (NOTBREMSE_USD im Monat) — danach genau eine
//      Antwort am Tag, keine ungefragten Nachrichten. Ein Fehler skaliert
//      nicht mit der Zahl der Konten: eine Schleife auf EINEM Konto reicht
//      (Session 19: ein haengender Datensatz liess denselben Kontext bis zu
//      190 Mal neu abrechnen). Deshalb athletenbezogen.
//   3. Notbremse der Installation (GESAMT_BUDGET_USD im Monat) — danach KEIN
//      Modellaufruf mehr, auf keinem Weg: die drei Transporte in lib/llm
//      pruefen sie selbst (sperreBeiGesamtbudget), darfChatten und
//      darfProaktiv frueher und mit einem Satz fuer den Athleten.
//
// SIE GELTEN FUER ALLE KONTEN. Bis zum 07.09.2026 nahm
// athlete_profiles.ohne_budgetlimit drei Konten von BEIDEN Notbremsen aus —
// ausgerechnet die des Betreibers und seiner Familie, also die wertvollsten
// Ziele fuer ein gestohlenes Cookie. Das Flag hat keine Wirkung mehr; die
// Spalte faellt in einem eigenen Schritt (Regel: erst der Code, dann der Drop).
//
// Der Gesundheitsalarm bleibt von den BUDGET-Stoppen ausgenommen
// (`istGeschuetzt`): er ist auf eine Nachricht am Tag und Athlet gedeckelt
// (claimNotification) und kann per Konstruktion keine Kosten treiben — sein
// Ausbleiben kann aber schaden. Von der PROBEZEIT ist er NICHT ausgenommen
// (Entscheid 07.09.2026): nach Tag 30 ohne Abo gibt es keine Modell-Nachricht,
// auch die nicht.

import { PROBEZEIT_SPERRTEXT, probezeitSperre } from "./probezeit";
import { leseGesamtkosten, leseKostenlage, type Kostenlage } from "./usage";

/** Monatsbudget pro Athlet in US-Dollar — die Bezugsgroesse fuer `anteil` auf /admin und fuer die Notbremse. */
export const BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5");

/**
 * Ab dem Wievielfachen des Monatsbudgets die Notbremse je Athlet greift.
 *
 * Bei vier Konten und einem gemessenen Verbrauch von 1.6 bis 3.4 $ im Monat
 * ist das Zehnfache (50 $ je Athlet) im Normalbetrieb unerreichbar — es greift
 * nur, wenn etwas kaputt ist oder jemand das Konto missbraucht.
 */
export const NOTBREMSE_FAKTOR = Number(process.env.COACH_NOTBREMSE_FAKTOR || "10");
/** Die Notbremse je Athlet in Dollar. Gerechnet wird ueber `anteil`, das hier ist die Zahl fuer Menschen. */
export const NOTBREMSE_USD = BUDGET_USD * NOTBREMSE_FAKTOR;

/**
 * Obergrenze fuer die GESAMTE Installation im Monat, in US-Dollar.
 *
 * Das Budget pro Athlet deckelt den Einzelnen, nicht die Summe: zweihundert
 * Konten unter je 50 $ ergeben 10 000 $. 100 $ liegt klar ueber dem erwarteten
 * Betrieb (vier Konten, gemessen rund 4 $ je Konto und Monat) und faengt
 * trotzdem ein Weglaufen.
 *
 * WAS BEIM ERREICHEN PASSIERT (seit 07.09.2026): KEIN Modellaufruf mehr, auf
 * keinem Weg. Vorher lief hier eine Drosselung (guenstigstes Modell, kurze
 * Antworten) weiter — genau die stille Verschlechterung, die der Betreiber
 * nicht will. Ein Stopp ist ehrlicher: /admin zeigt die Grenze rot, und die
 * Aenderung ist eine Umgebungsvariable.
 */
export const GESAMT_BUDGET_USD = Number(process.env.COACH_GESAMT_BUDGET_USD || "100");

/**
 * Ist die Installation als GANZES ueber der Grenze?
 *
 * Bewusst mit einem kurzen Zwischenspeicher: die Abfrage laeuft sonst bei
 * jedem einzelnen Modellaufruf ueber die komplette Abrechnungstabelle, und die
 * Antwort aendert sich in einer Minute nicht nennenswert. Der Preis: eine
 * Ueberschreitung greift bis zu eine Minute spaeter — bei einem Skript sind
 * das ein paar Cent, kein Loch.
 */
let gesamtStand: { wert: number; bis: number } | null = null;
const GESAMT_CACHE_MS = 60_000;
// Zustand ausserhalb der Datenbank, begruendet: das ist die Test-Naht fuer die
// Kostenquelle (tests/notbremseFuerAlle.test.mjs) — im Betrieb zeigt sie immer
// auf leseGesamtkosten, je Invocation neu, und wird nie umgestellt.
let gesamtkostenQuelle: () => Promise<number> = leseGesamtkosten;

/** Nur fuer Tests: die Kostenquelle ersetzen (null = zurueck zur Datenbank) und den Zwischenspeicher leeren. */
export function setzeGesamtkostenQuelle(fn: (() => Promise<number>) | null): void {
  gesamtkostenQuelle = fn ?? leseGesamtkosten;
  gesamtStand = null;
}

export async function gesamtbudgetUeberschritten(): Promise<boolean> {
  if (GESAMT_BUDGET_USD <= 0) return false;
  try {
    if (!gesamtStand || Date.now() > gesamtStand.bis) {
      gesamtStand = { wert: Number(await gesamtkostenQuelle()), bis: Date.now() + GESAMT_CACHE_MS };
    }
    if (gesamtStand.wert >= GESAMT_BUDGET_USD) {
      console.warn(
        `[Kosten] Gesamtbudget erreicht: ${gesamtStand.wert.toFixed(2)} von ${GESAMT_BUDGET_USD} $ — kein Modellaufruf mehr.`,
      );
      return true;
    }
    return false;
  } catch (err) {
    // Im Zweifel NICHT sperren: ein Datenbankproblem darf den Coach nicht
    // stillschweigend abschalten. Die Notbremse faengt Kosten, keine Ausfaelle.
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

export class GesamtbudgetErreicht extends Error {
  readonly label: string;
  constructor(label: string) {
    super(`Gesamtbudget der Installation erreicht (${GESAMT_BUDGET_USD} $ im Monat) — "${label}" nicht ausgefuehrt.`);
    this.name = "GesamtbudgetErreicht";
    this.label = label;
  }
}

/**
 * Die dritte Stufe, an der Stelle, an der JEDER Modellaufruf vorbeikommt.
 *
 * Die drei Transporte in lib/llm (frageModell, chatAufruf,
 * strukturierterAufruf) rufen das, bevor sie einen Request bauen. darfChatten
 * und darfProaktiv pruefen dieselbe Grenze frueher und geben dem Athleten
 * einen Satz — hier ist das Netz fuer alles andere (Bilder, Recherche,
 * Transkription, Plan, PDF), damit kein Weg an der Grenze vorbeifuehrt. Ein
 * Guard-Test haelt fest, dass es keinen vierten Weg zum Modell gibt.
 */
export async function sperreBeiGesamtbudget(label: string): Promise<void> {
  if (istGeschuetzt(label)) return;
  if (await gesamtbudgetUeberschritten()) throw new GesamtbudgetErreicht(label);
}

/**
 * Etiketten, die die BUDGET-Notbremsen nie blockieren.
 *
 * "alert" ist der Gesundheitsalarm (HRV/Ruhepuls/Schlaf ausserhalb der Norm).
 * Den zurueckzuhalten, weil ein Dollar-Budget erschoepft ist, waere die
 * falsche Abwaegung — es ist die einzige Nachricht, bei der Schweigen dem
 * Athleten schaden kann, und sie ist auf eine am Tag gedeckelt.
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
  /** Notbremse je Athlet greift (ab NOTBREMSE_FAKTOR x BUDGET_USD im Monat). */
  erschoepft: boolean;
};

export async function leseBudget(userId: string): Promise<BudgetLage> {
  return bewerte(await leseKostenlage(userId));
}

/**
 * Kostenlage in die Lage uebersetzen — fuer ALLE Konten gleich.
 *
 * anteil/monatUsd/tagUsd/chatHeute sind ECHT und stehen auf /admin. Das
 * einzige Flag ist die Notbremse; es gibt keine Stufen davor.
 */
export function bewerte(k: Kostenlage): BudgetLage {
  const anteil = BUDGET_USD > 0 ? k.monatUsd / BUDGET_USD : 0;
  return {
    anteil,
    monatUsd: k.monatUsd,
    tagUsd: k.tagUsd,
    chatHeute: k.chatHeute,
    erschoepft: anteil >= NOTBREMSE_FAKTOR,
  };
}

export type Entscheid =
  | { erlaubt: true; budget: BudgetLage }
  | { erlaubt: false; budget: BudgetLage; nachricht: string };

/** Was der Athlet liest, wenn die Notbremse SEINES Kontos greift. */
export const NOTBREMSE_TEXT =
  "Die Sicherheitsgrenze für dieses Konto ist in diesem Monat erreicht — ab morgen antworte ich wieder (eine Nachricht pro Tag), " +
  "und mit dem neuen Monat läuft alles wieder normal. Dein Plan, deine Daten und die Auswertungen bleiben unverändert verfügbar.";

/** Was der Athlet liest, wenn die Notbremse der INSTALLATION greift. */
export const GESAMT_SPERRTEXT =
  "Der Coach ist gerade für alle pausiert — die monatliche Sicherheitsgrenze der App ist erreicht. " +
  "Dein Plan, deine Daten und die Auswertungen bleiben lesbar.";

/**
 * Darf eine Athleten-Nachricht verarbeitet werden?
 *
 * Reihenfolge: Probezeit (D3a), dann die Installation, dann das Konto. Bei
 * der Notbremse des Kontos bleibt bewusst EINE Antwort pro Tag uebrig, statt
 * komplett abzuschalten: der Athlet soll den Coach noch erreichen koennen,
 * nur nicht mehr in Gespraechslaenge.
 */
export async function darfChatten(userId: string): Promise<Entscheid> {
  const budget = await leseBudget(userId);
  // D3a (Probezeit): nach Tag 30 ohne Abo ruhen die Modellaufrufe. Hinter
  // COACH_PROBEZEIT_AKTIV, standardmaessig AUS — ohne den Schalter kostet die
  // Zeile nichts, nicht einmal eine Abfrage (lib/probezeit.ts).
  if (await probezeitSperre(userId)) {
    return { erlaubt: false, budget, nachricht: PROBEZEIT_SPERRTEXT };
  }
  if (await gesamtbudgetUeberschritten()) {
    return { erlaubt: false, budget, nachricht: GESAMT_SPERRTEXT };
  }
  if (budget.erschoepft && budget.chatHeute >= 1) {
    return { erlaubt: false, budget, nachricht: NOTBREMSE_TEXT };
  }
  return { erlaubt: true, budget };
}

/**
 * Darf eine PROAKTIVE Nachricht raus?
 *
 * Die Probezeit gilt fuer JEDES Etikett, auch den Gesundheitsalarm
 * (Entscheid 07.09.2026). Von den beiden Budget-Notbremsen bleibt der Alarm
 * ausgenommen — siehe istGeschuetzt.
 */
export async function darfProaktiv(userId: string, label: string): Promise<Entscheid> {
  const budget = await leseBudget(userId);
  if (await probezeitSperre(userId)) {
    return { erlaubt: false, budget, nachricht: `Probezeit abgelaufen — ${label} ausgesetzt.` };
  }
  if (istGeschuetzt(label)) return { erlaubt: true, budget };
  if (await gesamtbudgetUeberschritten()) {
    return { erlaubt: false, budget, nachricht: `Gesamtbudget der Installation erreicht — ${label} ausgesetzt.` };
  }
  if (budget.erschoepft) {
    return { erlaubt: false, budget, nachricht: `Notbremse dieses Kontos greift — ${label} ausgesetzt.` };
  }
  return { erlaubt: true, budget };
}
