// Makrozyklus-Regeln, die im Code stehen muessen statt im Prompt:
// Test-/Deload-Woche (Abschnitt 1 + 3.2), Trainingslager (18) und der
// rueckwaerts geplante CTL-Zielpfad (10.3).
//
// ACHTUNG, DAMIT NIEMAND DEN KOPF FALSCH LIEST: von diesen dreien sind nur
// die ERSTEN BEIDEN angeschlossen. Der CTL-Zielpfad ist als Funktion fertig,
// hat aber keinen Aufrufer — ihm fehlt der Eingabewert `ctlZiel`, den §10.3
// aus Sportart, Distanz und Zielzeit schaetzen laesst. Die Begruendung und
// zwei latente Fehler stehen direkt an `ctlZielpfad`. Was heute davon wirkt,
// ist `rampUrteil` weiter unten: die Frage "baust du zu schnell auf?" laesst
// sich ohne Zieltrajektorie beantworten.
//
// WARUM NICHT NUR IM PROMPT: alle drei sind ZEITPUNKT-Entscheidungen. "Nach
// 2-3 Zyklen kommt eine Test- und Deload-Woche" ist als Satz leicht gesagt,
// aber sie findet nur statt, wenn jemand mitzaehlt. Genau das ist bisher
// nicht passiert: es gab im ganzen Code keine einzige Stelle, die eine
// Deload- oder Testwoche ausgeloest haette — das Konzept stand im Dokument
// und wurde nie ausgefuehrt.

import type { Level, Sport } from "./framework";
import { blockmodellAm, grundmodell, type BlockOption } from "./grundmodell";
import { shiftIsoDate, wochenMontag } from "./time";

// ── DER ZYKLUS ZAEHLT IN KALENDERWOCHEN (12.11.2026, Entscheid Fynn: "c") ─────
//
// Bis dahin begann jede Zykluswoche am Wochentag der Registrierung (bei Erich am
// Samstag). Seit der Plan in Kalenderwochen entsteht (lib/planFenster.ts), fiel
// eine Block-, Test- oder Entlastungswoche damit quer in zwei Wochenplanungen,
// und der Wochenvertrag las den Zyklus am Montag (planPruefKontext), der
// Coach-Kontext am heutigen Tag.
//
// Jetzt gilt fuer jeden Tag einer Kalenderwoche (Mo-So) die Zykluswoche, in der
// ihr DONNERSTAG liegt: die mit den meisten Tagen dieser Woche. So verschiebt sich
// jede Sonderwoche hoechstens um drei Tage, einmal, beim Wechsel. Gegen die
// Trainingsgrundlagen geprueft: der 3:1-Zyklus ist in Wochen definiert (Abschnitt 1,
// Ronnestad), der Rhythmus darf "zeitlich elastisch" sein (Abschnitt 5), die
// Entlastung kommt "nach 2-3 Zyklen", der Feldtest der Amateure alle 4-6 Wochen,
// der der Einsteiger "kalenderbasiert" (3.2). Am 12.11. an allen Konten
// nachgesehen: kein doppelter Test und kein verlaengerter Block durch den Wechsel.
//
// `wochenSeit` bleibt die Dauer seit dem Start (etwa "die ersten Wochen" der
// Kraftphase); was eine ZYKLUS-Woche ist, rechnet nur `zyklusWochenSeit`.

/** Der Tag, an dem sich die Zykluswoche einer Kalenderwoche entscheidet: ihr Donnerstag. */
export function zyklusStichtag(heute: string): string {
  return shiftIsoDate(wochenMontag(heute), 3);
}

/** Wievielte Zykluswoche seit dem Start (0-basiert), fuer alle Tage einer Kalenderwoche gleich. */
export function zyklusWochenSeit(memberSince: Date, heute: string): number {
  return wochenSeit(memberSince, zyklusStichtag(heute));
}

/**
 * Nach wie vielen 4-Wochen-Zyklen die DELOAD-Woche faellig ist.
 *
 * v4 praezisiert R-02 zu "Nach 2 Zyklen (Elite)" und sagt in Abschnitt 1, die
 * volle Deload-Woche sei "primaer fuer Elite mit vollem Laktat-Stufentest
 * relevant". Fuer Amateur bleibt es bei drei Zyklen — das Dokument nimmt ihm
 * die Deload-Woche NICHT weg, es entkoppelt nur den Test davon (siehe
 * testLage). Sie hier fuer alle auf zwei zu ziehen waere eine stille
 * Verhaltensaenderung fuer Bestandskonten, die das Dokument nicht verlangt.
 */
export const ZYKLEN_BIS_DELOAD: Record<Level, number> = {
  elite: 2,
  amateur: 3,
  einsteiger: 3,
};

/** Altname, damit bestehende Aufrufer nicht brechen. */
export const ZYKLEN_BIS_TESTWOCHE = ZYKLEN_BIS_DELOAD.amateur;

/**
 * Wie oft getestet wird — in Wochen, je Level (v4, Abschnitt 3.2).
 *
 * Muss mit KPI_FREQUENCY (lib/framework.ts) uebereinstimmen: dieser Text steht
 * in JEDER Nachricht im gecachten Prefix. Liefen beide auseinander, stuenden
 * zwei verschiedene Testfrequenzen im selben Kontext — und die im Prefix wuerde
 * nie hinterfragt.
 */
export const TEST_INTERVALL_WOCHEN: Record<Level, number> = {
  elite: 8,
  // "Alle 1-1,5 Zyklen (~4-6 Wochen)" — die Mitte.
  amateur: 5,
  einsteiger: 4,
};

export type ZyklusLage = {
  /** Wievielter 4-Wochen-Zyklus seit Beginn (1-basiert). */
  zyklus: number;
  /** Woche innerhalb des Zyklus, 1-4. */
  wocheImZyklus: number;
  /** Ist die laufende Woche die Test- und Deload-Woche (Abschnitt 1 / 3.2)? */
  testwoche: boolean;
  /** Wie viele Wochen noch bis zur naechsten Testwoche. 0 = jetzt. */
  wochenBisTestwoche: number;
};

/**
 * Wo im Makrozyklus steht der Athlet?
 *
 * Aus dem Anmeldedatum gerechnet, nicht aus einem Zaehler in der Datenbank —
 * dieselbe Entscheidung wie bei currentCycleWeek (lib/plan.ts) und aus
 * demselben Grund: `athlete_profiles.mesocycle_week` stand bei jedem Nutzer
 * dauerhaft auf 1, weil niemand sie fortschrieb. Ein aus einem Datum
 * abgeleiteter Wert kann nicht steckenbleiben.
 */
export function zyklusLage(memberSince: Date, heute: string, level: Level = "amateur"): ZyklusLage {
  const wochenSeitStart = zyklusWochenSeit(memberSince, heute);

  const zyklus = Math.floor(wochenSeitStart / 4) + 1;
  const wocheImZyklus = (wochenSeitStart % 4) + 1;

  // Die Deload-Woche liegt am ENDE der Periode — bei drei Zyklen also in
  // Woche 12, 24, 36 …, bei Elite (zwei Zyklen) in Woche 8, 16, 24 …
  const periode = (ZYKLEN_BIS_DELOAD[level] ?? 3) * 4;
  const positionInPeriode = wochenSeitStart % periode;
  const testwoche = positionInPeriode === periode - 1;
  const wochenBisTestwoche = testwoche ? 0 : periode - 1 - positionInPeriode;

  return { zyklus, wocheImZyklus, testwoche, wochenBisTestwoche };
}

export function wochenSeit(memberSince: Date, heute: string): number {
  const start = new Date(memberSince);
  const jetzt = new Date(`${heute}T12:00:00Z`);
  const wochen = Math.floor((jetzt.getTime() - start.getTime()) / (7 * 24 * 3600_000));
  return Number.isFinite(wochen) && wochen >= 0 ? wochen : 0;
}

export type TestLage = {
  /** Ist in dieser Woche ein Leistungstest faellig? */
  faellig: boolean;
  /** Wie viele Wochen noch. 0 = jetzt. */
  wochenBis: number;
  /** Braucht dieser Test die Entlastungswoche davor? */
  mitDeload: boolean;
  /** Kurzbeschreibung der Testart fuer den Prompt. */
  art: string;
};

/**
 * WANN getestet wird — seit v4 getrennt von der Deload-Woche (Abschnitt 3.2).
 *
 * Das Dokument korrigiert hier eine eigene Inkonsistenz: die generische
 * "alle 2-3 Zyklen"-Regel passte nicht zur level-differenzierten Testfrequenz
 * aus Abschnitt 3 (Amateur alle 4-6 Wochen ≈ 1 Zyklus, nicht 2-3). Die
 * Aufloesung ist, dass Test und Entlastung NICHT zwingend zusammengehoeren:
 * nur der Laktat-Stufentest braucht die Erholung davor, ein 20-30-Minuten-
 * Feldtest laesst sich mitten im Zyklus einschieben.
 *
 * Genau das war im Code die Luecke: zyklusLage kannte den Level gar nicht, ein
 * Amateur bekam den Test alle ZWOELF Wochen — waehrend derselbe Kontext ihm
 * ueber KPI_FREQUENCY "alle 4-6 Wochen" sagte.
 */
export function testLage(level: Level, memberSince: Date, heute: string, opts: { intervallWochen?: number } = {}): TestLage {
  const wochen = zyklusWochenSeit(memberSince, heute);

  if (level === "elite") {
    // Gekoppelt: der Test liegt IN der Deload-Woche.
    const z = zyklusLage(memberSince, heute, level);
    return {
      faellig: z.testwoche,
      wochenBis: z.wochenBisTestwoche,
      mitDeload: true,
      art: "Laktat-Stufentest in der Entlastungswoche",
    };
  }

  // Amateur und Einsteiger: eigener Takt, unabhaengig von der Deload-Woche. R-39 (Update
  // vom 11.11.2026): 4 Wochen bei schneller Entwicklung — waehrend der Fundamentphase
  // gibt der Aufrufer das mit (lib/fundament.ts testTaktFuer). "Richtung 6 Wochen bei
  // stabilen Werten" braucht den Tag des letzten Tests, den die App nicht kennt: der
  // Takt laeuft am Kalender, ein Wechsel ohne ihn verschoebe den Test sprunghaft.
  const intervall = opts.intervallWochen ?? TEST_INTERVALL_WOCHEN[level] ?? 5;
  const position = wochen % intervall;
  const faellig = position === intervall - 1;
  return {
    faellig,
    wochenBis: faellig ? 0 : intervall - 1 - position,
    mitDeload: false,
    art:
      level === "einsteiger"
        ? "Kurzer Standardtest, kalenderbasiert alle 4 Wochen"
        : "20-30-Minuten-Feldtest, eingeschoben statt der regulaeren Einheit dieses Tages",
  };
}

/**
 * 3.2: der sportartspezifische Test, der in der Testwoche PFLICHT ist —
 * "keine optionale Empfehlung".
 *
 * Die Zuordnung stammt Zeile fuer Zeile aus der Tabelle in 3.2. Wo das
 * Dokument zwei Varianten nennt (mit und ohne Laktatmessgeraet), steht die
 * zugaengliche zuerst und die praezisere als Zusatz: die App weiss nicht, ob
 * der Athlet ein Messgeraet hat, und ein Testbefehl, den er nicht ausfuehren
 * kann, waere schlechter als gar keiner.
 */
export function testBefehl(sport: Sport, level: Level): string {
  const laktatZusatz =
    level === "elite" || level === "amateur"
      ? " Mit Laktatmessgeraet stattdessen ein submaximaler 4-5-Stufen-Stufentest (je 4-5 Min pro Stufe) — der liefert LT1 UND LT2 statt nur einen Wert und ermuedet weniger."
      : "";

  switch (sport) {
    case "laufsport":
      return `20-30-Minuten-Zeitfahren als Feldtest (Daniels/VDOT-kompatibel).${laktatZusatz}`;
    case "radsport":
      return `Rampentest (stufenweise Steigerung bis Abbruch) statt des klassischen 20-Minuten-FTP-Tests — zeiteffizienter und leichter durchzuhalten.${laktatZusatz}`;
    case "mtb":
      return `Rampentest wie im Strassenradsport, ZUSAETZLICH der Segment-Trend auf einer bekannten Strecke — ein reiner Rampentest bildet Renn-Gelaende nicht ab.${laktatZusatz}`;
    case "triathlon":
      return `Alle drei Disziplinen GETRENNT testen, nie kombiniert: Schwimmen per CSS-Test (2x400 m oder 2x200 m Zeitfahren), Rad per Rampentest, Laufen per 20-30-Minuten-Zeitfahren. Die Disziplinen haben unabhaengige limitierende Faktoren.${laktatZusatz}`;
    case "hyrox":
      // 16.5.4 (R-63): die Testbatterie gehoert in die Deload-Woche, unter
      // identischen Bedingungen — sonst sind die Zahlen nicht vergleichbar.
      return "Testbatterie: 5RM-Grunduebungen plus Stations-Zeittests (100 Wall Balls, Sled Push auf Zeit) unter IDENTISCHEN Bedingungen wie beim Ausgangstest (gleiche Tageszeit, Reihenfolge, Aufwaermroutine), dazu eine 1-km-Laufreferenz.";
    case "fitness":
      return "Standardisierter Kraft-Retest (dieselben Uebungen, dieselbe Ausfuehrung wie beim letzten Mal) plus eine Ausdauer-Referenz ueber eine feste Distanz.";
    case "fussball":
      return "Yo-Yo Intermittent Recovery Test oder ein 20-30-Minuten-Zeitfahren als aerobe Referenz, plus Sprint- und Beweglichkeitscheck.";
    case "mx":
    case "ski":
      return "Aerobe Referenz ueber eine feste Strecke (20-30 Minuten) plus ein standardisierter Kraft-/Stabilitaets-Retest.";
    default:
      return "20-30-Minuten-Zeitfahren als aerobe Referenz auf einer festen Strecke.";
  }
}

export type LagerLage =
  | { aktiv: false; kommend: { name: string; von: string; bis: string } | null; abklingwoche: boolean }
  | { aktiv: true; name: string; von: string; bis: string; tagImLager: number; tageGesamt: number };

/**
 * 18.2: laeuft gerade ein Trainingslager, steht eines an, oder ist gerade die
 * Abklingwoche danach?
 *
 * Die Abklingwoche ist ausdruecklicher Teil der Regel ("keine sofortige
 * Rueckkehr zum alten Volumen") und genau die Stelle, an der ein Athlet ohne
 * Steuerung in die Ueberlastung laeuft: nach zwei Wochen mit +40 % Volumen
 * fuehlt er sich stark und macht direkt weiter.
 */
export function lagerLage(
  eintraege: { name: string; date: string; endDate: string | null; kind: string }[],
  heute: string,
): LagerLage {
  const lager = eintraege.filter((e) => e.kind === "trainingslager");

  for (const l of lager) {
    const bis = l.endDate ?? l.date;
    if (l.date <= heute && heute <= bis) {
      const tag = Math.round(
        (new Date(`${heute}T00:00:00Z`).getTime() - new Date(`${l.date}T00:00:00Z`).getTime()) / 86_400_000,
      );
      const gesamt = Math.round(
        (new Date(`${bis}T00:00:00Z`).getTime() - new Date(`${l.date}T00:00:00Z`).getTime()) / 86_400_000,
      );
      return { aktiv: true, name: l.name, von: l.date, bis, tagImLager: tag + 1, tageGesamt: gesamt + 1 };
    }
  }

  // Abklingwoche: das Lager endete innerhalb der letzten 7 Tage.
  const vorWoche = shiftIsoDate(heute, -7);
  const abklingwoche = lager.some((l) => {
    const bis = l.endDate ?? l.date;
    return bis >= vorWoche && bis < heute;
  });

  const kommend = lager
    .filter((l) => l.date > heute)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((l) => ({ name: l.name, von: l.date, bis: l.endDate ?? l.date }))[0];

  return { aktiv: false, kommend: kommend ?? null, abklingwoche };
}

/**
 * 10.3: der rueckwaerts vom Renndatum geplante CTL-Zielpfad.
 *
 * Statt "steigere das Volumen um 10 % pro Woche und schau, wo du landest"
 * rechnet das Dokument von hinten: welche Fitness soll am Wettkampftag stehen,
 * und welcher Aufbau pro Woche fuehrt dorthin?
 *
 * Die Ramp-Rate ist die Kontrollgroesse. 3-5 CTL-Punkte pro Woche gelten als
 * nachhaltig, ueber 7 steigt das Verletzungsrisiko deutlich — deshalb wird ein
 * zu steiler Pfad nicht stillschweigend gerechnet, sondern ausdruecklich als
 * unrealistisch gemeldet. Ein Zielwert, der nur auf dem Papier funktioniert,
 * waere schlimmer als keiner.
 */
export const CTL_RAMP_NACHHALTIG = 5;
export const CTL_RAMP_MAX = 7;

/**
 * Baut er zu schnell auf? (R-05)
 *
 * Die eine Haelfte von R-04/R-05, die OHNE eine Zieltrajektorie beantwortbar
 * ist: die Ramp Rate liegt laengst vor (lib/trainingLoad.ts, im Coach-Kontext
 * als "Ramp X/Woche"), das Ziel-CTL nicht. Bis `ctlZielpfad` einen Eingabewert
 * hat (siehe Modulkopf), ist das hier die einzige Stelle, an der die beiden
 * Konstanten ueberhaupt wirken — vorher standen sie ungenutzt herum.
 *
 * Gibt `null` im Normalfall zurueck, damit der Satz nur dann Tokens kostet,
 * wenn er etwas zu sagen hat.
 */
export function rampUrteil(rampRate: number | null | undefined): string | null {
  if (rampRate == null || !Number.isFinite(rampRate) || rampRate <= CTL_RAMP_NACHHALTIG) return null;
  const wert = Math.round(rampRate * 10) / 10;
  if (rampRate <= CTL_RAMP_MAX) {
    return (
      `Der Fitness-Aufbau laeuft mit ${wert} Punkten pro Woche am oberen Rand des Nachhaltigen ` +
      `(bis ${CTL_RAMP_NACHHALTIG} gilt als unauffaellig, ab ${CTL_RAMP_MAX} steigt das Verletzungsrisiko deutlich) — ` +
      `Erholungswerte eng im Blick behalten, nicht zusaetzlich aufbauen.`
    );
  }
  return (
    `Der Fitness-Aufbau laeuft mit ${wert} Punkten pro Woche ueber der Sicherheitsgrenze von ${CTL_RAMP_MAX}. ` +
    `Diese Woche NICHT weiter steigern; die naechste planmaessige Zyklus-Woche als Entlastungswoche fuehren (R-05).`
  );
}

/**
 * Rueckwaerts geplanter CTL-Zielpfad (10.3 / R-04).
 *
 * ── NICHT ANGESCHLOSSEN, UND ZWAR ABSICHTLICH ─────────────────────────────
 * Diese Funktion hat repo-weit keinen Aufrufer. Ihr fehlt nicht der erste
 * Parameter — CTL wird laufend berechnet und steht im Coach-Kontext — sondern
 * `ctlZiel`. Den laesst §10.3 Punkt 1 aus Sportart, Distanz und Zielzeit
 * SCHAETZEN ("grobe Richtwerte aus Erfahrungswerten ... keine exakte
 * Wissenschaft"), und eine solche Tabelle gibt es im Code nicht. Sie zu
 * erfinden hiesse, die Volumenplanung mit einer ausgedachten Zahl zu steuern.
 *
 * Anschliessen, sobald ein Athlet ein Ausdauer-A-Ziel mit echtem Datum hat —
 * dann ueber ein Feld, das der Coach im Gespraech schaetzt und laut §10.3
 * ausdruecklich ALS Schaetzung benennt. Vorher nicht.
 *
 * ZWEI FEHLER, DIE BEIM ANSCHLIESSEN SOFORT ZUSCHLAGEN WUERDEN:
 *  1. `Math.max(1, Math.floor(tage / 7) - 2)` liefert bei 8 bis 20 Tagen eine
 *     "Aufbauwoche", die vollstaendig im Taper liegt (R-08). Der Guard muesste
 *     `tage <= 21` sein, oder dort `machbar: false` mit dem Hinweis, dass der
 *     Taper bereits laeuft.
 *  2. R-04 nennt als Konfliktgrenze die +10-%-Progressionsregel, geprueft wird
 *     hier eine ABSOLUTE Grenze von 7 CTL-Punkten. Bei CTL 30 sind +10 % drei
 *     Punkte, bei CTL 70 sieben — fuer einen Athleten mit niedrigem CTL ist die
 *     absolute Grenze also mehr als doppelt so lasch wie die Regel. Richtig
 *     waere `Math.min(CTL_RAMP_MAX, ctlHeute * 0.10)`.
 */
export function ctlZielpfad(
  ctlHeute: number,
  ctlZiel: number,
  heute: string,
  renntag: string,
): { wochen: number; proWoche: number; machbar: boolean; hinweis: string } | null {
  const tage = Math.round(
    (new Date(`${renntag}T00:00:00Z`).getTime() - new Date(`${heute}T00:00:00Z`).getTime()) / 86_400_000,
  );
  if (tage <= 7) return null;

  // Die letzten zwei Wochen sind Taper — dort steigt die Fitness nicht mehr,
  // sie wird nur noch frisch gemacht (Abschnitt 7). Der Aufbau muss also
  // vorher fertig sein, sonst rechnet der Pfad mit Wochen, die es nicht gibt.
  const aufbauWochen = Math.max(1, Math.floor(tage / 7) - 2);
  const proWoche = Math.round(((ctlZiel - ctlHeute) / aufbauWochen) * 10) / 10;

  if (proWoche <= 0) {
    return {
      wochen: aufbauWochen,
      proWoche,
      machbar: true,
      hinweis: `Die Zielfitness ist bereits erreicht — bis zum Wettkampf geht es ums Halten und Frischwerden, nicht ums Aufbauen.`,
    };
  }
  const machbar = proWoche <= CTL_RAMP_MAX;
  return {
    wochen: aufbauWochen,
    proWoche,
    machbar,
    hinweis: machbar
      ? `${aufbauWochen} Aufbauwochen bis zum Taper, dafuer ${proWoche} CTL-Punkte pro Woche` +
        (proWoche > CTL_RAMP_NACHHALTIG ? " — das ist am oberen Rand, die Erholungswerte eng im Blick behalten." : ".")
      : `Der Zielwert braeuchte ${proWoche} CTL-Punkte pro Woche. Ueber ${CTL_RAMP_MAX} steigt das Verletzungsrisiko deutlich — entweder das Ziel senken oder ehrlich sagen, dass die Zeit nicht reicht.`,
  };
}

// Woche 1 des 3:1-Modells ist die HIT-BLOCKWOCHE (bis 5 harte Einheiten,
// siehe Abschnitt 1 des Referenzdokuments). Genau dort landete bisher JEDER
// neu registrierte Athlet an seinem ersten Tag: `weeks = 0` -> Woche 1.
//
// Das ist trainingswissenschaftlich falsch herum. Ein Block setzt eine
// bestehende aerobe Basis voraus; Abschnitt 11 (Return to Training) verlangt
// nach jeder Pause ausdrücklich erst Volumen, dann Intensität — und ein
// unbekannter neuer Athlet ist der Grenzfall davon. Praktisch bekam ein
// Einsteiger als allerersten Plan Mo/Mi/Fr HIT plus zwei Krafttage
// vorgeschlagen, bevor der Coach ihn überhaupt kannte.
//
// Deshalb beginnt die Rotation beim Offset der ERSTEN LIT-Woche: die drei
// Grundlagenwochen kommen zuerst, der HIT-Block ab Woche 4 der Mitgliedschaft.
// Betrifft nur den Formel-Fallback — sobald der Coach einen individuellen Plan
// erstellt hat, gilt ohnehin dessen eigene Phase (resolveCurrentPhase).
const FIRST_CYCLE_WEEK_OFFSET = 1; // 0 = HIT-Block, 1 = erste LIT-Woche

export function derivedMesocycleWeek(memberSince: Date, today: string): 1 | 2 | 3 | 4 {
  // Dieselbe Zaehlung wie zyklusLage: Kalenderwochen, entschieden am Donnerstag.
  const safe = zyklusWochenSeit(memberSince, today);
  return (((safe + FIRST_CYCLE_WEEK_OFFSET) % 4) + 1) as 1 | 2 | 3 | 4;
}

/**
 * Traegt diese Woche den harten Block?
 *
 * Dieselbe Definition wie in lib/planner.ts (isBlockWeek) — dort war sie die
 * einzige Quelle, und coach.ts konnte sie nicht lesen, ohne einen Import-Zyklus
 * ueber plan.ts zu bauen. Jetzt steht sie einmal hier.
 */
export function istBlockwoche(
  memberSince: Date,
  heute: string,
  level: Level,
  sport: Sport | string | null | undefined,
  /**
   * Die vereinbarte Blockphase von Rad/MTB (lib/grundmodell.ts wirksameBlockOption), sonst null.
   * Pflicht wie die Sportart: ein Aufrufer ohne sie laese eine Woche der Blockphase anders.
   */
  blockOption: BlockOption | null,
): boolean {
  if (level === "einsteiger") return false;
  // Laufen, Triathlon, Langlauf, Rad und MTB planen kontinuierlich (lib/grundmodell.ts): keine Blockwoche,
  // der 3:1-Rhythmus regelt dort nur Umfang, Entlastung und Test — ausser Rad/MTB in einer
  // vereinbarten Blockphase. Die Sportart ist Pflicht, damit kein Aufrufer die Woche anders liest
  // als die anderen.
  if (!blockmodellAm(sport, heute, blockOption)) return false;
  // ── EINE DELOADWOCHE IST NIE EINE BLOCKWOCHE ────────────────────────────
  //
  // Die 1-4-Rotation und der Deload-Zaehler haben denselben Anker, aber einen
  // Versatz von einer Woche — und weil die Deload-Periode (12 bzw. 8 Wochen)
  // ein Vielfaches von 4 ist, faellt die Deloadwoche IMMER auf denselben
  // Rotationsschritt: ausgerechnet auf Woche 1, den HIT-Block. Numerisch
  // reproduziert fuer Amateur wie Elite.
  //
  // Der Kontext enthielt dadurch gleichzeitig "DELOADWOCHE — Volumen um
  // 30-35 % senken, Intensitaet nur kurz antippen" und, ueber diese Funktion,
  // "Kontingent harte Einheiten: 3 in dieser Woche". Das ist keine
  // Anzeigefrage, sondern eine gerechnete Trainingsvorgabe.
  //
  // Bewusst NUR hier repariert und NICHT ueber eine Vereinheitlichung der
  // beiden Zaehler: die haette Deload- und Testtermine lebender Konten um eine
  // Woche verschoben — samt dem daran gekoppelten Laktat-Stufentest, den der
  // Kontext als PFLICHT-Einheit ausgibt und gegen den es keinen Taper- oder
  // Wettkampf-Guard gibt. Ein Pflichttest, der ungeprueft in eine Rennwoche
  // rutscht, waere teurer als der Widerspruch, den er behebt.
  if (zyklusLage(memberSince, heute, level).testwoche) return false;
  return blockZyklusWoche(memberSince, heute, sport, blockOption) === 1;
}

/**
 * Die Woche im Blockzyklus fuer die Kalenderwoche von `heute`: 1 ist die Blockwoche, 2 bis 4 die
 * Grundlagenwochen. Fuer die Sportarten mit eigenem Zyklus die Rotation seit der Anmeldung
 * (derivedMesocycleWeek). Rad und MTB zaehlen in einer vereinbarten Blockphase ab deren Beginn:
 * die erste Woche der Phase ist die Blockwoche, danach drei Grundlagenwochen, wie im Blockmodell
 * der Studien mit trainierten Radfahrern. An der Rotation seit der Anmeldung haette eine Phase von
 * vier Wochen ihre Blockwoche nur zufaellig am Anfang und in jedem dritten Zyklus gar nicht: dort
 * liegt die Entlastungswoche auf Woche 1. Die Entlastungswoche bleibt die des Zyklus (istBlockwoche
 * oben); dass sie nicht auf den Beginn der Phase faellt, prueft das Werkzeug beim Vereinbaren.
 */
export function blockZyklusWoche(
  memberSince: Date,
  heute: string,
  sport: Sport | string | null | undefined,
  blockOption: BlockOption | null | undefined,
): 1 | 2 | 3 | 4 {
  if (blockOption?.ab && grundmodell(sport) === "kontinuierlich" && blockmodellAm(sport, heute, blockOption)) {
    const wochen = Math.round((Date.parse(wochenMontag(heute)) - Date.parse(wochenMontag(blockOption.ab))) / (7 * 86_400_000));
    if (wochen >= 0) return ((wochen % 4) + 1) as 1 | 2 | 3 | 4;
  }
  return derivedMesocycleWeek(memberSince, heute);
}

/**
 * Die Wochen einer Blockphase, die Blockwochen sind (Montage) — und die, die als Entlastungswoche
 * des Zyklus keine sein koennen. Fuer die Rueckmeldung des Werkzeugs: der Athlet soll beim
 * Vereinbaren wissen, wann die harten Wochen kommen.
 */
export function blockwochenDerPhase(
  memberSince: Date,
  level: Level,
  sport: Sport | string | null | undefined,
  blockOption: BlockOption,
): { blockwochen: string[]; entlastung: string[] } {
  const blockwochen: string[] = [];
  const entlastung: string[] = [];
  // Ohne Beginn zaehlt die Rotation seit der Anmeldung; das Werkzeug speichert immer einen.
  if (!blockOption.ab) return { blockwochen, entlastung };
  for (let montag = wochenMontag(blockOption.ab); montag <= blockOption.bis; montag = shiftIsoDate(montag, 7)) {
    if (blockZyklusWoche(memberSince, montag, sport, blockOption) !== 1) continue;
    if (zyklusLage(memberSince, montag, level).testwoche) entlastung.push(montag);
    else blockwochen.push(montag);
  }
  return { blockwochen, entlastung };
}
