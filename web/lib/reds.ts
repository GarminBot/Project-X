// Energieverfuegbarkeits-Screening — Abschnitt 6.1/6.2 des Referenzdokuments.
//
// ── WARUM IN CODE ──────────────────────────────────────────────────────────
// Dieselbe Begruendung wie bei lib/overload.ts. 6.1 sagt im ersten Satz:
// "Kein Einzelsignal reicht – die App soll Muster ueber Zeit, nicht
// Einzelwerte, flaggen." Ein Modell, das 60 Tage Rohwerte im Kontext sieht,
// leitet so ein Muster nicht zuverlaessig selbst her. Bisher stand Abschnitt 6
// ausschliesslich als Prosa im System-Prompt.
//
// ── WAS DAS MODUL NICHT IST ────────────────────────────────────────────────
// Eine Diagnose. 6.2 woertlich: "Die App diagnostiziert nicht – sie flaggt
// Muster und empfiehlt bei wiederholten/kombinierten Signalen die Ruecksprache
// mit Ernaehrungsberatung/Sportmedizin." Es gibt hier keine Kalorienvorgabe und
// keine Ableitung aus dem Koerpergewicht.
//
// ── ZWEI DOMAENEN, NICHT NUR ZWEI SIGNALE ──────────────────────────────────
// 6.3 nennt das kombinierte Muster woertlich "Kalorien + Schlaf + stagnierende
// Leistung" — also nicht "irgendwelche zwei". Form und aerobe Oekonomie sind im
// Aufbaublock gemeinsam erhoeht: Ermuedung senkt den EF und drueckt die Form,
// und renderEfTrend nennt als Ursache eines fallenden Trends selbst "Meist
// Ermuedung, Hitze oder ein Infekt". Zwei korrelierte Trainingssignale sind
// kein Muster, sondern ein Wert, zweimal gemessen.
//
// Ohne diese Bedingung bekaeme ein plankonform trainierender Athlet eine
// Progressionspause plus die Empfehlung, eine Ernaehrungsberatung aufzusuchen —
// OHNE einen einzigen Ernaehrungs- oder Schlafdatenpunkt. Fuer eine Person mit
// Essstoerungs-Vorgeschichte ist eine unaufgeforderte, datenlose Zuweisung in
// diese Versorgung genau der Schaden, den Abschnitt 9.3 benennt.
//
// ── EHRLICHKEIT BEI DATENLUECKEN IST DER KERN ──────────────────────────────
// Ein Signal ohne Datengrundlage meldet NIE "unauffaellig", sondern "nicht
// beurteilbar". Und ist GAR NICHTS beurteilbar, ist das ein eigener Zustand im
// level-Feld — nicht bloss eine Zeile im Render-Text. Der Grund steht in der
// Projektgeschichte: overload.hasData loest genau dieses Problem ueber ein
// Nebenfeld, und dieses Feld wertet bis heute kein Aufrufer aus.

import { istTaper, type TaperPhase } from "./framework";
import type { ZyklusMarker } from "./zyklusMarker";

// ── Schwellen ──────────────────────────────────────────────────────────────

/**
 * 6.1 Zeile 1: "> 2 Wochen". 14 ist nicht ">".
 *
 * Die Form-Reihe im Athletenkontext ist genau dafuer auf 28 Tage verbreitert
 * worden (lib/coach.ts, LAST_FENSTER_TAGE) — vorher waren es acht Werte, und
 * dieses Signal waere dauerhaft unbeurteilbar geblieben.
 */
export const TSB_FENSTER_TAGE = 15;

/**
 * OPERATIONALISIERUNG, verankert statt frei gewaehlt.
 *
 * 6.1 sagt "TSB bleibt negativ", nennt aber keine Tiefe. gating.ts tsbAlsScore
 * setzt fuer den Aufbau `if (tsb >= -10) return 100` und kommentiert "erst
 * deutlich unter -25 wird es ueberhaupt relevant". Diese Kalibrierung ist
 * bereits gegen 16.1/16.2 begruendet; ein Gesundheits-Flag darf nicht frueher
 * greifen als der Punkt, ab dem die eigene Trainability-Skala die Form
 * ueberhaupt beachtet.
 */
export const TSB_MEDIAN_BODEN = -25;

/**
 * OPERATIONALISIERUNG: ab wie vielen bekannten Trainingstagen die Form ueber
 * den Athleten etwas aussagt statt ueber den Kaltstart des Banister-Modells.
 *
 * CTL hat eine Zeitkonstante von 42 Tagen und startet bei null. Zehn Tage sind
 * die Untergrenze, ab der die Reihe ueberhaupt von der Trainingshistorie
 * getragen wird — darunter meldet das Signal ehrlich, dass es nichts weiss.
 */
const TSB_MIN_TRAININGSTAGE = 10;

/** Dieselbe Toleranz wie gating.ts TSB_STABIL_SCHWELLE — keine zweite Zahl. */
const TSB_STABIL = 2;

/** "reduziert ODER konstant" = die Last ist nicht gestiegen. 5 % Luft. */
const LAST_KONSTANT_TOLERANZ = 1.05;

/** 6.1 Zeile 2: "> 3-4 Wochen". 21 ist die untere Lesart von "3", nicht von "3-4". */
export const LEISTUNG_MIN_SPANNE_TAGE = 28;

/**
 * OPERATIONALISIERUNG. execution.ts beschreibt -3 % ausdruecklich als
 * RAUSCHGRENZE ("Wetter, Untergrund, Tagesform"). Fuer einen
 * Fortschrittshinweis ist das richtig; fuer ein Gesundheits-Flag, dessen
 * Fehlalarm eine Nachfrage nach dem Essverhalten ausloest, muss es deutlich
 * darueber liegen.
 */
export const EF_ABNAHME_PCT = -5;

/**
 * Mindestanteil der EF-Reihe mit Garmin-Detail.
 *
 * `lockereEinheit` haengt an garminDetail.trainingseffektAnaerob; fehlt es,
 * gilt jede Einheit ausser Titel-Treffern als locker. Dann mischt die Reihe
 * Intervalle und Grundlage, und ein verschobener Trainingsmix senkt den EF,
 * ohne dass die Oekonomie schlechter geworden waere — ein Fehlalarm aus einer
 * Datenluecke.
 */
export const EF_MIN_DETAIL_ANTEIL = 0.5;

/** 6.1 Zeile 4: "mehrere Tage/Woche wiederholt". */
export const ZUFUHR_FENSTER_TAGE = 7;
/** OPERATIONALISIERUNG (Ehrlichkeitsschwelle): unter 5 erfassten Tagen kein Urteil. */
export const ZUFUHR_MIN_ERFASSTE_TAGE = 5;
/** OPERATIONALISIERUNG von "mehrere ... wiederholt". */
export const ZUFUHR_DEFIZIT_TAGE = 3;
/**
 * OPERATIONALISIERUNG, und zwar eine EIGENE.
 *
 * decision.ts benutzt dieselbe Zahl, dort aber gegen einen ZEITANTEILIG
 * skalierten Bedarf und gegen die gespeicherten nutritionTargets. Hier steht
 * sie gegen einen VOLLSTAENDIGEN, abgeschlossenen Tag und gegen die untere
 * Grenze der gerechneten Bedarfsspanne. Zwei verschiedene Nenner — die Zahl ist
 * nicht uebernommen, sie ist zufaellig gleich.
 */
export const ZUFUHR_ANTEIL = 0.75;

/** 6.3 Zeile 2: "X Naechte in Folge unter deinem Schnitt". */
export const SCHLAF_NAECHTE_IN_FOLGE = 3;
/**
 * Magnitude aus einer bestehenden Projekt-Konstante statt einer neuen Zahl:
 * overload.ts SLEEP_SHORTFALL_HOURS = 1.5, dort gegen ein festes 8-h-Ziel.
 * Hier gegen die INDIVIDUELLE Baseline — 6.3 sagt "unter deinem Schnitt".
 *
 * Ein ABSTAND statt eines blossen Unterschreitens ist bewusst konservativer:
 * die Haelfte aller Naechte liegt naturgemaess unter dem eigenen Mittel.
 */
export const SCHLAF_ABSTAND_H = 1.5;
/** Wie overload.ts: 60 Tage, OHNE die geprueften Naechte selbst. */
const SCHLAF_BASELINE_TAGE = 60;

// ── Typen ──────────────────────────────────────────────────────────────────

/** Ein Tag der Energiebilanz. Neuester Tag zuerst (wie getHealthMetrics). */
export type RedsTag = {
  date: string;
  /** Erfasste Kalorien des Tages. null = nichts erfasst. */
  zufuhrKcal: number | null;
  /**
   * UNTERE Grenze der gerechneten Bedarfsspanne.
   *
   * Nicht die Mitte: 6.5 verlangt ausdruecklich eine Spanne statt einer exakten
   * Zahl ("keine Scheingenauigkeit"), und berechneTdee liefert sie. Bei 3000
   * kcal Mitte liegt die Spanne bei etwa 2700-3300 — welches Ende man nimmt,
   * verschiebt die Flag-Grenze um rund 225 kcal. Fuer ein Screening, das
   * niemanden ueberanschuldigen darf, ist das konservative Ende richtig.
   *
   * null = fuer diesen Tag nicht rechenbar. KEIN Rueckfall auf die
   * gespeicherten nutritionTargets: dort steht moeglicherweise eine reine
   * Modellschaetzung. Eine Schaetzung als Referenz eines Gesundheits-Screenings
   * ist genau der Fehlertyp, gegen den 6.5 geschrieben wurde.
   */
  bedarfUntergrenzeKcal: number | null;
  /** Nur fuer den Detail-Text. */
  bedarfMitteKcal?: number | null;
  /**
   * Der Tag traegt eine externe Tagesbilanz (Cronometer ueber Apple Health).
   * Sie ist auf Tagesende datiert, spiegelt aber nur den Stand des letzten
   * iPhone-Exports — ohne Beleg fuer einen Eingang NACH Tagesende ist der Wert
   * unvollstaendig, nicht niedrig.
   */
  externeTagesbilanz?: boolean;
  /** Ob fuer diesen Tag ein Export nach Tagesende belegt ist. */
  exportNachTagesende?: boolean;
};

export type RedsSignalKey =
  | "tsb-nicht-erholt"
  | "leistung-sinkt"
  | "zufuhr-unter-bedarf"
  | "schlaf-unter-norm"
  /**
   * Ausbleibende Menstruation — nur bei ausdruecklicher Einwilligung.
   *
   * ── WARUM DIESES SIGNAL UEBERHAUPT EXISTIERT ─────────────────────────────
   *
   * Abschnitt 6 zitiert den IOC-Konsens (Mountjoy et al.) und LEAF-Q — "Low
   * Energy Availability in FEMALES Questionnaire". Beide stellen die
   * Menstruationsfunktion ins Zentrum: eine ausbleibende Periode ist das
   * kanonische Zeichen niedriger Energieverfuegbarkeit. Das Dokument nennt
   * unter 6.1 ausdruecklich den "Hormonhaushalt" als betroffenes System.
   *
   * ── UND WARUM NUR DIESES ─────────────────────────────────────────────────
   *
   * Zyklusbasierte PERIODISIERUNG (Training nach Zyklusphase) steht NICHT im
   * Referenzdokument, und die Studienlage dazu ist umstritten. Sie hier
   * abzuleiten waere Modellwissen — genau die Grenze, die dieses Projekt
   * bewusst zieht. Erhoben wird deshalb ein Signal, nicht eine Trainingsregel.
   */
  | "zyklus-ausbleibend";

export type RedsSignal = {
  key: RedsSignalKey;
  /** "training" oder "energie" — entscheidet ueber die Verknuepfung. */
  domaene: "training" | "energie";
  label: string;
  /** Liegen genug Daten vor, um ueberhaupt zu urteilen? */
  beurteilbar: boolean;
  /** Nur sinnvoll, wenn beurteilbar. */
  active: boolean;
  /** Das Muster zieht sich ueber mehr als ein Fenster (6.2: "wiederholt"). */
  wiederholt: boolean;
  /** Was gemessen wurde — oder warum nicht. */
  detail: string;
  /**
   * Kann der Coach diese Luecke schliessen, indem er den Athleten etwas fragt?
   *
   * Trennt "frag ihn nach Geburtsjahr und Koerpergroesse" von "es gibt noch zu
   * wenige vergleichbare Einheiten". Nur der erste Fall gehoert in einen Block,
   * der bei JEDER Nachricht mitgeht — der zweite loest sich von selbst, sobald
   * genug trainiert wurde, und kostet bis dahin nur Tokens.
   */
  handlungsbedarf?: boolean;
};

export type RedsVerdict = {
  /**
   * VIER Zustaende, und "unbekannt" ist der wichtigste.
   *
   * Er unterscheidet "geprueft, nichts gefunden" von "es gibt nichts zu
   * pruefen". Ohne ihn muesste jeder Konsument das Nebenfeld beurteilbar
   * auswerten — und genau das tut bei overload.hasData bis heute niemand.
   */
  level: "unbekannt" | "unauffaellig" | "hinweis" | "verdacht";
  signals: RedsSignal[];
  aktiveSignale: number;
  beurteilbareSignale: number;
  /**
   * 6.2: bei bestaetigtem Verdacht wird die automatische Volumensteigerung
   * pausiert. Heisst bewusst "pausiert", nicht "gesperrt" — durchgesetzt wird
   * es ueber eine Obergrenze im Prompt und drei Meldungen, nicht in den
   * Schreibfunktionen. Siehe die Begruendung an pruefeProgressionspause.
   */
  progressionPausiert: boolean;
  /** 6.2: "bei wiederholten ODER kombinierten Signalen". */
  fachverweis: boolean;
  /** Was der Coach tun soll. Leer bei unauffaellig/unbekannt. */
  action: string;
  /** Fuer die Ernaehrungs-Bedingung in 6.4 (erkenneFlaschenhals). */
  ernaehrung: "auffaellig" | "unauffaellig" | "unbekannt";
  /** Eine Zeile ueber die Datenlage — auch und gerade wenn nichts geht. */
  datenlage: string;
};

export type RedsEingabe = {
  /** Chronologisch, letzter Eintrag = heute (wie bei detectOverload). */
  tsbSeries: number[];
  /** Trainingsminuten je Tag, Schluessel ISO-Datum. */
  belastungProTag: Map<string, number>;
  today: string;
  /** Neuester Tag zuerst. */
  schlafTage: { date: string; sleepHours: number | null }[];
  /** Neuester Tag zuerst, Tag 0 = heute. */
  tage: RedsTag[];
  oekonomie: {
    richtung: "steigend" | "stabil" | "fallend";
    aenderungPct: number;
    anzahl: number;
    vonDatum: string;
    bisDatum: string;
  } | null;
  /** Anteil der EF-Reihe mit Garmin-Detail, 0..1. */
  efDetailAnteil: number;
  /** Plan-Adhaerenz 0..1, null wenn zu wenige bewertete Tage. */
  adhaerenz: number | null;
  /** Zahl der bewerteten Plantage — unter 6 ist "konsistent" keine Aussage. */
  bewerteteTage: number;
  /** Deload-, Test-, Lager- oder Taperwoche: dort ist die Form kein Signal. */
  geplanteReduktion: { aktiv: boolean; grund: string };
  taperPhase?: TaperPhase;
  /** Welche Stammdaten fuer den Bedarf fehlen (aus berechneTdee). */
  bedarfFehlt: string[];
  /**
   * Zyklus-Eintraege, neuester Tag zuerst — NUR bei Einwilligung befuellt.
   *
   * Leer heisst deshalb ausdruecklich NICHT "keine Periode", sondern "wir
   * wissen nichts". Das Signal urteilt entsprechend nur, wenn ueberhaupt
   * etwas da ist (siehe signalZyklus).
   */
  zyklusTage?: { date: string; fluss: string | null }[];
  /**
   * Zyklus-Kategorien der Athletin aus Apple Health (lib/zyklusMarker.ts):
   * Schwangerschaft, Stillzeit und hormonelle Verhuetung machen die
   * Menstruation als Energie-Signal unbrauchbar; seltene Perioden sind das
   * Signal selbst, als eigener Eintrag der Athletin.
   */
  zyklusMarker?: ZyklusMarker | null;
};

// ── Hilfen ─────────────────────────────────────────────────────────────────

function median(werte: number[]): number | null {
  if (werte.length === 0) return null;
  const s = [...werte].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function mittel(werte: number[]): number | null {
  if (werte.length === 0) return null;
  return werte.reduce((a, b) => a + b, 0) / werte.length;
}

function tagVersatz(iso: string, tage: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

function tageZwischen(von: string, bis: string): number {
  return Math.round((new Date(`${bis}T00:00:00Z`).getTime() - new Date(`${von}T00:00:00Z`).getTime()) / 86_400_000);
}

/** Summe der Trainingsminuten von `vonTagen` bis `bisTagen` vor dem Stichtag. */
function summeMinuten(karte: Map<string, number>, today: string, vonTagen: number, bisTagen: number): number {
  let s = 0;
  for (let i = vonTagen; i <= bisTagen; i++) s += karte.get(tagVersatz(today, -i)) ?? 0;
  return s;
}

// ── Signal 1: Form kommt nicht zurueck ─────────────────────────────────────

function signalTsb(e: RedsEingabe): RedsSignal {
  const basis = {
    key: "tsb-nicht-erholt" as const,
    domaene: "training" as const,
    label: "Form erholt sich nicht, obwohl die Last nicht gestiegen ist",
    wiederholt: false,
  };

  // Eine geplante Reduktion macht das Signal UNBEURTEILBAR, nicht bloss
  // inaktiv: in einer Deloadwoche ist eine negative Form bei reduzierter Last
  // der Sollzustand, nicht ein unauffaelliger Befund.
  if (e.geplanteReduktion.aktiv) {
    return { ...basis, beurteilbar: false, active: false, detail: e.geplanteReduktion.grund };
  }
  if (e.taperPhase && istTaper(e.taperPhase)) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      detail: "Taper — dort ist die Form der Steuerwert, nicht ein Gesundheitssignal (7.2/16.1).",
    };
  }
  if (e.tsbSeries.length < TSB_FENSTER_TAGE) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      detail: `Form-Verlauf reicht nur ${e.tsbSeries.length} von ${TSB_FENSTER_TAGE} Tagen zurueck.`,
    };
  }

  // EINE VOLLE REIHE IST NOCH KEINE DATENGRUNDLAGE.
  //
  // computeLoadSeries liefert auch fuer eine leere Lastkarte eine vollstaendige
  // Reihe — 28 Tage mit TSB 0. Ohne diese Pruefung meldete das Signal fuer
  // einen Athleten, der noch nie trainiert hat, "beurteilbar, unauffaellig".
  // Das ist genau die Unehrlichkeit, gegen die das ganze Modul geschrieben ist,
  // und sie ist beim Test gegen den echten Kontext aufgefallen, nicht beim
  // Nachdenken.
  //
  // OPERATIONALISIERUNG: CTL hat eine Zeitkonstante von 42 Tagen. Unter etwa
  // zwei Wochen Trainingstagen ist der Wert vom Kaltstart dominiert und sagt
  // ueber den Athleten nichts. Bewusst "Tage mit Belastung IRGENDWANN", nicht
  // "in den letzten 14 Tagen": zwei ausgesetzte Wochen sind der Extremfall von
  // "reduzierter Last" und muessen beurteilbar bleiben.
  const trainingstage = e.belastungProTag.size;
  if (trainingstage < TSB_MIN_TRAININGSTAGE) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      detail: `Nur ${trainingstage} Trainingstage bekannt — die Form ist damit vom Kaltstart bestimmt, nicht vom Athleten.`,
    };
  }

  const f = e.tsbSeries.slice(-TSB_FENSTER_TAGE);
  const lastWoche = summeMinuten(e.belastungProTag, e.today, 0, 6);
  const vorwoche = summeMinuten(e.belastungProTag, e.today, 7, 13);

  // "bleibt negativ" wird als Richtung gelesen, nicht als Absolutwert.
  //
  // Ein Athlet, dessen Form ueber 15 Tage von -40 auf -5 steigt, erfuellt 6.1
  // Zeile 1 dem Wortlaut nach ("bleibt negativ"), ist aber der Musterfall einer
  // laufenden Erholung. Genau dieser Fehler steckte einmal in overload.ts
  // (`tail.every(v => v < 0)`) und ist dort als solcher dokumentiert und
  // entfernt worden.
  const erholtSichNicht = f[f.length - 1] <= f[0] + TSB_STABIL;
  const med = median(f) ?? 0;
  const tiefGenug = med < TSB_MEDIAN_BODEN;
  // Math.max(vorwoche, 1) statt `vorwoche > 0`: zwei komplett ausgesetzte
  // Wochen sind der EXTREMFALL von "reduziert", nicht die Ausnahme.
  const lastNichtGestiegen = lastWoche <= Math.max(vorwoche, 1) * LAST_KONSTANT_TOLERANZ;

  const active = erholtSichNicht && tiefGenug && lastNichtGestiegen;
  return {
    ...basis,
    beurteilbar: true,
    active,
    // "letzte 7 Tage" statt "Wochenlast": das Fenster rollt bewusst mit der
    // Formreihe mit, ist aber keine Kalenderwoche — und "Woche" heisst beim
    // Coach seit dem 07.11.2026 Montag bis Sonntag (wochenMontag, lib/time.ts).
    detail: active
      ? `Form-Median ${med.toFixed(0)} ueber ${TSB_FENSTER_TAGE} Tage, Endwert ${f[f.length - 1]} statt ${f[0]} zu Beginn, ` +
        `Last der letzten 7 Tage ${Math.round(lastWoche)} Min statt ${Math.round(vorwoche)} Min in den 7 Tagen davor.`
      : `Form-Median ${med.toFixed(0)}, Endwert ${f[f.length - 1]} (Beginn ${f[0]}), ` +
        `Last der letzten 7 Tage ${Math.round(lastWoche)} Min gegen ${Math.round(vorwoche)} Min in den 7 Tagen davor — kein Muster.`,
  };
}

// ── Signal 2: aerobe Oekonomie sinkt trotz eingehaltenem Plan ──────────────

function signalLeistung(e: RedsEingabe, adhaerenzSchwelle: number): RedsSignal {
  const basis = {
    key: "leistung-sinkt" as const,
    domaene: "training" as const,
    label: "Aerobe Oekonomie sinkt trotz eingehaltenem Plan",
    wiederholt: false,
  };

  if (e.oekonomie == null) {
    return { ...basis, beurteilbar: false, active: false, detail: "Zu wenige vergleichbare lockere Einheiten." };
  }
  if (e.efDetailAnteil < EF_MIN_DETAIL_ANTEIL) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      detail:
        `Nur ${Math.round(e.efDetailAnteil * 100)} % der Einheiten haben ein Garmin-Detail — ohne das gilt jede ` +
        `Einheit als locker, und der Trend bildet den Trainingsmix ab statt der Oekonomie.`,
    };
  }
  if (e.adhaerenz == null || e.bewerteteTage < 6) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      detail: `Zu wenige bewertete Plantage (${e.bewerteteTage}) — "trotz konsistentem Training" ist damit keine Aussage.`,
    };
  }

  const spanne = tageZwischen(e.oekonomie.vonDatum, e.oekonomie.bisDatum);
  if (spanne < LEISTUNG_MIN_SPANNE_TAGE) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      detail: `Der Verlauf deckt nur ${spanne} von ${LEISTUNG_MIN_SPANNE_TAGE} Tagen ab.`,
    };
  }

  const active =
    e.oekonomie.richtung === "fallend" && e.oekonomie.aenderungPct <= EF_ABNAHME_PCT && e.adhaerenz >= adhaerenzSchwelle;

  return {
    ...basis,
    beurteilbar: true,
    active,
    detail: active
      ? `Oekonomie ${e.oekonomie.aenderungPct} % ueber ${spanne} Tage bei ${Math.round(e.adhaerenz * 100)} % Plan-Adhaerenz.`
      : `Oekonomie ${e.oekonomie.aenderungPct} % ueber ${spanne} Tage, Adhaerenz ${Math.round(e.adhaerenz * 100)} % — kein Muster.`,
  };
}

// ── Signal 3: geloggte Zufuhr unter Bedarf ─────────────────────────────────

function zaehleDefizit(tage: RedsTag[]): { erfasst: number; defizit: number; unvollstaendig: number } {
  let erfasst = 0;
  let defizit = 0;
  let unvollstaendig = 0;
  for (const t of tage) {
    if (t.zufuhrKcal == null || t.bedarfUntergrenzeKcal == null) continue;
    // Eine Cronometer-Zeile ohne Beleg fuer einen Export NACH Tagesende ist
    // unvollstaendig, nicht niedrig — dieselbe Pruefung wie in lib/nutrition.ts.
    if (t.externeTagesbilanz && !t.exportNachTagesende) {
      unvollstaendig++;
      continue;
    }
    erfasst++;
    if (t.zufuhrKcal < t.bedarfUntergrenzeKcal * ZUFUHR_ANTEIL) defizit++;
  }
  return { erfasst, defizit, unvollstaendig };
}

function signalZufuhr(e: RedsEingabe): RedsSignal {
  const basis = {
    key: "zufuhr-unter-bedarf" as const,
    domaene: "energie" as const,
    label: "Geloggte Zufuhr unter Bedarf",
  };

  // HEUTE FAELLT RAUS. tage[0] ist der laufende Tag; zum Auswertungszeitpunkt
  // ist er fast nie fertig gegessen und waere ein geschenkter Defizit-Tag —
  // einer von drei benoetigten, und das jeden Tag aufs Neue. 6.1 spricht
  // ohnehin von "mehrere Tage/Woche wiederholt", also von abgeschlossenen Tagen.
  const fenster = e.tage.slice(1, 1 + ZUFUHR_FENSTER_TAGE);
  const vorFenster = e.tage.slice(1 + ZUFUHR_FENSTER_TAGE, 1 + 2 * ZUFUHR_FENSTER_TAGE);

  const jetzt = zaehleDefizit(fenster);

  if (e.bedarfFehlt.length > 0) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      wiederholt: false,
      handlungsbedarf: true,
      detail:
        `Bedarf nicht berechenbar, es fehlt: ${e.bedarfFehlt.join(", ")}. Frag den Athleten danach — ohne diese ` +
        `Angaben ist das aussagekraeftigste Signal aus Abschnitt 6 blind.`,
    };
  }
  if (jetzt.erfasst < ZUFUHR_MIN_ERFASSTE_TAGE) {
    const zusatz =
      jetzt.unvollstaendig > 0
        ? ` An ${jetzt.unvollstaendig} weiteren Tagen liegt eine externe Tagesbilanz vor, aber kein Export nach Tagesende — der Stand ist unvollstaendig, nicht niedrig.`
        : "";
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      wiederholt: false,
      detail:
        `Nur an ${jetzt.erfasst} von ${fenster.length} abgeschlossenen Tagen Mahlzeiten erfasst — zu wenig fuer ein ` +
        `Urteil. Weder auffaellig noch unauffaellig.${zusatz}`,
    };
  }

  const active = jetzt.defizit >= ZUFUHR_DEFIZIT_TAGE;
  // "wiederholt" (6.2): dieselbe Rechnung ueber das vorangehende Fenster.
  const vorher = zaehleDefizit(vorFenster);
  const wiederholt =
    active && vorher.erfasst >= ZUFUHR_MIN_ERFASSTE_TAGE && vorher.defizit >= ZUFUHR_DEFIZIT_TAGE;

  return {
    ...basis,
    beurteilbar: true,
    active,
    wiederholt,
    detail: `An ${jetzt.defizit} von ${jetzt.erfasst} erfassten Tagen unter ${Math.round(ZUFUHR_ANTEIL * 100)} % des gerechneten Bedarfs.`,
  };
}

// ── Signal 5: ausbleibende Menstruation ────────────────────────────────────
//
// Nur aktiv, wenn der Athlet eingewilligt hat UND tatsaechlich Eintraege
// vorliegen. Alles andere waere in beide Richtungen falsch: ohne Daten ist
// "keine Periode erfasst" keine Aussage ueber den Koerper, sondern eine ueber
// die App.

/**
 * Ab wann eine ausbleibende Blutung auffaellig ist.
 *
 * Ein normaler Zyklus dauert 21-35 Tage. 35 ist damit die OBERGRENZE des
 * Normalen — erst danach beginnt der Bereich, den die Sportmedizin als
 * Oligomenorrhoe fuehrt. Bewusst am oberen Ende: ein Fehlalarm loest hier ein
 * Gespraech ueber ein sehr persoenliches Thema aus.
 */
/**
 * Ab wann eine ausbleibende Blutung ueberhaupt auffaellt (RF-08a).
 *
 * ── WARUM 45 UND NICHT 35 ─────────────────────────────────────────────────
 *
 * 35 Tage sind die OBERGRENZE des normalen Zyklus — bei 36 Tagen ist die
 * Periode also einen Tag ueberfaellig, und daraus einen Hinweis auf ein
 * Energiedefizit zu machen waere Ueberanschuldigung. Das Athletinnen-Dokument
 * nennt fuer den Verdachtsweg ausdruecklich 45 Tage; die 35 gehoeren dort zu
 * einer ANDEREN Groesse (wiederholte Zykluslaengen ueber 35 Tage, RF-08b —
 * die braucht eine Gruppierung in Zyklen und kommt spaeter).
 */
export const ZYKLUS_AUSBLEIBEND_TAGE = 45;

/**
 * Ab wann daraus eine wiederholte, eskalierende Auffaelligkeit wird.
 *
 * ── WARUM EINE EIGENE KONSTANTE ───────────────────────────────────────────
 *
 * Vorher stand hier `ZYKLUS_AUSBLEIBEND_TAGE * 2`. Damit steuerte EINE Zahl
 * zwei Groessen: 35 -> auffaellig, 70 -> wiederholt. Die Obergrenze von 35 auf
 * 45 zu heben haette die Eskalation still von 70 auf 90 mitverschoben — eine
 * Aenderung an der Stelle, die ueber `energieWiederholt` direkt in den
 * Fachverweis laeuft, ohne dass jemand sie beschlossen haette.
 *
 * ── WARUM 90 ──────────────────────────────────────────────────────────────
 *
 * Drei Monate ist die gaengige klinische Grenze fuer eine sekundaere
 * Amenorrhoe. Der Wert ist damit an etwas verankert und nicht das Doppelte
 * einer anderen Zahl.
 */
export const ZYKLUS_WIEDERHOLT_TAGE = 90;

/**
 * Wie viele erfasste BLUTUNGSTAGE es braucht, bevor ueberhaupt geurteilt wird.
 *
 * EINER reichte nicht: wer die Erfassung gerade erst eingeschaltet hat, haette
 * nach 45 Tagen ein Flag bekommen, obwohl nur die Historie fehlt. Zwei Tage
 * belegen, dass wirklich mitgefuehrt wird — und erst dann sagt ihr Ausbleiben
 * etwas.
 *
 * Der Name hiess ZYKLUS_MIN_BLUTUNGSTAGE und der Kommentar sprach von Episoden,
 * gezaehlt wurden aber immer TAGE. Bei der Bereichsform (start..end) sind das
 * fuer eine einzige Periode schon fuenf — die Schwelle ist also niedriger, als
 * der alte Name sie aussehen liess.
 */
const ZYKLUS_MIN_BLUTUNGSTAGE = 2;

function signalZyklus(e: RedsEingabe): RedsSignal {
  const basis = {
    key: "zyklus-ausbleibend" as const,
    // ENERGIE, nicht Training: der IOC-Konsens fuehrt die Menstruationsfunktion
    // als Folge niedriger Energieverfuegbarkeit. Damit zaehlt sie fuer die
    // Zwei-Domaenen-Regel richtig mit — ein Trainingssignal daraus zu machen
    // waere die Zyklus-Periodisierung, die hier ausdruecklich NICHT gebaut wird.
    domaene: "energie" as const,
    label: "Menstruation bleibt aus",
  };
  const tage = e.zyklusTage ?? [];
  // Eintraege der Athletin, die das Signal aushebeln: unter Schwangerschaft,
  // Stillzeit oder hormoneller Verhuetung sagt eine ausbleibende Blutung
  // nichts ueber die Energieverfuegbarkeit. Das Signal urteilt dann NICHT —
  // sonst meldete es einer Schwangeren "Menstruation bleibt aus".
  const m = e.zyklusMarker;
  if (m?.schwanger || m?.stillend) {
    return { ...basis, beurteilbar: false, active: false, wiederholt: false, detail: `${m.schwanger ? "Schwangerschaft" : "Stillzeit"} eingetragen — die Menstruation ist in dieser Zeit kein Energie-Signal.` };
  }
  if (m?.hormonell) {
    return { ...basis, beurteilbar: false, active: false, wiederholt: false, detail: `Hormonelle Verhuetung eingetragen (${m.verhuetung}) — Blutungen sagen darunter nichts ueber die Energieverfuegbarkeit.` };
  }
  // Seltene Perioden als eigener Eintrag: das ist Oligomenorrhoe, das Muster,
  // das RF-08 als Warnzeichen fuehrt — ohne dass wir Abstaende rechnen muessen.
  if (m?.selten) {
    return { ...basis, beurteilbar: true, active: true, wiederholt: m.unregelmaessig, detail: "Seltene Perioden als Eintrag der Athletin (Apple Health) — Oligomenorrhoe zaehlt als Energie-Warnzeichen (RF-08)." };
  }
  // Ohne Einwilligung ist die Liste leer — und "leer" heisst hier NICHT
  // "keine Periode", sondern "wir wissen nichts". Genau diese Unterscheidung
  // ist der Grund, warum es den Zustand "nicht beurteilbar" ueberhaupt gibt.
  if (tage.length === 0) {
    return { ...basis, beurteilbar: false, active: false, wiederholt: false, detail: "Keine Zyklusdaten hinterlegt." };
  }

  // Nur echte Blutungstage zaehlen. "keine" ist ein Eintrag OHNE Blutung — er
  // belegt, dass mitgefuehrt wird, aber keine Episode.
  //
  // "unbekannt" zaehlt MIT, und das ist eine Korrektur: HealthKits
  // `unspecified` heisst nicht "wir wissen nicht, ob eine Blutung war",
  // sondern "Blutung erfasst, Staerke offen" — es ist der Vorgabewert, wenn
  // jemand den Tag markiert, ohne die Staerke zu waehlen. Als Nicht-Blutung
  // gezaehlt ergab eine vollstaendig erfasste Periode gemessen "Erst 0
  // erfasste Blutungstage", und das Signal konnte nie urteilen.
  const blutungen = tage.filter(
    (t) => t.fluss === "leicht" || t.fluss === "mittel" || t.fluss === "stark" || t.fluss === "unbekannt",
  );
  if (blutungen.length < ZYKLUS_MIN_BLUTUNGSTAGE) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      wiederholt: false,
      detail: `Erst ${blutungen.length} erfasste Blutungstage — für eine Aussage braucht es mehr Historie.`,
    };
  }

  // Neuester Tag zuerst (wie ueberall in dieser Datei).
  const letzte = blutungen.map((t) => t.date).sort().at(-1) as string;
  // Die letzte Blutung liegt vor dem Ende einer Schwangerschaft: die Pause
  // erklaert sich durch sie, auch wenn sie frueh endete. Geurteilt wird wieder,
  // sobald danach eine Blutung erfasst ist.
  if (m?.schwangerBis && letzte <= m.schwangerBis) {
    return { ...basis, beurteilbar: false, active: false, wiederholt: false, detail: "Seit einer eingetragenen Schwangerschaft ist noch keine Blutung erfasst — die Menstruation ist in dieser Zeit kein Energie-Signal." };
  }
  const abstand = Math.floor((Date.parse(`${e.today}T00:00:00Z`) - Date.parse(`${letzte}T00:00:00Z`)) / 86_400_000);
  const active = abstand > ZYKLUS_AUSBLEIBEND_TAGE;
  return {
    ...basis,
    beurteilbar: true,
    active,
    wiederholt: abstand > ZYKLUS_WIEDERHOLT_TAGE,
    detail: active
      ? `Letzte erfasste Blutung vor ${abstand} Tagen (normal sind 21-35, auffaellig ab ${ZYKLUS_AUSBLEIBEND_TAGE}).`
      : `Letzte erfasste Blutung vor ${abstand} Tagen — im normalen Bereich.`,
  };
}

// ── Signal 4: Schlaf unter der eigenen Norm ────────────────────────────────

function signalSchlaf(e: RedsEingabe): RedsSignal {
  const basis = {
    key: "schlaf-unter-norm" as const,
    domaene: "energie" as const,
    label: "Schlaf mehrere Naechte unter der eigenen Norm",
  };

  // Baseline OHNE die geprueften Naechte — sonst zieht ein mehrtaegiger
  // Einbruch seine eigene Vergleichsgrundlage mit. Dieselbe Konstruktion wie
  // in overload.ts.
  const baselineWerte = e.schlafTage
    .slice(SCHLAF_NAECHTE_IN_FOLGE, SCHLAF_BASELINE_TAGE + SCHLAF_NAECHTE_IN_FOLGE)
    .map((d) => d.sleepHours)
    .filter((v): v is number => v != null);
  const baseline = baselineWerte.length >= 14 ? mittel(baselineWerte) : null;

  const naechte = e.schlafTage
    .slice(0, SCHLAF_NAECHTE_IN_FOLGE)
    .map((d) => d.sleepHours)
    .filter((v): v is number => v != null);

  if (baseline == null) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      wiederholt: false,
      detail: `Zu wenige Naechte fuer eine eigene Norm (${baselineWerte.length} von mindestens 14).`,
    };
  }
  if (naechte.length < SCHLAF_NAECHTE_IN_FOLGE) {
    return {
      ...basis,
      beurteilbar: false,
      active: false,
      wiederholt: false,
      detail: `Nur ${naechte.length} der letzten ${SCHLAF_NAECHTE_IN_FOLGE} Naechte aufgezeichnet.`,
    };
  }

  const grenze = baseline - SCHLAF_ABSTAND_H;
  const active = naechte.every((v) => v < grenze);

  // "wiederholt": die Serie reicht ueber die drei geprueften Naechte hinaus.
  let serie = 0;
  for (const t of e.schlafTage) {
    if (t.sleepHours == null || t.sleepHours >= grenze) break;
    serie++;
  }
  const wiederholt = active && serie > SCHLAF_NAECHTE_IN_FOLGE;

  return {
    ...basis,
    beurteilbar: true,
    active,
    wiederholt,
    detail: active
      ? `${serie} Naechte in Folge unter ${grenze.toFixed(1)} h bei einer Norm von ${baseline.toFixed(1)} h.`
      : `Letzte ${naechte.length} Naechte ${naechte.map((v) => v.toFixed(1)).join(", ")} h bei einer Norm von ${baseline.toFixed(1)} h.`,
  };
}

// ── Verknuepfung ───────────────────────────────────────────────────────────

/**
 * Der Text, den der Coach sagen soll — pro Auslaser verschieden.
 *
 * 6.3 hat vier Zeilen: Kalorien, Schlaf, kombiniertes Muster, Ernaehrungs-
 * umstellung. Fuer die Form und "Leistung sinkt" gibt es dort KEINE Zeile;
 * deren Texte sind Paraphrasen der Reaktionsspalte aus 6.1 und hier als solche
 * gekennzeichnet.
 */
function baueAction(aktiv: RedsSignal[], level: RedsVerdict["level"], fachverweis: boolean): string {
  if (level === "unauffaellig" || level === "unbekannt") return "";

  const teile: string[] = [];
  const hat = (k: RedsSignalKey) => aktiv.some((s) => s.key === k);

  if (level === "verdacht") {
    // 6.3 Zeile 3, woertlich.
    teile.push(
      "Sag ihm sinngemaess: Ernaehrung und Schlaf scheinen aktuell dein limitierender Faktor zu sein, nicht das " +
        "Training selbst — bevor wir das Volumen weiter steigern, sollten wir das adressieren.",
    );
  } else {
    if (hat("zufuhr-unter-bedarf")) {
      // 6.3 Zeile 1, woertlich.
      const s = aktiv.find((x) => x.key === "zufuhr-unter-bedarf")!;
      teile.push(
        `Sag ihm sinngemaess: deine geloggte Energiezufuhr lag unter deinem geschaetzten Bedarf (${s.detail}). ` +
          "Das kann Erholung und Leistung ausbremsen — iss besonders an Trainingstagen bewusst mehr, vor allem " +
          "Kohlenhydrate (Abschnitt 13/14).",
      );
    }
    if (hat("schlaf-unter-norm")) {
      // 6.3 Zeile 2, woertlich.
      const s = aktiv.find((x) => x.key === "schlaf-unter-norm")!;
      teile.push(
        `Sag ihm sinngemaess: dein Schlaf lag ${s.detail} Das ist aktuell dein groesster Hebel fuer Fortschritt — ` +
          "wichtiger als die naechste harte Einheit. Priorisiere heute frueher ins Bett statt eine zusaetzliche Einheit.",
      );
    }
    if (hat("zyklus-ausbleibend")) {
      // RF-08: das Muster loest den Verdachtsweg aus — Progression pausieren
      // und zur Abklaerung raten. Der Wortlaut folgt der Sprachregel des
      // Athletinnen-Dokuments: ohne Alarmismus, aber ohne Verharmlosung.
      //
      // WICHTIG — die Ausschluesse werden GEFRAGT, nicht angenommen. RF-08a
      // nennt zwei bekannte Ursachen (Schwangerschaft, Verhuetungstyp), fuer
      // die es im Datenmodell noch keine Felder gibt. Solange sie fehlen, darf
      // der Coach nicht von einem Energiedefizit ausgehen — er spricht das
      // Muster an und laesst die Athletin einordnen. Eine unbegruendete
      // Energiemangel-Vermutung ist genau dort am schaedlichsten, wo sie am
      // wenigsten hingehoert.
      const s = aktiv.find((x) => x.key === "zyklus-ausbleibend")!;
      teile.push(
        `Sag ihr sinngemaess: ${s.detail} Eine ausbleibende Periode haengt haeufig mit zu geringer ` +
          "Energieverfuegbarkeit zusammen, und das ist gut behandelbar — es kann aber auch andere Gruende haben. " +
          "Frag zuerst offen nach, ob es eine bekannte Ursache gibt (Verhuetung, Schwangerschaft, eine " +
          "aerztliche Behandlung), BEVOR du ueber Ernaehrung sprichst. Gibt es keine, empfiehl eine " +
          "gynaekologische oder sportmedizinische Abklaerung. Du stellst KEINE Diagnose und nennst keine " +
          "Ursache als Tatsache.",
      );
    }
    if (hat("leistung-sinkt")) {
      // 6.1 Reaktionsspalte, woertlich.
      teile.push("Schlag einen Ernaehrungs-Check vor, BEVOR du den Trainingsplan weiter anpasst.");
    }
    if (hat("tsb-nicht-erholt")) {
      // PARAPHRASE der 6.1-Reaktionsspalte, kein Zitat.
      teile.push(
        "Die Form kommt seit ueber zwei Wochen nicht zurueck, obwohl die Last nicht gestiegen ist. Das ist ein " +
          "Hinweis auf ein moegliches Energiedefizit statt auf ein reines Trainingsproblem (6.1). Sprich Erholung " +
          "und Belastung an — noch kein Eingriff ins Volumen, und KEINE Nachfrage nach dem Essverhalten allein " +
          "auf dieser Grundlage.",
      );
    }
  }

  if (level === "verdacht") {
    teile.push(
      "Die automatische Volumensteigerung ist pausiert (6.2); das Volumen wird NICHT gekuerzt, es wird nur nicht " +
        "weiter erhoeht.",
    );
  }
  if (fachverweis) {
    teile.push("Empfiehl Ruecksprache mit Ernaehrungsberatung oder Sportmedizin (6.2).");
  }
  teile.push(
    "Sprich das EINMAL an. Hast du es in den letzten Tagen schon erwaehnt und der Athlet hat geantwortet, " +
      "wiederhole es nicht.",
  );
  return teile.join(" ");
}

/**
 * Das Screening.
 *
 * Reine Funktion ohne Datenbank — wie detectOverload, damit sie ohne Modell und
 * ohne Netz pruefbar ist.
 */
export function screenEnergieverfuegbarkeit(e: RedsEingabe, adhaerenzSchwelle = 0.85): RedsVerdict {
  const signals = [signalTsb(e), signalLeistung(e, adhaerenzSchwelle), signalZufuhr(e), signalSchlaf(e)];
  // Das Zyklus-Signal kommt NUR dazu, wenn es ueberhaupt Daten gibt.
  //
  // Es dauerhaft mitzuzaehlen waere in zwei Richtungen falsch. Der Renderer
  // schreibt "X von N Signalen beurteilbar" — ein Athlet ohne Zyklusdaten
  // laese dann fuer immer "3 von 5" statt "3 von 4" und haette den Eindruck,
  // dem Screening fehle dauerhaft etwas. Fuer einen maennlichen Athleten waere
  // das schlicht unsinnig, und fuer eine Athletin ohne Einwilligung eine
  // stille Aufforderung.
  //
  // "Nicht anwendbar" und "noch nicht beurteilbar" sind eben nicht dasselbe —
  // und dieses Modul unterscheidet solche Faelle sonst ueberall sorgfaeltig.
  if ((e.zyklusTage ?? []).length > 0) signals.push(signalZyklus(e));

  const aktiv = signals.filter((s) => s.active);
  const beurteilbareSignale = signals.filter((s) => s.beurteilbar).length;
  const energieAktiv = aktiv.some((s) => s.domaene === "energie");
  const energieWiederholt = signals.some((s) => s.domaene === "energie" && s.active && s.wiederholt);

  let level: RedsVerdict["level"];
  if (beurteilbareSignale === 0) {
    level = "unbekannt";
  } else if (aktiv.length >= 2 && energieAktiv && beurteilbareSignale >= 2) {
    level = "verdacht";
  } else if (aktiv.length >= 1) {
    level = "hinweis";
  } else {
    level = "unauffaellig";
  }

  const fachverweis = level === "verdacht" || energieWiederholt;

  const zufuhr = signals.find((s) => s.key === "zufuhr-unter-bedarf")!;
  const ernaehrung: RedsVerdict["ernaehrung"] = !zufuhr.beurteilbar
    ? "unbekannt"
    : zufuhr.active
      ? "auffaellig"
      : "unauffaellig";

  // Der Block geht bei JEDER Nachricht mit. Im Volltext steht deshalb nur, was
  // der Coach durch eine Frage schliessen kann; alles andere ("noch zu wenige
  // Einheiten") loest sich von selbst und wird nur gezaehlt.
  const unbeurteilbar = signals.filter((s) => !s.beurteilbar);
  const zuFragen = unbeurteilbar.filter((s) => s.handlungsbedarf);
  const wartetAufDaten = unbeurteilbar.length - zuFragen.length;
  const datenlage = [
    ...zuFragen.map((s) => s.detail),
    wartetAufDaten === 1
      ? "1 weiteres Signal wartet noch auf Daten."
      : wartetAufDaten > 1
        ? `${wartetAufDaten} weitere Signale warten noch auf Daten.`
        : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    level,
    signals,
    aktiveSignale: aktiv.length,
    beurteilbareSignale,
    progressionPausiert: level === "verdacht",
    fachverweis,
    action: baueAction(aktiv, level, fachverweis),
    ernaehrung,
    datenlage,
  };
}

/**
 * Der Kontext-Block.
 *
 * Bewusst hier und nicht in coach.ts: der Text gehoert zur Regel, und eine
 * zweite Formulierung an einer anderen Stelle laeuft auseinander.
 */
export function renderReds(v: RedsVerdict): string {
  const kopf = "## Energieverfuegbarkeit (Screening, Abschnitt 6)";
  if (v.level === "unbekannt") {
    return `${kopf}\nNICHT BEURTEILBAR — ${v.datenlage}\n`;
  }
  if (v.level === "unauffaellig") {
    return (
      `${kopf}\nUnauffaellig (${v.beurteilbareSignale} von ${v.signals.length} Signalen beurteilbar).` +
      (v.datenlage ? ` ${v.datenlage}` : "") +
      "\n"
    );
  }
  const aktiv = v.signals.filter((s) => s.active).map((s) => `- ${s.label}: ${s.detail}`);
  const offen = v.signals.filter((s) => !s.beurteilbar).map((s) => `- (nicht beurteilbar) ${s.label}: ${s.detail}`);
  return (
    `${kopf}\n${v.level.toUpperCase()} (${v.aktiveSignale} von ${v.beurteilbareSignale} beurteilbaren Signalen)\n` +
    [...aktiv, ...offen].join("\n") +
    `\nMASSNAHME: ${v.action}\n`
  );
}
