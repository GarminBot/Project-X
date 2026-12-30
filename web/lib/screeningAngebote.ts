// RF-09 und RF-10 — die zwei Screenings, die von sich aus angeboten werden.
//
// ── WARUM PROAKTIV UND NICHT IM KONTEXT ────────────────────────────────────
//
// Beide Regeln sind ANGEBOTE mit einem Turnus, keine Lagebeurteilung. Ein
// Hinweis im Athletenkontext stuende dort jeden Tag, bis irgendetwas ihn
// entfernt — und es gibt nichts, was ihn entfernt: der Kontext wird bei jeder
// Nachricht neu gebaut und kennt keinen Zustand. Der Coach wuerde ihn also
// entweder taeglich wiederholen (Benachrichtigungsmuedigkeit, die Abschnitt
// 5.12 ausdruecklich vermeiden will) oder irgendwann uebergehen.
//
// Mit sent_notifications gibt es genau eine Nachricht pro Turnus-Fenster, und
// die Reservierung ist atomar ueber Invocations hinweg — dasselbe Muster wie
// bei der Schlaf-Korrektur.
//
// ── OHNE MODELLAUFRUF ──────────────────────────────────────────────────────
//
// Beide Texte stehen inhaltlich fest: der LEAF-Q ist ein bestimmter Fragebogen,
// und die Eisen-Begruendung ist eine Zahl aus einem Review. Da gibt es nichts
// zu formulieren, was ein Modell besser koennte — und ein Modellaufruf brauchte
// hier den vollen Athletenkontext fuer zwei Saetze.

import type { Level } from "./framework";
import type { Geschlecht } from "./geschlecht";
import { testLage, zyklusWochenSeit } from "./zyklus";

/**
 * Takt des LEAF-Q-Angebots in Wochen.
 *
 * RF-09 nennt 8-12 Wochen; 10 ist die Mitte. Ein fester Wert statt einer
 * Spanne, weil der Turnus aus dem Anmeldedatum gerechnet wird — mit einer
 * Spanne gaebe es keinen eindeutigen Schluessel, und derselbe Zeitraum koennte
 * je nach Auswertungstag in zwei Fenster fallen.
 */
export const LEAFQ_TAKT_WOCHEN = 10;

/**
 * Fruehestens nach so vielen Wochen das erste Mal.
 *
 * Nicht am ersten Tag: da laeuft das Kennenlernen, und ein Fragebogen ueber
 * Verdauung, Verletzungen und Zyklus als eine der ersten Nachrichten waere
 * distanzlos. Zwei Wochen halten den ersten Abstand bei 8 Wochen und damit im
 * von RF-09 genannten Band.
 */
export const LEAFQ_ERST_AB_WOCHEN = 2;

/**
 * Sportarten mit Ausdauerfokus — dort empfiehlt RF-10 halbjaehrlich statt
 * jaehrlich.
 *
 * Grund ist nicht die Sportart als solche, sondern der Eisenumsatz:
 * trainingsbedingte Haemolyse, Schweissverlust und der Hepcidin-Anstieg nach
 * langer Belastung treffen Ausdauersportarten staerker. Ski ist bewusst
 * DRAUSSEN: der Wert steht in diesem Projekt fuer Skisport allgemein, nicht
 * ausdruecklich fuer Langlauf, und aus einer mehrdeutigen Angabe einen
 * engeren Turnus abzuleiten waere geraten.
 */
/** RF-10: "einmal jaehrlich" — als Intervall ab Mitgliedschaft, nicht als Kalenderjahr. */
export const EISEN_INTERVALL_WOCHEN = 52;
/** RF-10: "bei Ausdauerfokus halbjaehrlich". */
export const EISEN_INTERVALL_AUSDAUER_WOCHEN = 26;

export const AUSDAUER_SPORTARTEN = new Set(["laufsport", "radsport", "mtb", "triathlon", "hyrox"]);

export type AngebotArt = "leafq" | "eisen";

export type ScreeningAngebot = {
  art: AngebotArt;
  /** Kind fuer sent_notifications. */
  kind: string;
  /** Turnus-Schluessel — pro Fenster genau einmal. */
  dedupKey: string;
  text: string;
};

export type ScreeningEingabe = {
  geschlecht: Geschlecht;
  /** Solange das Kennenlernen laeuft, kommt gar nichts. */
  introAbgeschlossen: boolean;
  memberSince: Date | null;
  /** Heutiges Datum in Ortszeit, ISO. */
  heute: string;
  level: Level;
  sport: string;
  zweitsportarten: string[];
  /** Er hat Tests bis zu einem Tag ausgeschlossen (lib/festeRegeln.ts testSperreAusRegel): dann steht diese Woche keiner an. */
  testAusgeschlossen?: boolean;
  /**
   * Liegt eine Einwilligung in die Zyklus-Erfassung vor
   * (athlete_profiles.cycleConsentAt)?
   *
   * RF-16 fuehrt in der Trigger-Spalte woertlich "Alle RF-Regeln" und verlangt
   * "nur opt-in, DSGVO Art. 9". Das Check-in fragt ausdruecklich nach dem
   * Zyklus — ohne Einwilligung darf es also gar nicht erst angeboten werden.
   * Die erste Fassung pruefte nur das Geschlecht, und das ist seit der
   * TDEE-Runde ein eigenes Feld fuer die Kalorienrechnung: eine Athletin kann
   * es gesetzt haben, ohne je in Zyklustracking eingewilligt zu haben.
   *
   * Der Eisen-Vorschlag braucht sie NICHT — Ferritin ist ein Blutwert, keine
   * Zyklusangabe.
   */
  zyklusEinwilligung: boolean;
};

// ── EINE UNTERDRUECKUNG, DIE ES BEWUSST NICHT GIBT ────────────────────────
//
// Naheliegend waere, den LEAF-Q auszusetzen, solange ein REDs-Verdachtsweg
// laeuft (RF-08) — es laeuft ja bereits ein Fachverweis. Zwei Gruende dagegen:
//
// 1. Fachlich falsch herum. Der LEAF-Q IST das Screening-Instrument fuer genau
//    diese Lage (Abschnitt 6.1). Wer im Verdachtsweg steht, ist der Athlet, bei
//    dem die Fragen am meisten hergeben — nicht der, dem man sie erspart.
//
// 2. Technisch waere es eine zweite Aufloesung. Der Verdacht ist nirgends
//    gespeichert; er entsteht in screenEnergieverfuegbarkeit aus zwoelf
//    Eingaben, die der Athletenkontext zusammentraegt. Ihn im proaktiven Lauf
//    nachzubauen hiesse, dieselbe Beurteilung ein zweites Mal zu rechnen — und
//    sobald die beiden auseinanderlaufen, widerspricht die App sich selbst.

// Die Wochen zaehlen wie der Zyklus (lib/zyklus.ts zyklusWochenSeit, Kalenderwochen
// seit dem 12.11.2026): der Eisen-Schluessel haengt an der Testwoche, und zaehlte er
// ab dem Wochentag der Registrierung, koennte er mitten in einer Testwoche wechseln —
// und das Angebot ginge zweimal hinaus. Bis dahin stand hier eine eigene Zaehlung.

/**
 * Die drei Bereiche des Check-ins.
 *
 * ── WARUM HIER UND NICHT "DER LEAF-Q" ──────────────────────────────────────
 *
 * RF-09 verweist auf ein benanntes, validiertes Instrument (Melin et al.).
 * Dessen Items stehen in KEINEM der beiden Dokumente — eine Volltextsuche nach
 * "LEAF" trifft nur Erwaehnungen. consult_framework kann sie also auch nicht
 * nachliefern, und sie hineinzukopieren ist eine Lizenzfrage, keine
 * Fleissarbeit.
 *
 * Die erste Fassung sagte der Athletin trotzdem "Es gibt einen Fragebogen
 * (LEAF-Q) ... magst du ihn durchgehen?" und wies den Coach an, ihn zu
 * "fuehren". Was tatsaechlich gefragt wurde, war damit freie Modellerfindung —
 * bei jeder Athletin anders, unter dem Namen eines validierten Instruments.
 * Das widerspricht dem Kernprinzip des Projekts: Trainingslogik ist nicht
 * Modellwissen.
 *
 * Deshalb: die drei DOMAENEN stehen hier fest (sie stammen aus der
 * Beschreibung des Instruments, nicht aus seinen Items), das Gespraech heisst
 * ehrlich Check-in, und der Bezug zum LEAF-Q wird als "angelehnt an" genannt
 * statt als Durchfuehrung behauptet.
 */
export const CHECKIN_BEREICHE = [
  "Verdauung — Beschwerden, Voellegefuehl, Unregelmaessigkeiten",
  "Verletzungen und Krankheitstage der letzten Wochen",
  "Zyklus — Regelmaessigkeit, Veraenderungen, Ausbleiben",
] as const;

const LEAFQ_TEXT =
  "Kurzer Check-in, den ich alle paar Wochen anbiete — angelehnt an den LEAF-Q, " +
  "einen Fragebogen aus der Sportmedizin. Es geht um drei Bereiche:\n" +
  CHECKIN_BEREICHE.map((b) => "• " + b).join("\n") +
  "\n\nZusammen zeigen die frueh, wenn die Energiezufuhr ueber laengere Zeit zu knapp " +
  "ist — der haeufigste Grund, warum Training irgendwann nicht mehr anschlaegt.\n\n" +
  "Magst du das durchgehen? Wir machen es hier im Gespraech, ein paar Fragen, " +
  "kein Punktwert und keine Diagnose — ich halte nur fest, was du sagst. " +
  "Wenn du gerade keine Lust hast: auch gut, ich frage in ein paar Wochen wieder.";

function eisenText(halbjaehrlich: boolean): string {
  return (
    "Diese Woche steht dein Leistungstest an — guter Moment fuer eine Sache, die sonst untergeht. " +
    "Lass bei Gelegenheit aerztlich Ferritin (deinen Eisenspeicher), Haemoglobin und CRP bestimmen. " +
    "Bei Athletinnen ist ein niedriger Eisenspeicher haeufig, und er kostet gemessen 3-4 % Ausdauerleistung — " +
    "das merkt man im Training als \"es geht einfach nicht vorwaerts\".\n\n" +
    (halbjaehrlich
      ? "Bei deinem Ausdauerpensum lohnt sich das etwa halbjaehrlich. "
      : "Einmal im Jahr reicht dafuer. ") +
    "Das ist kein Notfall und keine Diagnose, sondern eine Zahl, die man kennen sollte. " +
    "Was daraus folgt, entscheidet deine Aerztin — ich empfehle die Messung, keine Praeparate."
  );
}

/**
 * Was heute faellig ist. Leere Liste ist der Normalfall.
 *
 * Reine Funktion: sie reserviert nichts und verschickt nichts. Der Aufrufer
 * entscheidet, ob er zustellen kann, und haelt die Reservierung.
 */
export function pruefeScreeningAngebote(e: ScreeningEingabe): ScreeningAngebot[] {
  // RF-16: kein Ableiten aus einem fehlenden Wert. Beide Regeln sind
  // ausdruecklich Athletinnen-Regeln.
  if (e.geschlecht !== "w") return [];
  if (!e.introAbgeschlossen) return [];
  if (!e.memberSince) return [];

  const wochen = zyklusWochenSeit(e.memberSince, e.heute);
  const raus: ScreeningAngebot[] = [];

  // ── RF-09: LEAF-Q im Takt ────────────────────────────────────────────────
  if (e.zyklusEinwilligung && wochen >= LEAFQ_ERST_AB_WOCHEN) {
    const fenster = Math.floor(wochen / LEAFQ_TAKT_WOCHEN);
    raus.push({ art: "leafq", kind: "leafq", dedupKey: `leafq-${fenster}`, text: LEAFQ_TEXT });
  }

  // ── RF-10: Eisen am KPI-Zyklus ───────────────────────────────────────────
  //
  // Anker ist die Testwoche, wie in RF-10 verlangt ("im Rahmen des
  // KPI-Zyklus"). Das ist zugleich der Schutz gegen einen Hinweis am dritten
  // Tag: die erste Testwoche liegt je nach Level 8 oder 12 Wochen nach dem
  // Start. Und weil pro Jahr mehrere Testwochen liegen, kostet eine verpasste
  // Woche nicht den ganzen Turnus — der Schluessel bleibt offen, bis eine
  // davon trifft.
  //
  // ANKER IST testLage, NICHT zyklusLage().testwoche. Die zweite Groesse ist
  // die DELOAD-Woche (plan.ts rendert sie so), und seit der Entkopplung von
  // Test und Deload liegt der KPI-Test bei Amateur und Einsteiger woanders:
  // gegen den echten Code gerechnet fielen die beiden bei einem Amateur in 13
  // Ankern nur ZWEIMAL zusammen. Der Eroeffnungssatz "diese Woche steht dein
  // Leistungstest an" war damit fast immer falsch.
  const test = testLage(e.level, e.memberSince, e.heute);
  if (test.faellig && !e.testAusgeschlossen) {
    const ausdauer =
      AUSDAUER_SPORTARTEN.has(e.sport) || e.zweitsportarten.some((s) => AUSDAUER_SPORTARTEN.has(s));
    // SCHLUESSEL AUS DEM INTERVALL, NICHT AUS DEM KALENDER.
    //
    // Ein Jahres- bzw. Halbjahresschluessel aus dem Sendetag hat zwei Fehler:
    // faellt eine Testwoche ueber den Jahres- oder Halbjahreswechsel, wechselt
    // der Schluessel mitten im Faelligkeitsfenster und die Nachricht geht
    // zweimal raus; und "halbjaehrlich" wird zu "irgendwann in dieser
    // Kalenderhaelfte", was zwischen zwei Hinweisen bis zu ein paar Monate
    // Abstand oder fast keinen bedeuten kann. Ein Intervall ab Mitgliedschaft
    // ist beides nicht.
    const intervall = ausdauer ? EISEN_INTERVALL_AUSDAUER_WOCHEN : EISEN_INTERVALL_WOCHEN;
    const key = `eisen-${intervall}-${Math.floor(wochen / intervall)}`;
    raus.push({ art: "eisen", kind: "eisen", dedupKey: key, text: eisenText(ausdauer) });
  }

  // REIHENFOLGE = SELTENHEIT. Faellt beides in dieselbe Woche, geht das
  // Eisen-Angebot zuerst: es haengt an der Testwoche und kommt jaehrlich bzw.
  // halbjaehrlich, der LEAF-Q alle zehn Wochen. Wer den seltenen Termin
  // verpasst, wartet Monate; wer den haeufigen verpasst, wenige Wochen.
  const PRIO: Record<AngebotArt, number> = { eisen: 0, leafq: 1 };
  return raus.sort((a, b) => PRIO[a.art] - PRIO[b.art]);
}

/**
 * Darf in diesem Lauf ueberhaupt ein Angebot raus?
 *
 * Zwei Gruende dagegen, beide aus derselben Ueberlegung: ein Screening-Angebot
 * ist ohne jede Dringlichkeit und darf nie mit einer Nachricht konkurrieren,
 * die etwas ueber HEUTE sagt.
 *
 * ── DIE NACHTRUHE IST HIER KEIN RANDFALL ──────────────────────────────────
 *
 * Der Block hatte anfangs gar kein Zeittor, und er traf die Nacht nicht
 * gelegentlich, sondern systematisch: der Turnus-Schluessel wechselt zur
 * Ortsmitternacht, und der erste Tick danach ist zwangslaeufig "still
 * geblieben" — Morgengruss und Alarm haengen am Nachtschutz, die
 * Schlaf-Korrektur setzt einen bereits gesendeten Morgengruss voraus, und der
 * Naehrstoff-Hinweis kommt erst ab 18 Uhr. Das Angebot ging damit regelmaessig
 * gegen 00:0x raus.
 *
 * Als eigene Funktion, weil dieselbe Klasse Fehler hier schon einmal auftrat
 * (waehleAngebot) und weil sie sonst nur ueber den ganzen proaktiven Lauf
 * pruefbar waere.
 */
export function darfScreeningRaus(e: {
  /** Stunde in der Ortszeit des Athleten. */
  stunde: number;
  ruheAbStunde: number;
  ruheBisStunde: number;
  /** Ging in DIESEM Lauf schon eine ungefragte Nachricht raus? */
  schonGesendet: boolean;
  /**
   * Hat er heute Geburtstag (lib/geburtstag.ts)? Dann kein Fragebogen zu
   * Zyklus oder Eisenwerten — das Angebot hat keine Eile, sein Turnus-
   * Schluessel bleibt offen, und morgen kommt es wie sonst auch.
   */
  geburtstag: boolean;
}): { erlaubt: boolean; grund: string } {
  if (e.stunde >= e.ruheAbStunde || e.stunde < e.ruheBisStunde) {
    return { erlaubt: false, grund: "verschoben (Nachtruhe)" };
  }
  if (e.geburtstag) return { erlaubt: false, grund: "verschoben (Geburtstag)" };
  if (e.schonGesendet) return { erlaubt: false, grund: "verschoben (heute kam schon eine Nachricht)" };
  return { erlaubt: true, grund: "" };
}

/**
 * Waehlt das erste Angebot, dessen Turnus-Schluessel noch frei ist.
 *
 * ── WARUM DAS EINE EIGENE FUNKTION IST ────────────────────────────────────
 *
 * Die erste Fassung im proaktiven Lauf nahm blind faellig[0] und reservierte
 * nur diesen. Fallen beide Angebote in dieselbe Woche, haette die Reservierung
 * des ERSTEN das zweite mit blockiert — obwohl dessen eigener Schluessel noch
 * offen ist. Es waere in dieser Woche nie gesendet worden, und beim
 * Eisen-Angebot heisst "diese Woche verpasst" Monate.
 *
 * Der Fehler ist beim Schreiben des Tests aufgefallen, nicht beim Schreiben
 * des Codes. Als eigene Funktion ist er pruefbar, ohne den ganzen proaktiven
 * Lauf nachzubauen — `reserviere` ist im Betrieb claimNotification.
 */
export async function waehleAngebot(
  faellig: ScreeningAngebot[],
  reserviere: (kind: string, dedupKey: string) => Promise<boolean>,
): Promise<ScreeningAngebot | null> {
  for (const a of faellig) {
    if (await reserviere(a.kind, a.dedupKey)) return a;
  }
  return null;
}
