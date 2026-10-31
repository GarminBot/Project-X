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
 * Frueher stand hier fest 2 — "der normale Vollausbau: eine Werkzeug-Runde
 * plus der Abschluss-Aufruf" — mit dem ausdruecklichen Zusatz, die Zahl sei
 * eine MESSLATTE und duerfe nicht STILL angehoben werden.
 *
 * Sie wird hier nicht still angehoben, sondern nach einer Messung. Was die
 * Chat-Schleife tatsaechlich anlegen kann:
 *
 *   COACH_TOOL_RUNDEN (Vorgabe 3)   Werkzeug-Runden
 * + 1                               Reserve (frueher die Extrarunde im Kennenlernen —
 *                                   das laeuft seit AUFTRAG-ONBOARDING auf /einrichten)
 * + 1                               Nachfassen bei zugesagter Planaenderung
 * + 1                               Abschluss ODER Rueckfall
 * = 6
 *
 * Zwei Folgen hatte die alte Zahl. In der ENTWICKLUNG wirft budgetPruefen
 * beim dritten Aufruf — jedes Gespraech mit zwei Werkzeug-Runden (erst
 * manage_memory 'list', dann loeschen; erst nachsehen, dann den Plan
 * aendern) starb dort mit "Da ist bei mir gerade etwas schiefgelaufen".
 * Genau die Ketten, die ermoeglicht wurden, waren lokal nicht testbar. In
 * PRODUKTION lief es zwar (notwendig=true), aber `ueberzogen` war im
 * Normalbetrieb dauerhaft ungleich null — die Messlatte mass sich selbst
 * kaputt.
 *
 * Abgeleitet aus derselben Umgebungsvariable wie die Schleife, damit beide
 * nicht auseinanderlaufen koennen.
 */
export const CALL_BUDGET = Number(process.env.COACH_TOOL_RUNDEN || "3") + 3;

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
  /**
   * Wann Vercel diese Function HART beendet (epoch ms), falls bekannt.
   *
   * Ein harter Abbruch umgeht jedes catch und jedes finally: es kommt keine
   * Antwort, keine Fehlermeldung und keine Spur — genau die Fehlerklasse, an
   * der die Plan-Erstellung dreimal gestorben ist. Wer diesen Zeitpunkt kennt,
   * kann vorher selbst abbrechen und wenigstens sagen, was los war.
   */
  budgetEndetUm?: number;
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
  opts: { quelle: SpurQuelle; userId?: string; budget?: number; id?: string; budgetMs?: number },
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
    budgetEndetUm: opts.budgetMs ? Date.now() + opts.budgetMs : undefined,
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

// ── ZEITBUDGET ──────────────────────────────────────────────────────────────

/**
 * Zeitbudget der Messenger-Webhooks in ms.
 *
 * MUSS UNTER `maxDuration` in app/api/telegram/webhook/route.ts und
 * app/api/whatsapp/webhook/route.ts liegen (beide 120 s). Dort steht die Zahl
 * als Literal, weil Next.js sie statisch lesen muss — ein Re-Export bricht den
 * Build. Diese Konstante ist also bewusst eine Dopplung; laeuft sie
 * auseinander, wird die Frist ungenau, aber nichts stuerzt ab.
 *
 * WARUM 110 UND NICHT 60: fristMs teilt die Restzeit durch die offenen
 * Aufrufe. Bei 60 s ergab das (60_000 − 8_000) / 2 ≈ 25 s je Aufruf — und
 * erfolgreiche Aufrufe brauchen gemessen 17.3–24.9 s. Die Frist lag damit
 * mitten in der normalen Antwortdauer, 15 von 25 Aufrufen liefen in den
 * Abbruch.
 *
 * VON 110 AUF 280 (22.08.2026) — derselbe Fehler eine Stufe hoeher. Am
 * 19.08. brachen bei einem Konto 15 Chat-Aufrufe in 16 Minuten ab, und zwar
 * bei 24'273 bis 25'232 ms: das ist keine haengende Anfrage, das ist
 * (110_000 − verbraucht − 8_000) / 2. Der Zug hatte zu diesem Zeitpunkt
 * bereits rund 52 s verbraucht, und der Rest reichte nicht mehr fuer einen
 * Aufruf, der im p90 bei 24'892 ms liegt.
 *
 * 280 s passen, weil der Webhook die 200 SOFORT zurueckgibt und die Arbeit
 * in after() laeuft (app/api/telegram/webhook/route.ts) — Telegram wartet
 * also nicht, und maxDuration ist dort auf 300 s angehoben. Damit bekommt
 * jeder Aufruf die vollen OPENROUTER_FRIST_MS, denn fristMs nimmt das
 * Minimum aus beidem: die Obergrenze ist wieder die bewusst gesetzte
 * Modellfrist statt einer Rechenfolge.
 */
export const MESSENGER_BUDGET_MS = 280_000;

/**
 * Was zwischen dem letzten Modell-Token und dem harten Abbruch noch passieren
 * muss: Antwort persistieren, Spur schreiben, Revalidierung, Rueckgabe.
 * Grosszuegig gewaehlt — an dieser Stelle zu knapp zu rechnen kostet die
 * ganze Antwort, zu grosszuegig nur ein paar Sekunden Denkzeit.
 */
export const FRIST_RESERVE_MS = 8_000;

/** Unter dieser Restzeit wird gar nicht erst angefangen. */
export const FRIST_MINIMUM_MS = 5_000;

export class ZeitbudgetErschoepft extends Error {
  restMs: number;
  constructor(restMs: number) {
    super(`Zeitbudget erschoepft: nur noch ${Math.max(0, restMs)} ms bis zum harten Abbruch.`);
    this.name = "ZeitbudgetErschoepft";
    this.restMs = restMs;
  }
}

/**
 * Wie lange dieser eine Aufruf dauern darf.
 *
 * WARUM NICHT EINFACH DIE KONSTANTE: die alte feste Frist von 20 s stammte aus
 * einer Messung mit einer kleinen Testanfrage (3.4-6 s). Echte Chat-Requests
 * tragen ein Vielfaches davon, und in Produktion liefen erfolgreiche Aufrufe
 * bei 19'064 / 18'957 / 19'562 ms durch — eine halbe Sekunde unter dem
 * Abbruch. Die Frist schnitt also Aufrufe ab, die durchgelaufen waeren: 10 von
 * 38 Chat-Aufrufen landeten deshalb auf dem Rueckfall.
 *
 * WARUM GETEILT WIRD: ein Chat-Zug macht zwei Aufrufe (Werkzeug-Runde plus
 * Abschluss), und der ZWEITE erzeugt die sichtbare Antwort. Duerfte der erste
 * das ganze Budget aufbrauchen, bliebe fuer die eigentliche Antwort nichts.
 * Der Anteil ergibt sich aus dem noch offenen Call-Budget und ist damit
 * selbstregelnd: der letzte erlaubte Aufruf bekommt den ganzen Rest.
 */
export function fristMs(basis: number): number {
  const s = speicher.getStore();
  if (!s?.budgetEndetUm) return basis;
  const rest = s.budgetEndetUm - Date.now() - FRIST_RESERVE_MS;
  if (rest < FRIST_MINIMUM_MS) throw new ZeitbudgetErschoepft(rest);
  // `verbraucht` ist zu diesem Zeitpunkt bereits fuer DIESEN Aufruf erhoeht,
  // deshalb das +1: beim letzten erlaubten Aufruf ergibt das 1, also den
  // gesamten Rest.
  //
  // GEDECKELT AUF ZWEI, und das ist die Stelle, an der das erhoehte
  // CALL_BUDGET sonst Schaden anrichtet: ohne Deckel bekaeme der erste
  // Aufruf nur noch rest/6. Nachgemessen bei MESSENGER_BUDGET_MS sind das
  // 17'000 ms — unter den weiter oben dokumentierten 17.3-24.9 s echter
  // Antwortdauer, der erste Aufruf fiele also regelmaessig in den Abbruch.
  //
  // Zwei ist die realistische Zahl gleichzeitig offener Aufrufe: dieser und
  // der Abschluss. Fuer das alte Budget von 2 aendert der Deckel nichts
  // (2-1+1 = 2, 2-2+1 = 1) — er begrenzt nur die Obergrenze.
  const offeneAufrufe = Math.min(2, Math.max(1, s.budget - s.verbraucht + 1));
  return Math.min(basis, Math.max(FRIST_MINIMUM_MS, Math.floor(rest / offeneAufrufe)));
}

/**
 * Was `fristMs` einem Aufruf gaebe, der JETZT startete — ohne ihn zu zaehlen.
 * Ohne Zeitbudget unbegrenzt; 0 heisst, er finge gar nicht mehr an.
 *
 * Fuer die Frage VOR einem Aufruf, ob es sich lohnt anzufangen: ein Aufruf mit
 * zu kurzer Frist kostet und bricht ab, statt im naechsten Lauf durchzugehen.
 */
export function fristVorschau(): number {
  try {
    return fristMs(Number.POSITIVE_INFINITY);
  } catch (err) {
    if (err instanceof ZeitbudgetErschoepft) return 0;
    throw err;
  }
}
