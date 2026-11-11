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
//
// ── EINE STANDARD-ZEILE IST KEINE PLANUNG (24.10.2026) ──────────────────────
// Vom 25.08. bis 24.10. hat dieser Lauf keinen einzigen Tag angehaengt. Die
// Saat des Standardplans (Phase 1, lib/plan.ts) fuellte jeden leeren Tag im
// Fenster, sobald jemand den Plan las — und der Pflegelauf liest ihn selbst,
// direkt vor dem Rollen (app/api/cron/plan-review/route.ts). Fuer die Regel
// "angehaengt wird nur, was keine Zeile hat" war das Ende damit immer voll.
// Gemessen am 24.10. bei allen zehn Konten: so viele Standard-Tage am Ende,
// wie der letzte Neuaufbau Tage her war (hoechstens sieben). Die Vorschau der
// zweiten Woche war nach und nach der allgemeine Rhythmus statt des Coachs.
//
// Seither zaehlt hier nur, was der Coach geplant oder der Athlet vereinbart
// hat. Jeder andere Tag im Fenster ist frei, ob leer oder mit Saat, und wird
// geplant; eine Saat-Zeile wird dabei ueberschrieben (setPlannedWorkout
// aendert dieselbe Zeile und setzt die Herkunft auf "coach"). Die Saat selbst
// laeuft in einen Plan des Coachs gar nicht mehr — diese Regel holt nach, was
// bis dahin gesaet war, und faengt ab, was je wieder hineinkommt.
import { shiftIsoDate } from "./time";

/** Tage 1-7 sind der genaue Teil, 8-14 die grobe Vorschau. */
export const GENAUE_TAGE = 7;
export const FENSTER_TAGE = 14;

export type RollTage = {
  /**
   * Tage ohne Planung des Coachs — zu erzeugen: am Ende des Fensters (leer
   * oder nur Saat) und Saat-Zeilen davor. Nach Datum, hoechstens `max`.
   */
  anhaengen: string[];
  /**
   * Die Tage aus `anhaengen`, die schon im genauen Teil liegen (heute bis
   * heute+6) — ausfuehrlich zu erzeugen statt grob. Im Regelbetrieb leer:
   * dorthin rutscht das Ende nur, wenn der Lauf mehrere Tage ausgefallen ist.
   * Ein Ein-Satz-Tag dort waere ein Tag, aus dem die Uhr-Struktur entsteht,
   * ohne dass eine Struktur dasteht.
   */
  genau: string[];
  /** Der Tag, der neu ins genaue Fenster rueckt — ausfuehrlich zu erzeugen. */
  ausbauen: string | null;
  /** Warum nichts zu tun ist (nur gesetzt, wenn beides leer bleibt). */
  grund?: string;
};

export type RollEingabe = {
  today: string;
  /**
   * Alle geplanten Tage mit ihrem Zustand. `herkunft` wie in
   * planned_workouts: "standard" ist Saat, alles andere (auch fehlend) gilt
   * als Planung des Coachs.
   */
  vorhanden: { date: string; pinned: boolean; herkunft?: string | null }[];
  /**
   * Hat der Coach einen Plan gebaut? Dasselbe Merkmal wie Grenze 4 der Saat
   * (lib/plan.ts, saeeStandardplan): die Phase aus dem letzten gelungenen
   * Neuaufbau. `false` heisst Standardplan — dann rollt nichts. Fehlt der
   * Wert, gilt ja (die reine Rechnung ohne Profil).
   */
  planVomCoach?: boolean;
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
  /**
   * Darf der Neuaufbau ueberhaupt laufen (darfProaktiv "plan")?
   *
   * EINE ABSAGE BELEGT DEN PLATZ NICHT (27.10.2026). Vorher fragte erst
   * regeneratePlanFromFullContext — da war der eine Platz dieses Laufs schon
   * vergeben. Die Absage stempelt keinen Versuch, das Konto stand beim
   * naechsten Lauf wieder vorn (die Reihe sortiert nach dem aeltesten
   * Versuch), und so belegte ein Konto mit abgelaufener Probezeit den Platz
   * in JEDEM Lauf: Christof (Ueberlastung), Alain und Noe warteten dahinter,
   * und jeder Lauf meldete fehler=1. Eine abgelaufene Probezeit ist kein
   * Fehler, sondern ein Zustand.
   */
  neuaufbauErlaubt: boolean;
  /** Wie viele vollstaendige Neuaufbauten dieser Lauf schon gemacht hat. */
  bereitsNeuAufgebaut: number;
  /** MAX_REGENERATIONS_PER_RUN der Route. */
  maxProLauf: number;
}): LaufAktion {
  // Der Neuaufbau ersetzt den GESAMTEN Zeitraum ab heute — danach ist das
  // Fenster voll und ein Rollversuch faende nichts zu tun. Deshalb entweder
  // oder, nie beides.
  return e.neuaufbauFaellig && e.neuaufbauErlaubt && e.bereitsNeuAufgebaut < e.maxProLauf ? "neuaufbau" : "rollen";
}

/**
 * Wird nach einem Neuaufbau-VERSUCH trotzdem gerollt?
 *
 * Bis zum 11.11.2026 kehrte die Route in jedem Neuaufbau-Zweig zurueck — auch im
 * gescheiterten. Scheiterte der Neuaufbau wiederholt (Anbieter weg, abgeschnittenes
 * JSON), versuchte ihn jeder der drei Laeufe am Tag neu und rollte nie: der Plan
 * schrumpfte taeglich um einen Tag (Audit 10.11.2026, R-2).
 *
 *   gelungen / im Hintergrund angestossen  -> nein: das Fenster ist (gleich) voll
 *   ausgesetzt (Probezeit, Notbremse)      -> nein: das Rollen bekaeme dieselbe Absage
 *   gescheitert                            -> ja, wenn der Lauf noch Zeit hat. Ein
 *                                             Rollvorgang, den der Zeitdeckel
 *                                             abschneidet, liesse seine Tages-
 *                                             reservierung liegen.
 */
export function nachNeuaufbauRollen(e: { ok: boolean; batchLaeuft?: boolean; ausgesetzt?: boolean; zeitImBudget: boolean }): boolean {
  if (e.ok || e.batchLaeuft || e.ausgesetzt) return false;
  return e.zeitImBudget;
}

export function bestimmeRollTage(e: RollEingabe): RollTage {
  const max = e.maxAnhaengen ?? 3;
  const belegt = new Set(e.vorhanden.map((w) => w.date));
  const gepinnt = new Set(e.vorhanden.filter((w) => w.pinned).map((w) => w.date));
  // Was der Coach geplant oder der Athlet vereinbart hat. Eine Saat-Zeile
  // ("standard") zaehlt nicht — siehe Kopf der Datei.
  const vomCoach = new Set(e.vorhanden.filter((w) => w.pinned || w.herkunft !== "standard").map((w) => w.date));

  // ── 0. KEIN PLAN DES COACHS: NICHTS TUN ─────────────────────────────────
  // Der erste Neuaufbau steht aus, oder der Athlet hat auf /plan "Zurueck zum
  // Standardplan" gewaehlt. Beides ist nicht Sache dieses Laufs. Vorher baute
  // er auch dann jede Nacht heute+6 aus und machte aus dem gewaehlten
  // Standardplan Tag fuer Tag wieder einen des Coachs.
  if (e.planVomCoach === false) {
    return {
      anhaengen: [],
      genau: [],
      ausbauen: null,
      grund: "Kein Plan des Coachs (Standardplan) — das ist Sache des Neuaufbaus, nicht des Rollens.",
    };
  }

  // ── 1. Jeder Tag im Fenster ohne Planung des Coachs ─────────────────────
  // Am Ende der neue Tag, dazu jede Luecke davor — leer oder nur Saat.
  //
  // Bis zum 24.10.2026 hiess es hier "bewusst nur am Ende: eine Luecke MITTEN
  // im Fenster ist ein kaputter Plan, den repariert der Neuaufbau". Das hielt,
  // solange die Saat jede solche Luecke sofort zudeckte. Seit sie nicht mehr in
  // einen Plan des Coachs laeuft, bliebe die Luecke leer: Tag fuer Tag nach
  // vorn, ohne Ausbau, ohne Uhr-Einheit, bis die Abdeckung unter
  // PLAN_MIN_COVERAGE_DAYS faellt und ein voller Neuaufbau einen einzelnen Tag
  // flickt. Belegt im Review: ein Neuaufbau ueber 12 Tage, dessen fixer
  // Skelett-Termin auf heute+13 steht (normalisierePlan Regel 2 gilt fuer das
  // ganze Fenster), liess heute+12 so acht Naechte offen. Ein bewusst freier
  // Tag ist dagegen nie eine Luecke, sondern eine Ruhetag-Zeile ("clear" im
  // Chat, und seit dem 24.10. auch der geraeumte Tag eines "move").
  //
  // Nur INNERHALB des Fensters: Zeilen dahinter (Wochenskelett mit "Social
  // Ride jeden Mittwoch" bis Mitte September) zaehlen nicht — am 18.08. hatte
  // genau das den Horizont komplett blockiert.
  const frei: string[] = [];
  for (let i = 0; i < FENSTER_TAGE; i++) {
    const tag = shiftIsoDate(e.today, i);
    if (!vomCoach.has(tag)) frei.push(tag);
  }
  // Von vorn nach hinten, damit der Plan des Coachs lueckenlos waechst: der
  // Deckel schneidet das Hintere ab, und das kommt am naechsten Tag dran.
  const angehaengt = frei.slice(0, max);
  const genauBis = shiftIsoDate(e.today, GENAUE_TAGE - 1);

  // ── 2. Der Tag, der ins genaue Fenster rueckt ───────────────────────────
  // Immer heute+6, also der letzte Tag des genauen Teils. Bewusst nicht
  // "der Tag, der gestern noch grob war": das waere ein Zustand, den niemand
  // speichert und der nach einem Neustart falsch waere. Ein Tag sechs Tage im
  // Voraus neu auszuformulieren ist billig (~250 Tokens) und immer richtig.
  const kandidat = genauBis;
  const ausbauen =
    // Nicht anfassen, was vereinbart wurde (R-35-Skelett und Chat-Absprachen)
    // und nichts, was gar nicht existiert — dann ist es ein Anhaenge-Fall,
    // genauso wie ein Tag, der schon im Auftrag steht.
    gepinnt.has(kandidat) || !belegt.has(kandidat) || angehaengt.includes(kandidat) ? null : kandidat;

  const ergebnis: RollTage = {
    anhaengen: angehaengt,
    genau: angehaengt.filter((d) => d <= genauBis),
    ausbauen,
  };
  if (ergebnis.anhaengen.length === 0 && !ergebnis.ausbauen) {
    ergebnis.grund = gepinnt.has(kandidat)
      ? `Tag ${kandidat} ist mit dem Athleten vereinbart, und das Fenster ist voll — nichts zu rollen.`
      : "Das Fenster ist voll und der genaue Teil vollstaendig — nichts zu rollen.";
  }
  return ergebnis;
}
