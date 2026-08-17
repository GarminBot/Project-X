// Request-Kontext: welche Modell-Aufrufe gehoeren zu welcher eingehenden
// Nachricht — und wieviele duerfen es sein.
//
// DAS PROBLEM, DAS DAS LOEST: eine einzige Chat-Nachricht loeste bis zu vier
// Aufrufe aus, teils bei verschiedenen Anbietern, und in den Abrechnungszeilen
// war nicht zu erkennen, welche davon zusammengehoeren. "Wieviele Calls kostet
// eine Nachricht?" war eine Vermutung, keine Messung.
//
// WARUM AsyncLocalStorage und kein Parameter: die Aufrufe entstehen tief unten
// (Werkzeug-Schleife, Rueckfall, Abschluss-Aufruf, PDF-Auswertung), teils in
// Modulen, die von der Nachricht gar nichts wissen. Einen trace-Parameter durch
// jede Zwischenschicht zu faedeln waere genau die Sorte Aenderung, bei der man
// eine Stelle vergisst — und eine vergessene Stelle waere ein Aufruf ohne Spur,
// also wieder der Zustand von vorher. ALS ist in Node eingebaut (node:async_hooks),
// keine neue Abhaengigkeit.
//
// KEINE NACHRICHTENINHALTE IN DEN LOGS — nur Kennung, Etikett, Modell, Anbieter,
// Dauer und Token-Zahlen. Das ist Randbedingung des Auftrags.

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

/**
 * Harte Obergrenze pro eingehender Nutzernachricht.
 *
 * Zwei, weil das der normale Vollausbau ist: eine Werkzeug-Runde plus der
 * Abschluss-Aufruf, der daraus die Antwort formuliert. Ein Tool-Round-Trip
 * zaehlt ausdruecklich als eigener Aufruf.
 *
 * BEWUSST NICHT hoeher gesetzt, obwohl heute Faelle darueber liegen
 * (Nachfassen bei zugesagter Planaenderung, PDF-Auswertung im selben Zug).
 * Die Zahl ist die Messlatte — wo wir sie reissen, soll es im Log stehen und
 * besprochen werden, statt still angehoben zu werden.
 */
export const CALL_BUDGET = 2;

/** Budget fuer einen Hintergrund-Lauf (Morgengruss, Alarm, Post-Workout, Plan). */
export const CALL_BUDGET_HINTERGRUND = 8;

export type SpurQuelle = "web" | "messenger" | "hintergrund" | "cron" | "intern";

export type Spur = {
  /** Kurze Kennung, taucht in jeder Logzeile dieses Vorgangs auf. */
  id: string;
  quelle: SpurQuelle;
  userId?: string;
  budget: number;
  /** Wieviele Provider-Aufrufe bisher ANGESETZT wurden (auch fehlgeschlagene). */
  verbraucht: number;
  /** Wie oft das Budget ueberschritten wurde — fuer die Auswertung in Phase 6. */
  ueberzogen: number;
  gestartet: number;
};

const speicher = new AsyncLocalStorage<Spur>();

/** Kurze, gut lesbare Kennung — acht Zeichen reichen fuer eine Logzeile. */
export function neueSpurId(): string {
  return randomUUID().slice(0, 8);
}

/**
 * Oeffnet einen frischen Kontext fuer die Dauer von `fn`.
 *
 * Bewusst IMMER frisch und nie geerbt: ein Hintergrund-Lauf, der ueber after()
 * in derselben Invocation startet, wuerde sonst das Budget der Nachricht
 * aufbrauchen, zu der er gar nicht gehoert.
 */
export function mitSpur<T>(
  opts: { quelle: SpurQuelle; userId?: string; budget?: number; id?: string },
  fn: () => Promise<T>,
): Promise<T> {
  const spur: Spur = {
    id: opts.id ?? neueSpurId(),
    quelle: opts.quelle,
    userId: opts.userId,
    budget: opts.budget ?? (opts.quelle === "web" || opts.quelle === "messenger" ? CALL_BUDGET : CALL_BUDGET_HINTERGRUND),
    verbraucht: 0,
    ueberzogen: 0,
    gestartet: Date.now(),
  };
  return speicher.run(spur, fn);
}

export function aktuelleSpur(): Spur | undefined {
  return speicher.getStore();
}

/** Praefix fuer jede Logzeile: `[llm 3f2a1b/messenger #2]`. */
export function spurPraefix(label?: string): string {
  const s = speicher.getStore();
  const kopf = s ? `[llm ${s.id}/${s.quelle} #${s.verbraucht}]` : "[llm ohne-spur]";
  return label ? `${kopf} ${label}` : kopf;
}

export class BudgetUeberschritten extends Error {
  // Bewusst als Felder statt als Parameter-Properties: letztere sind eine
  // TypeScript-Eigenheit, die Nodes eingebauter Typ-Stripper nicht kennt —
  // und ohne den lassen sich die Pruefungen nicht gegen den ECHTEN Code
  // ausfuehren, sondern nur gegen eine Kopie.
  readonly label: string;
  readonly verbraucht: number;
  readonly budget: number;

  constructor(label: string, verbraucht: number, budget: number) {
    super(
      `Call-Budget ueberschritten: "${label}" waere Aufruf ${verbraucht + 1} von erlaubten ${budget} ` +
        `fuer diese Nachricht. In Produktion wuerde ein Nebenaufruf hier abgebrochen.`,
    );
    this.name = "BudgetUeberschritten";
    this.label = label;
    this.verbraucht = verbraucht;
    this.budget = budget;
  }
}

/**
 * Vor JEDEM Provider-Aufruf. Gibt zurueck, ob der Aufruf laufen darf.
 *
 * `notwendig: true` heisst "dieser Aufruf erzeugt die Antwort an den Athleten".
 * Solche Aufrufe werden auch ueber Budget nie abgebrochen — der Athlet darf
 * nicht schweigend leer ausgehen, nur weil eine Zaehlung nicht aufgeht. Sie
 * werden aber laut protokolliert, und `ueberzogen` zaehlt mit.
 *
 * In der Entwicklung fliegt stattdessen eine Ausnahme: dort SOLL es auffallen.
 */
export function budgetPruefen(label: string, notwendig: boolean): boolean {
  const s = speicher.getStore();
  if (!s) return true; // ausserhalb eines Kontexts (Skripte, Tests): nicht gaengeln

  if (s.verbraucht >= s.budget) {
    s.ueberzogen++;
    if (process.env.NODE_ENV === "development") {
      throw new BudgetUeberschritten(label, s.verbraucht, s.budget);
    }
    if (!notwendig) {
      console.warn(
        `${spurPraefix()} ABGEBROCHEN: Nebenaufruf "${label}" wuerde das Budget (${s.budget}) sprengen.`,
      );
      return false;
    }
    console.warn(
      `${spurPraefix()} UEBER BUDGET: "${label}" ist Aufruf ${s.verbraucht + 1} von ${s.budget}, ` +
        `laeuft trotzdem (erzeugt die Antwort an den Athleten).`,
    );
  }
  s.verbraucht++;
  return true;
}

/** Eine Zeile pro tatsaechlich gelaufenem Aufruf — das Rueckgrat der Nachweisbarkeit. */
export function spurLoggen(z: {
  label: string;
  model: string;
  provider: string;
  dauerMs: number;
  stopReason?: string | null;
  input?: number;
  output?: number;
  cacheRead?: number;
  rueckfallVon?: string;
  /** Warum gewechselt wurde: sperre | provider_fehler | timeout. */
  rueckfallGrund?: string;
  /** Woher die Modellwahl kam (siehe ModelEntscheidung.herkunft). */
  herkunft?: string;
}): void {
  const teile = [
    `label=${z.label}`,
    `model=${z.model}`,
    `provider=${z.provider}`,
    z.herkunft ? `quelle=${z.herkunft}` : null,
    `dauer=${z.dauerMs}ms`,
    z.stopReason ? `stop=${z.stopReason}` : null,
    z.input != null ? `in=${z.input}` : null,
    z.cacheRead != null ? `cache_read=${z.cacheRead}` : null,
    z.output != null ? `out=${z.output}` : null,
    z.rueckfallVon ? `fallback_from=${z.rueckfallVon}` : null,
    z.rueckfallGrund ? `fallback_reason=${z.rueckfallGrund}` : null,
  ].filter(Boolean);
  console.log(`${spurPraefix()} ${teile.join(" ")}`);
}

/**
 * Ein Aufruf, der KEINE Antwort geliefert hat.
 *
 * Ohne diese Zeile ist der interessanteste Fall der stillste: ein Aufruf, der
 * beim Anbieter scheitert, zaehlt gegen das Budget, hinterlaesst aber keine
 * Erfolgszeile — im Log sieht das aus wie ein Aufruf, den es nie gab. Genau so
 * blieb unsichtbar, dass DeepSeek regelmaessig mit 429 abweist.
 */
export function spurFehler(label: string, model: string, fehler: unknown): void {
  console.warn(`${spurPraefix()} label=${label} model=${model} FEHLGESCHLAGEN: ${String(fehler).slice(0, 200)}`);
}

/** Abschlusszeile: was hat diese Nachricht insgesamt gekostet. */
export function spurAbschluss(): void {
  const s = speicher.getStore();
  if (!s) return;
  console.log(
    `[llm ${s.id}/${s.quelle}] fertig: ${s.verbraucht} Aufruf(e), Budget ${s.budget}` +
      (s.ueberzogen > 0 ? `, ${s.ueberzogen}x ueberzogen` : "") +
      `, ${Date.now() - s.gestartet}ms`,
  );
}
