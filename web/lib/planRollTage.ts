// Welche Tage der rollende Plan-Lauf anfasst — reine Rechnung, keine Datenbank.
//
// ── DAS DETAIL, DAS BEIM ENTWURF GEFEHLT HAT ────────────────────────────────
// Der Plan hat ZWEI Detailgrade (lib/phasePlan.ts): Tage 1-7 genau, Tage 8-14
// nur ein Satz. Rollt man den Horizont weiter, faellt Tag 1 weg — und der
// GROBE Tag 8 rueckt auf Position 7. Ein reines "haeng Tag 15 an" wuerde das
// uebersehen: der Athlet saehe ab morgen einen Ein-Zeilen-Satz an einer
// Stelle, an der /plan eine vollstaendige Einheit anzeigt und die Uhr-Struktur
// daraus erzeugt wird (lib/watchStepGen.ts liest genau dieses 'detail').
//
// Deshalb macht ein Lauf zwei Dinge: den neuen groben Tag am Ende ANHAENGEN
// und den Tag, der ins genaue Fenster rueckt, AUSBAUEN.
import { shiftIsoDate } from "./time";

/** Tage 1-7 sind der genaue Teil, 8-14 die grobe Vorschau. */
export const GENAUE_TAGE = 7;
export const FENSTER_TAGE = 14;

export type RollTage = {
  /** Tage ohne Eintrag am Ende des Fensters — grob zu erzeugen. */
  anhaengen: string[];
  /** Der Tag, der neu ins genaue Fenster rueckt — ausfuehrlich zu erzeugen. */
  ausbauen: string | null;
  /** Warum nichts zu tun ist (nur gesetzt, wenn beides leer bleibt). */
  grund?: string;
};

export type RollEingabe = {
  today: string;
  /** Alle geplanten Tage mit ihrem Zustand. */
  vorhanden: { date: string; pinned: boolean }[];
  /**
   * Wie viele Tage hoechstens in EINEM Lauf angehaengt werden.
   *
   * Normalfall 1 (taeglich gerollt). Groesser wird es nur, wenn der Cron
   * mehrere Tage ausgefallen ist — dann soll der Plan aufholen, aber nicht in
   * einem Aufruf zehn Tage erfinden, denn dafuer waere ein vollstaendiger
   * Neuaufbau die ehrlichere Antwort (siehe planRefreshNeed).
   */
  maxAnhaengen?: number;
};

/**
 * Was macht der Pflegelauf mit DIESEM Athleten — neu aufbauen oder rollen?
 *
 * Bewusst als eigene, reine Funktion und nicht als zwei Frueh-Rueckkehren in
 * der Cron-Schleife. Genau dort ist ein Fall durchgefallen: "Neuaufbau
 * faellig, aber der eine Platz pro Lauf ist schon vergeben" traf WEDER den
 * Roll-Zweig NOCH den Neuaufbau-Zweig, und der Athlet bekam gar nichts — sein
 * Horizont schrumpfte an dem Tag um einen Tag, obwohl das Rollen billig und
 * vom Neuaufbau voellig unabhaengig ist. Bei einem Platz pro Lauf trifft das
 * ab dem zweiten faelligen Athleten JEDEN Durchgang.
 *
 * Als eine Bedingung mit zwei moeglichen Ergebnissen kann kein Fall mehr
 * durchfallen — und die Tabelle dazu steht im Test.
 */
export type LaufAktion = "neuaufbau" | "rollen";

export function entscheideLaufAktion(e: {
  /** Ergebnis von planRefreshNeed. */
  neuaufbauFaellig: boolean;
  /** Wie viele vollstaendige Neuaufbauten dieser Lauf schon gemacht hat. */
  bereitsNeuAufgebaut: number;
  /** MAX_REGENERATIONS_PER_RUN der Route. */
  maxProLauf: number;
}): LaufAktion {
  // Der Neuaufbau ersetzt den GESAMTEN Zeitraum ab heute — danach ist das
  // Fenster voll und ein Rollversuch faende nichts zu tun. Deshalb entweder
  // oder, nie beides.
  return e.neuaufbauFaellig && e.bereitsNeuAufgebaut < e.maxProLauf ? "neuaufbau" : "rollen";
}

export function bestimmeRollTage(e: RollEingabe): RollTage {
  const max = e.maxAnhaengen ?? 3;
  const belegt = new Set(e.vorhanden.map((w) => w.date));
  const gepinnt = new Set(e.vorhanden.filter((w) => w.pinned).map((w) => w.date));

  // ── 1. Luecken am ENDE des Fensters fuellen ─────────────────────────────
  // Bewusst nur am Ende: eine Luecke MITTEN im Fenster ist kein Rollen,
  // sondern ein kaputter Plan — den repariert normalisierePlan bzw. der
  // vollstaendige Neuaufbau, nicht dieser Lauf.
  const anhaengen: string[] = [];
  for (let i = 0; i < FENSTER_TAGE; i++) {
    const tag = shiftIsoDate(e.today, i);
    if (!belegt.has(tag)) anhaengen.push(tag);
  }
  // Nur die zusammenhaengende Schwanzgruppe: alles davor ist eine echte Luecke.
  //
  // ── NUR INNERHALB DES FENSTERS SUCHEN ───────────────────────────────────
  //
  // Hier stand `d >= e.today`, also der letzte belegte Tag UEBERHAUPT. Im
  // echten Vergleichslauf am 18.08. hat das den Horizont komplett blockiert:
  // ein Wochenskelett mit "Social Ride, jeden Mittwoch" erzeugt Zeilen weit
  // in der Zukunft (02.09., 09.09., 16.09.). Der letzte belegte Tag war damit
  // der 16.09., hinter ihm lag keine Luecke im Fenster — und es wurde bei
  // KEINEM der sechs Laeufe auch nur ein Tag angehaengt.
  //
  // Das trifft jeden Athleten mit Wochenskelett, also den Normalfall, und
  // haette den halben Zweck des Rollens lautlos ausgehebelt: die Tage wurden
  // brav ausgebaut, der Horizont wuchs nie.
  const fensterEnde = shiftIsoDate(e.today, FENSTER_TAGE - 1);
  const letzterBelegt = [...belegt]
    .filter((d) => d >= e.today && d <= fensterEnde)
    .sort()
    .pop();
  const schwanz = letzterBelegt
    ? anhaengen.filter((d) => d > letzterBelegt)
    : anhaengen; // gar nichts geplant -> alles ist Schwanz

  // ── 2. Der Tag, der ins genaue Fenster rueckt ───────────────────────────
  // Immer heute+6, also der letzte Tag des genauen Teils. Bewusst nicht
  // "der Tag, der gestern noch grob war": das waere ein Zustand, den niemand
  // speichert und der nach einem Neustart falsch waere. Ein Tag sechs Tage im
  // Voraus neu auszuformulieren ist billig (~250 Tokens) und immer richtig.
  const kandidat = shiftIsoDate(e.today, GENAUE_TAGE - 1);
  const ausbauen =
    // Nicht anfassen, was vereinbart wurde (R-35-Skelett und Chat-Absprachen)
    // und nichts, was gar nicht existiert — dann ist es ein Anhaenge-Fall.
    gepinnt.has(kandidat) || !belegt.has(kandidat) ? null : kandidat;

  const ergebnis: RollTage = { anhaengen: schwanz.slice(0, max), ausbauen };
  if (ergebnis.anhaengen.length === 0 && !ergebnis.ausbauen) {
    ergebnis.grund = gepinnt.has(kandidat)
      ? `Tag ${kandidat} ist mit dem Athleten vereinbart, und das Fenster ist voll — nichts zu rollen.`
      : "Das Fenster ist voll und der genaue Teil vollstaendig — nichts zu rollen.";
  }
  return ergebnis;
}
