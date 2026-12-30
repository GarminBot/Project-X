// Trainingslast-Engine für /analytics: CTL/ATL/TSB (Banister-Impuls-
// Antwort-Modell, wie bei TrainingPeaks/intervals.icu), ACWR (Acute:Chronic
// Workload Ratio, gängige Verletzungsrisiko-Kennzahl) und eine daraus
// abgeleitete Injury-Risk-Komposition. Reine Funktionen, unabhängig von der
// Datenquelle testbar (wie lib/readiness.ts).
//
// WICHTIG: keine unserer Quellen (Garmin, Strava) liefert aktuell Leistungs-
// daten (Watt) — die Tageslast wird deshalb per Herzfrequenz geschätzt
// ("hrTSS", Standardformel: Stunden × (ØPuls/Schwellenpuls)² × 100). Ohne
// Ø-Puls UND ohne gesetzten Schwellenpuls greift ein grober Pauschalwert
// (siehe FALLBACK_INTENSITY unten) — klar schlechter als eine echte Messung,
// aber besser als 0. Ein "Power Profile" bleibt deshalb bewusst ein
// Leerzustand, bis Leistungsdaten erfasst werden (kein Datenpfad dafür).

import type { PerformanceSettings } from "@/db/schema";
import { MX_RENNEN_AUFSCHLAG, MX_STANDARD_RPE, istMxAufzeichnung, istMxRennen } from "./mx";
import { istLastfrei } from "./lastfrei";
import { trainierteMinuten, trainingsPuls } from "./messfehler";
import { zaehltZumUmfang } from "./pistentag";
import { shiftIsoDate, wochenMontag } from "./time";
import { STARTWERTE } from "./startwerte";

export type LoadActivity = {
  date: string;
  type: string;
  durationMin: number;
  avgHr: number | null;
  // Optional, damit alle bestehenden Aufrufer unveraendert weiterlaufen.
  rpe?: number | null;
  /**
   * Fuer die MX-Erkennung (R-44/R-49) und fuer Einheiten ohne Last (Stretching,
   * lib/lastfrei.ts) — der Typ allein reicht dort nicht.
   */
  title?: string | null;
  /** Fuer den vergessenen Stopp (lib/messfehler.ts): der Weg und die letzte Runde. Pflicht, damit keine Rechnung sie still weglaesst. */
  distanceKm: number | null | undefined;
  garminDetail: unknown;
};

export type SportBucket = "ride" | "run" | "swim" | "other";

// Aktivitätstypen kommen aus verschiedenen Quellen und Sprachen: Strava
// liefert sie auf Deutsch ("Lauf", "Radfahrt"), Garmin auf Englisch
// ("running", "cycling"), manuell erfasste in den Worten des Athleten
// ("Fussballmatch", "Krafttraining"). Vorher wurden nur englische Begriffe
// erkannt — bei einem Athleten mit deutscher Strava-Oberfläche landete
// deshalb JEDE Einheit in "other" und rechnete mit dem pauschalen
// Ersatzfaktor statt mit seinem echten Schwellenpuls.
//
// SCHWIMMEN ist neu und war die groesste Luecke: Garmin liefert
// "lap_swimming"/"open_water_swimming", Strava "Schwimmen"/"Swim". Bisher
// landete das in "other" — und damit wurde ein Schwimm-Tempo als Lauf-Pace
// in min/km dargestellt, obwohl es niemand anders liest als in min/100m.
const RIDE_WORDS = ["bik", "cycl", "ride", "rad", "velo", "mtb", "mountain", "spinning", "handcycl"];
// Exportiert fuer die SQL-Vorauswahl der eigenen Wettkampfprognose
// (repo.getLaeufeFuerPrognose): dort filtert eine Regex aus GENAU diesen
// Woertern vor, classifySport entscheidet danach. Eine eigene Wortliste dort
// liefe beim naechsten Zusatz hier still auseinander.
export const RUN_WORDS = ["run", "lauf", "jog", "trail"];
const SWIM_WORDS = ["swim", "schwimm", "pool", "open_water"];
const SKI_WORDS = ["langlauf", "ski"];
// Garmins "mountaineering" ist Bergsteigen: "mountain" oben meint das Mountainbike.
const BERGSTEIGEN = "mountaineer";

export function classifySport(type: string): SportBucket {
  const t = type.toLowerCase();
  // Schwimmen ZUERST: "open_water_swimming" enthaelt kein Rad-/Lauf-Wort,
  // aber die Reihenfolge macht die Absicht sichtbar und schuetzt vor
  // kuenftigen Ergaenzungen, die sich ueberschneiden koennten.
  if (SWIM_WORDS.some((w) => t.includes(w))) return "swim";
  if (t.includes(BERGSTEIGEN)) return "other";
  if (RIDE_WORDS.some((w) => t.includes(w))) return "ride";
  // Langlauf VOR den Lauf-Woertern: "Skilanglauf" (COROS) und "Langlauf"
  // enthalten "lauf" und waren deshalb Laeufe — mit min/km-Tempo, Lauf-Zonen
  // und in der Laufprognose (gefunden am 25.10.2026). Ski ist "other" wie bei
  // Garmin, Strava, Apple, Polar und WHOOP; die Disziplin "Langlauf" benennt
  // lib/sportreihe.ts ueber sportFamilie.
  if (SKI_WORDS.some((w) => t.includes(w))) return "other";
  if (RUN_WORDS.some((w) => t.includes(w))) return "run";
  return "other";
}

// Ohne echte Intensitätsangabe (kein Ø-Puls oder kein gesetzter
// Schwellenpuls): Annahme "lockeres Grundlagentempo", IF ≈ 0.7.
const FALLBACK_INTENSITY_FACTOR = 0.7;

/** Last einer Stunde lockerer Grundlage — der Boden fuer eine MX-Stunde (lastGrundlage). */
const GRUNDLAGE_JE_STUNDE = FALLBACK_INTENSITY_FACTOR * FALLBACK_INTENSITY_FACTOR * 100;

/** Die Last derselben Dauer als lockere Grundlage. */
export function lastGrundlage(durationMin: number): number {
  return (durationMin / 60) * GRUNDLAGE_JE_STUNDE;
}

/**
 * Die Last einer MX-Einheit aus Dauer und Selbsteinschaetzung — fuer die
 * Aufzeichnung (activityLoad) und fuer den geplanten Fahrtag (geplanteLast in
 * lib/trainingsbogen.ts) dieselbe Rechnung.
 *
 * Zwei Sicherungen aus den Trainingsgrundlagen (Lastmethode je Aktivitaetstyp):
 *
 *   - OHNE Angabe gilt ein konservativ hoher Standardwert (MX_STANDARD_RPE),
 *     nie der Puls und nie eine Pauschale. Vorher fiel eine Moto ohne RPE auf
 *     den Puls zurueck, den 9.3 fuer MX ausdruecklich als verzerrt beschreibt,
 *     und ohne Puls auf den Faktor einer lockeren Ausfahrt.
 *   - Eine MX-Minute ergibt nie weniger Last als eine Minute lockere Grundlage.
 *     Die Selbsteinschaetzung auf der Uhr faellt nach einer kurzen Moto oft tief
 *     aus (eine Skala fuer "wie fuehle ich mich", nicht fuer die Belastung);
 *     mit ihr allein zaehlte eine Moto weniger als das Stretching danach.
 */
export function mxLast(durationMin: number, rpe: number | null | undefined, rennen: boolean): number {
  const intensity = intensityFromRpe(rpe ?? MX_STANDARD_RPE);
  const last = (durationMin / 60) * intensity * intensity * 100 * (rennen ? 1 + MX_RENNEN_AUFSCHLAG : 1);
  return Math.max(last, lastGrundlage(durationMin));
}

function lthrFor(sport: SportBucket, settings: PerformanceSettings | null | undefined): number | undefined {
  if (!settings) return undefined;
  if (sport === "ride") return settings.lthrRide;
  // "other" (Fussball, Hyrox, Ski, Kraft …) nutzt den Lauf-Schwellenpuls als
  // beste verfügbare Näherung: er ist deutlich näher an der Wahrheit als der
  // pauschale Ersatzfaktor, sobald überhaupt ein Ø-Puls vorliegt. Der Athlet
  // kann pro Sportart eigene Zonen auf /analytics hinterlegen.
  return settings.lthrRun ?? settings.lthrRide;
}

// Subjektive Belastung als Ersatz, wenn kein Puls vorliegt (Abschnitt 5.3:
// Session-RPE-Load = RPE x Dauer, die einzige validierte Metrik ohne
// Wearable). Ohne diesen Weg zählte ein Fussballmatch oder eine Kraftsession
// ohne Uhr immer mit demselben pauschalen Faktor, egal wie hart sie war.
// Umrechnung: RPE 7 entspricht etwa dem Schwellentempo (IF 1.0) — dieselbe
// Ankerung, die auch in gängigen Trainingslast-Modellen verwendet wird.
function intensityFromRpe(rpe: number): number {
  return Math.max(0.4, Math.min(1.15, rpe / 7));
}

export function activityLoad(activity: LoadActivity, settings: PerformanceSettings | null | undefined): number {
  // Stretching, Mobilitaet, Spaziergaenge und Golf tragen keine Trainingslast:
  // sie stehen in der Liste, nicht in Fitness und Ermuedung (lib/lastfrei.ts).
  if (istLastfrei(activity.type, activity.title)) return 0;

  // Ohne vergessenen Stopp und ohne unmoeglichen Puls (lib/messfehler.ts).
  const minuten = trainierteMinuten(activity);
  const puls = trainingsPuls(activity);
  const hours = minuten / 60;
  const sport = classifySport(activity.type);
  const lthr = lthrFor(sport, settings);

  // ── R-44 / R-49: bei MX fuehrt RPE, nicht der Puls ────────────────────────
  //
  // Abschnitt 9.3 begruendet die Ausnahme: beim MX-Fahren ist die Herzfrequenz
  // durch isometrische Lenker-Haltearbeit ("Arm Pump"), Adrenalin und Hitzestau
  // in der Schutzausruestung verzerrt — ein hoher Puls spiegelt hier keine
  // aerobe Belastung wider. RPE ist deshalb NICHT die Rueckfalloption bei
  // fehlendem Sensor, sondern die methodisch geeignetere Groesse; hrTSS bleibt
  // "Zusatzsignal, nie fuehrend".
  //
  // Nur fuer die STRECKENZEIT. Fuer die Rad-/Lauf-Grundlage eines MX-Athleten
  // (16.4) gilt die normale Reihenfolge — deshalb die Einheit und nicht
  // "der Athlet faehrt MX". Nennt die Quelle eine andere Sportart, ist es keine
  // Moto, was auch im Titel steht (istMxAufzeichnung).
  //
  // Seit dem 14.11.2026 auch OHNE RPE (Standardwert) und mit einem Boden: siehe mxLast.
  if (istMxAufzeichnung(activity.type, activity.title)) {
    // R-49: ein Rennen ist bei gleicher Dauer die hoehere Belastung —
    // Renntempo, Wettkampfdruck, mehr Vollgas-Anteile, Ueberholmanoever.
    return mxLast(minuten, activity.rpe, istMxRennen(activity.type, activity.title));
  }

  if (puls && lthr) {
    const intensity = puls / lthr;
    return hours * intensity * intensity * 100;
  }
  if (activity.rpe != null) {
    const intensity = intensityFromRpe(activity.rpe);
    return hours * intensity * intensity * 100;
  }
  return hours * FALLBACK_INTENSITY_FACTOR * FALLBACK_INTENSITY_FACTOR * 100;
}

/**
 * Die Belastung EINER Einheit, gerundet — wie sie in der Rueckmeldung nach
 * dem Training steht ("Belastung 65 TSS", lib/sync.ts postWorkoutZusatz) und
 * im Bild danach (lib/einheitBildDaten.ts). Eine Stelle fuer beide, damit
 * Nachricht und Bild nicht zwei Zahlen fuer dieselbe Einheit nennen.
 */
export function belastungDerEinheit(
  e: LoadActivity,
  settings: PerformanceSettings | null | undefined,
): number {
  return Math.round(activityLoad(e, settings ?? null));
}

// ── Abschnitt 16.4: zwei Lastdimensionen statt einer ────────────────────────
//
// Das Dokument: "Eine reine HF-/Power-/Zonen-basierte Load-Berechnung
// behandelt 1h Zone 2 Rad und 1h Zone 2 Lauf GLEICH – das ist metabolisch
// naeherungsweise korrekt, muskuloskelettal aber falsch."
//
// Begruendung dort: Laufen ist Stossbelastung mit hohem exzentrischem Anteil
// (Aufprallkraefte das 2-3-Fache des Koerpergewichts), Radfahren ueberwiegend
// konzentrisch und nicht-gewichttragend; Muskelschaedigungs-Marker (CK) sind
// nach vergleichbarer Radbelastung deutlich niedriger.
//
// Die Folge fuer uns steht woertlich im Dokument: der Volumensprung-Trigger
// des Injury-Risk-Flags (5.4) "sollte nach muskuloskelettaler Last, nicht
// nach Gesamtstunden berechnet werden, sonst wird eine Woche mit viel
// Rad-Ergaenzung faelschlich als Risiko geflaggt".
//
// KONFIGURIERBAR, nicht hart codiert — auch das steht ausdruecklich so da
// ("Richtwert, keine exakt validierte Konstante – fuer die App als
// konfigurierbarer Parameter anlegen"). Deshalb ein Standardwert hier und ein
// optionaler Parameter am Aufruf; die Engine-Einstellungen auf /admin koennen
// ihn ueberschreiben.

/** Mitte des im Dokument genannten Bandes von 50-70 %. */
export const MSK_FAKTOR_RAD_STANDARD = STARTWERTE.sportProfil.mskAnteilRad;

/**
 * Muskuloskelettales Gewicht je Sportart.
 *
 * Schwimmen ist wie Rad nicht-gewichttragend und noch stossaermer; Kraft
 * bleibt bei 1.0, weil die Belastung dort gerade die strukturelle ist.
 */
export function mskFaktor(sport: SportBucket, radFaktor = MSK_FAKTOR_RAD_STANDARD): number {
  if (sport === "ride") return radFaktor;
  if (sport === "swim") return radFaktor * STARTWERTE.sportProfil.mskSchwimmenZuRad;
  return 1;
}

/**
 * Dieselbe Einheit, muskuloskelettal gewichtet.
 *
 * Die metabolische Last (activityLoad) bleibt unveraendert — CTL/ATL/TSB
 * rechnen weiter damit, denn dort ist die zonenbasierte Gleichbehandlung laut
 * Dokument naeherungsweise korrekt. Diese zweite Zahl ist ausschliesslich
 * fuer den Volumensprung und fuer die Frage "vertragen die Beine das".
 */
export function activityLoadMsk(
  activity: LoadActivity,
  settings: PerformanceSettings | null | undefined,
  radFaktor = MSK_FAKTOR_RAD_STANDARD,
): number {
  return activityLoad(activity, settings) * mskFaktor(classifySport(activity.type), radFaktor);
}

/**
 * Volumensprung zwischen zwei Wochen — nach muskuloskelettaler Last (5.4/16.4).
 *
 * `diese` und `vorige` sind die Einheiten der jeweiligen Woche. Gibt den
 * Sprung in Prozent zurueck, oder null wenn die Vorwoche leer war (dann ist
 * ein Prozentsprung nicht definiert — ein Wiedereinstieg ist kein Risiko im
 * Sinne von 5.4, dafuer ist Abschnitt 11 zustaendig).
 */
export function volumenSprungMskPct(
  diese: LoadActivity[],
  vorige: LoadActivity[],
  settings: PerformanceSettings | null | undefined,
  radFaktor = MSK_FAKTOR_RAD_STANDARD,
): number | null {
  const summe = (list: LoadActivity[]) => list.reduce((s, a) => s + activityLoadMsk(a, settings, radFaktor), 0);
  const v = summe(vorige);
  if (v <= 0) return null;
  return ((summe(diese) - v) / v) * 100;
}

/**
 * DER Volumensprung — die eine Stelle, an der er gerechnet wird (5.4 / 15.4).
 *
 * ── WARUM MINUTEN x MSK-FAKTOR UND NICHT activityLoadMsk ──────────────────
 * Der naheliegende Weg waere `activityLoadMsk` gewesen (die Funktion darueber).
 * Das ist hier falsch, aus drei Gruenden, und der erste wiegt am schwersten:
 *
 * 1. UNABHAENGIGKEIT DER 2-VON-3-REGEL. `activityLoad` ist Stunden x
 *    (Puls/Schwelle)² x 100 — also intensitaetsgetrieben. ACWR wird aus
 *    DERSELBEN Groesse gebaut. Die beiden Injury-Kriterien `volumeJump` und
 *    `acwrHigh` teilten sich damit ihren dominanten Term ueber ueberlappende
 *    Fenster, und 2-von-3 waere faktisch 1-von-2. Abschnitt 5.4 begruendet
 *    sich aber woertlich mit "Kombination aus mehreren Signalen statt
 *    Einzelregel". Folge waeren MEHR Fehlalarme und mehr heruntergestufte
 *    harte Einheiten — also schlechteres Training.
 * 2. DAS ETIKETT BLIEBE WAHR. Eine Woche mit identischen Minuten, aber
 *    haerteren Einheiten haette "+32 % Volumensprung" gemeldet. Diese Zeile
 *    geht in den Coach-Kontext, in die Morgen-Ampel und auf /admin — eine
 *    falsch beschriftete Zahl ist genau der Fehlermodus, gegen den die
 *    Architektur "Regeln rechnen, das Modell formuliert nur" gebaut ist.
 * 3. R-49 (MX). Dort verlangt das Register ausdruecklich RPE x Dauer und
 *    "hrTSS nur als Zusatzsignal, nie fuehrend". Mit Minuten geht kein Puls
 *    ein, der Konflikt entfaellt — die Luecke fuer MX bleibt sichtbar
 *    (Streckenzeit x 1.0), statt von einer hrTSS-Zahl ueberdeckt zu werden.
 *
 * §15.4 verlangt "nach muskuloskelettaler Last, nicht nach Gesamtstunden".
 * Minuten x mskFaktor erfuellt das: Rad zaehlt zu 60 %, Schwimmen zu 42 %,
 * Laufen und Kraft voll — und die metabolische Dimension (CTL/ATL/TSB, ACWR)
 * bleibt sauber davon getrennt, wie §15.4 es ebenfalls fordert.
 *
 * Das FENSTER ist bewusst hier gekapselt: es lag dreimal unterschiedlich im
 * Code, einmal davon als 8 Tage gegen 7.
 *
 * ── KALENDERWOCHEN, NICHT DIE LETZTEN SIEBEN TAGE (07.11.2026) ────────────
 * Bis zum 07.11. stand hier "heute und die sechs Tage davor gegen die sieben
 * davor". Erich lief seinen Long Run am So 01.11. und am Sa 07.11.: am
 * Samstag lagen beide im Fenster, das Fenster davor hatte keinen, und der
 * Coach meldete "+89 % gegenueber der Vorwoche" und stufte den Dienstag
 * herab. Eine Woche frueher stand derselbe Wert bei -22 %. Entscheid Fynn:
 * eine Woche ist Montag bis Sonntag, verglichen wird die laufende Woche
 * (Montag bis heute) mit der Vorwoche.
 *
 * ── DIE VORWOCHE, ABER NIE WENIGER ALS DER SCHNITT DER 4 WOCHEN ──────────
 * Ebenfalls Entscheid Fynn (07.11.2026, aus zwei Varianten). Mit der
 * Vorwoche allein haette Erich +22 % gehabt: seine Vorwoche war 18 % leichter
 * als die davor (Krafteinheit ausgefallen, Laeufe kuerzer), die laufende so
 * gross wie zwei Wochen vorher. Dasselbe nach jeder Entlastungswoche (R-02,
 * 30-35 % weniger): die Woche danach geht zurueck aufs gewohnte Niveau und
 * waere jedes Mal ein "Sprung". Die Basis ist deshalb die Vorwoche, aber nie
 * weniger als der Schnitt der vier abgeschlossenen Wochen davor (die
 * Vorwoche eingeschlossen) — schlechter als "nur die Vorwoche" wird es nie.
 *
 * Die laufende Woche zaehlt bis heute. Am Montag ist sie klein, ein Sprung
 * zeigt sich erst, wenn sie die Basis wirklich uebertrifft. Ein Minus ist
 * deshalb kein Befund, solange die Woche laeuft.
 *
 * Ein Tag auf der Piste zaehlt nicht mit (R-156): das hier sind Minuten, seine
 * Last steht ueber den Puls in activityLoad.
 */
export const SPRUNG_SCHNITT_WOCHEN = 4;

export type WochenSprung = {
  /** Montag der laufenden Woche. */
  montag: string;
  /** Bis und mit diesem Tag ist gezaehlt — heute. */
  bis: string;
  /** Minuten der laufenden Woche, Montag bis heute, muskuloskelettal gewichtet. */
  laufend: number;
  /** Die ganze Vorwoche, Montag bis Sonntag, gleich gewichtet. */
  vorwoche: number;
  /** Schnitt der vier abgeschlossenen Wochen vor der laufenden, die Vorwoche eingeschlossen. */
  schnitt: number;
  /** Die Vorwoche, aber nie weniger als der Schnitt. */
  basis: number;
  /** Laufende Woche gegen die Basis, gerundet. null ohne Vorwoche — ein Wiedereinstieg ist Sache von Abschnitt 11. */
  prozent: number | null;
};

export function wochenSprung(
  activities: LoadActivity[],
  today: string,
  radFaktor = MSK_FAKTOR_RAD_STANDARD,
): WochenSprung {
  const montag = wochenMontag(today);
  const summe = (von: string, bis: string) =>
    activities
      .filter((a) => a.date >= von && a.date <= bis && zaehltZumUmfang(a))
      .reduce((s, a) => s + trainierteMinuten(a) * mskFaktor(classifySport(a.type), radFaktor), 0);
  const laufend = summe(montag, today);
  const wochen = Array.from({ length: SPRUNG_SCHNITT_WOCHEN }, (_, i) => {
    const von = shiftIsoDate(montag, -7 * (i + 1));
    return summe(von, shiftIsoDate(von, 6));
  });
  const vorwoche = wochen[0];
  const schnitt = wochen.reduce((s, w) => s + w, 0) / wochen.length;
  const basis = Math.max(vorwoche, schnitt);
  return {
    montag,
    bis: today,
    laufend: Math.round(laufend),
    vorwoche: Math.round(vorwoche),
    schnitt: Math.round(schnitt),
    basis: Math.round(basis),
    prozent: vorwoche > 0 ? Math.round(((laufend - basis) / basis) * 100) : null,
  };
}

/** Nur die Prozentzahl — fuer Aufrufer, die den Satz nicht brauchen. */
export function wochenVolumenSprung(
  activities: LoadActivity[],
  today: string,
  radFaktor = MSK_FAKTOR_RAD_STANDARD,
): number | null {
  return wochenSprung(activities, today, radFaktor).prozent;
}

const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/**
 * Der Wochensprung als Satz fuer den Coach — mit den Daten der Wochen und der
 * Basis, damit er nicht selbst ein Fenster waehlt. Ohne Minuten: gewichtet
 * sind es nicht die Minuten seiner Uhr (Rad zaehlt zu 60 %), und eine Zahl,
 * die der Athlet nirgends wiederfindet, zitiert der Coach trotzdem. Und ohne
 * Kilometer: am 07.11. rechnete der Coach den Sprung auf Nachfrage selbst in
 * Kilometern nach und kam auf eine dritte Zahl.
 */
export function wochenSprungText(s: WochenSprung): string {
  if (s.prozent == null) return "Wochensprung nicht berechenbar (Vorwoche ohne Training)";
  const sonntagVorher = shiftIsoDate(s.montag, -1);
  const sonntag = shiftIsoDate(s.montag, 6);
  const gegen =
    s.basis > s.vorwoche
      ? `den Schnitt der ${SPRUNG_SCHNITT_WOCHEN} Wochen davor (Mo ${kurzDatum(shiftIsoDate(s.montag, -7 * SPRUNG_SCHNITT_WOCHEN))}–So ${kurzDatum(sonntagVorher)}), weil er über der Vorwoche liegt`
      : `die ganze Vorwoche (Mo ${kurzDatum(shiftIsoDate(s.montag, -7))}–So ${kurzDatum(sonntagVorher)})`;
  const laeuft = s.bis < sonntag ? `; die Woche läuft bis So ${kurzDatum(sonntag)}` : "";
  return (
    `Woche Mo ${kurzDatum(s.montag)} bis heute ${s.prozent > 0 ? "+" : ""}${s.prozent} % gegen ${gegen}` +
    ` — in Trainingsminuten, Rad und Schwimmen schwächer gewichtet${laeuft}`
  );
}

export type DayLoad = { date: string; load: number; ctl: number; atl: number; tsb: number };

// EWMA-Zeitkonstanten wie bei TrainingPeaks: 42 Tage für CTL ("Fitness"),
// 7 Tage für ATL ("Fatigue"). TSB ("Form") = CTL - ATL desselben Tages
// (bewusst nicht um einen Tag versetzt, um die Umsetzung einfach zu halten).
const CTL_DAYS = 42;
const ATL_DAYS = 7;

/**
 * Wie weit VOR dem ersten Ausgabetag eingeschwungen wird.
 *
 * "voll" heisst: ab der aeltesten vorliegenden Einheit. Das ist die
 * einzige Angabe, die fuer jeden Athleten dasselbe bedeutet — eine feste
 * Zahl verwirft bei einem mit langer Historie echtes Training und ist bei
 * einem neuen Konto wirkungslos.
 */
export type Anlauf = number | "voll";

/**
 * Wieviele Aktivitaetszeilen fuer die Lastreihe geladen werden.
 *
 * GEMEINSAM, weil die vier Stellen sonst verschiedene Zahlen rechnen: sie
 * luden 200, 300 und 500 Zeilen, und das Limit schneidet VOR dem Anlauf. Bei
 * einem Athleten mit 314 Zeilen reichten 200 nur 61 Tage zurueck — der
 * Coach sah also weniger Historie als /analytics, obwohl beide "volle
 * Historie" rechnen sollten.
 *
 * 500 deckt bei den heutigen Konten die gesamte Historie ab (das groesste
 * hat 314 Zeilen, inklusive Duplikaten aus zwei Quellen). Beisst die Grenze
 * doch, meldet lastZeilenWarnung() es — still danebenliegen soll sie nicht.
 *
 * DIE ZEHN AUFRUFER VON buildAthleteContext GEHOEREN DAZU. lib/coach.ts
 * laedt selbst nichts, es bekommt die Liste als Parameter — die Grenze sitzt
 * also bei den Aufrufern, und sie standen zunaechst weiter auf 200. Der
 * Anlauf war damit am Coach faktisch gekappt, waehrend /analytics die volle
 * Historie sah: bei auktion 2.4 gegen 21.5, also 19 Punkte fuer denselben
 * Athleten am selben Tag. Gefunden hat das erst die adversarische
 * Gegenpruefung.
 */
export const LAST_ZEILEN = 500;

/**
 * Warnt, wenn die Zeilengrenze die Historie tatsaechlich abgeschnitten hat.
 *
 * Ohne diese Meldung waere der Tag, an dem LAST_ZEILEN zu klein wird, von
 * aussen nicht erkennbar — die Form wuerde einfach wieder zu negativ, und
 * niemand haette einen Anhaltspunkt.
 */
export function lastZeilenWarnung(geladen: number, wo: string): void {
  if (geladen < LAST_ZEILEN) return;
  console.warn(
    `${wo}: die Lastreihe hat die Zeilengrenze von ${LAST_ZEILEN} erreicht — ` +
      "die Historie ist damit abgeschnitten und CTL faellt zu niedrig aus. LAST_ZEILEN erhoehen.",
  );
}

// dailyLoadByDate: Summe der Tageslast pro Datum (mehrere Aktivitäten am
// selben Tag bereits aufsummiert).
//
// ── WARUM DER ANLAUF ZAEHLT ───────────────────────────────────────────────
// CTL und ATL starten bei 0 und schwingen ein; der Tagesabschlag von CTL ist
// 41/42, die Halbwertszeit also 28.8 Tage. Wer erst 63 Tage vor dem
// Ausgabefenster zu zaehlen beginnt, verwirft 21.9 % des CTL-Gewichts — und
// weil TSB = CTL - ATL und ATL nach 63 Tagen laengst eingeschwungen ist,
// landet dieser Fehlbetrag EINS ZU EINS in der Form, immer nach unten.
//
// Gemessen an den echten Konten (20.08.): Coach ab -63 gegen volle Historie
// ergab bei erich -20.8 statt -13.0, bei auktion 2.4 statt 21.5. Keine der
// beiden ABSOLUTSCHWELLEN (-30, -5) wechselt dabei; die Form-Richtung bei
// auktion schon (stabil -> steigend), und das ist die richtige Richtung:
// der kalte Anlauf erzeugte eine Aufwaertsdrift von rund 0.19 TSB pro Tag
// und taeuschte damit ausgerechnet beim Trend "Erholung laeuft" vor.
//
// Im Taper waere der kurze Anlauf zusaetzlich folgenreich: der Zielkorridor
// 0…+15 (Referenzdokument §15.1, die einzige absolute TSB-Zahl darin) sah
// bei auktion erfuellt aus, obwohl er ihn um 6.5 ueberschreitet.
/**
 * Obergrenze fuer den vollen Anlauf.
 *
 * ZWEI GRUENDE, beide von der Gegenpruefung belegt.
 *
 * (1) LAUFZEIT. Ohne Deckel bestimmt das aelteste Datum die Schleifenlaenge —
 * und `activities.date` ist eine TEXT-Spalte, die Datenbank garantiert also
 * nichts. Eine einzige Zeile mit einem Provider-Nullzeitstempel machte den
 * Aufruf messbar teuer: gemessen 332 ms bei 1970-01-01 und 11 Sekunden bei
 * 0001-01-01, gegenueber 2.4 ms im Normalfall — und das dreimal pro
 * Chat-Nachricht.
 *
 * (2) VERGLEICHBARKEIT DER RUECKRECHNUNG. lib/overload.ts rechnet die Form zu
 * mehreren Wochen-Ankern und vergleicht die Urteile. Ohne Deckel haette der
 * heutige Anker einen laengeren Anlauf als der von vor zwei Wochen — die
 * Wochen waeren also unterschiedlich stark verzerrt. Mit einem ROLLENDEN
 * Deckel bekommt jeder Anker denselben Anlauf, sobald genug Historie da ist.
 *
 * 365 Tage kosten inhaltlich nichts: bei der CTL-Zeitkonstante von 42 Tagen
 * traegt ein Tag vor einem Jahr noch 0.02 Promille zum heutigen Wert bei.
 */
const MAX_ANLAUF_TAGE = 365;

/** Sieht der Schluessel wie ein echtes Kalenderdatum aus? */
function istDatumsschluessel(k: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const d = new Date(k + "T00:00:00Z");
  // Rueckvergleich: faengt auch "2026-02-30" (rollt still auf den 2. Maerz)
  // und "2026-00-15" (ergibt Invalid Date).
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === k;
}

/**
 * Wie viele Tage vor `startIso` angefangen wird, wenn der volle Anlauf
 * gewuenscht ist.
 *
 * GEPRUEFT statt vertraut: ein unbrauchbarer Schluessel bestimmte hier den
 * Startpunkt. Ein leerer String gewann den Minimum-Vergleich und fiel danach
 * durch ein truthy-Guard — der Anlauf entfiel dann komplett und still (in der
 * Gegenpruefung gemessen: TSB -49.6 statt -5.5). Ein unparsebarer Schluessel
 * ergab `Invalid Date`, die Schleife lief null Mal, und computeLoadSeries gab
 * ein LEERES Array zurueck — der ganze Trainingslast-Block verschwand
 * daraufhin lautlos aus dem Coach-Kontext.
 */
function anlaufTage(dailyLoadByDate: Map<string, number>, startIso: string): number {
  let aeltester: string | null = null;
  for (const k of dailyLoadByDate.keys()) {
    if (!istDatumsschluessel(k)) continue;
    if (aeltester === null || k < aeltester) aeltester = k;
  }
  if (aeltester === null || aeltester >= startIso) return 0;
  const tage = Math.round(
    (Date.parse(startIso + "T00:00:00Z") - Date.parse(aeltester + "T00:00:00Z")) / 86_400_000,
  );
  return Math.min(Math.max(0, tage), MAX_ANLAUF_TAGE);
}

export function computeLoadSeries(
  dailyLoadByDate: Map<string, number>,
  startIso: string,
  endIso: string,
  warmupDays: Anlauf = 56,
): DayLoad[] {
  const start = new Date(startIso + "T00:00:00Z");
  if (warmupDays === "voll") {
    start.setUTCDate(start.getUTCDate() - anlaufTage(dailyLoadByDate, startIso));
  } else {
    start.setUTCDate(start.getUTCDate() - warmupDays);
  }
  const end = new Date(endIso + "T00:00:00Z");

  let ctl = 0;
  let atl = 0;
  const series: DayLoad[] = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const load = dailyLoadByDate.get(iso) ?? 0;
    ctl = ctl + (load - ctl) / CTL_DAYS;
    atl = atl + (load - atl) / ATL_DAYS;
    series.push({ date: iso, load, ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10, tsb: Math.round((ctl - atl) * 10) / 10 });
  }
  return series.filter((d) => d.date >= startIso);
}

// ACWR: klassisches "gekoppeltes" Verhältnis akute (7 Tage) zu chronische
// (28-Tage-Durchschnitt pro Woche) Belastung. 0.8–1.3 gilt gemeinhin als
// "sicherer" Bereich (z.B. Gabbett 2016) — ausserhalb steigt das
// Verletzungsrisiko-Modell unten.
export function computeAcwr(dailyLoadByDate: Map<string, number>, todayIso: string): number {
  const today = new Date(todayIso + "T00:00:00Z");
  let acute = 0;
  let chronic = 0;
  for (let i = 0; i < 28; i++) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const load = dailyLoadByDate.get(d.toISOString().slice(0, 10)) ?? 0;
    chronic += load;
    if (i < 7) acute += load;
  }
  const chronicWeekly = chronic / 4;
  if (chronicWeekly <= 0) return acute > 0 ? 2 : 0;
  return Math.round((acute / chronicWeekly) * 100) / 100;
}

// CTL-Zuwachs der letzten 7 Tage, als "Punkte pro Woche" — Trainingspeaks'
// Faustregel: > 5-7 CTL-Punkte/Woche gilt als aggressiv (Übertrainings-
// risiko), > 8-10 als sehr riskant.
export function computeRampRate(series: DayLoad[]): number {
  if (series.length < 8) return 0;
  const today = series[series.length - 1];
  const weekAgo = series[series.length - 8];
  return Math.round((today.ctl - weekAgo.ctl) * 10) / 10;
}

/**
 * Monotonie und Strain der letzten sieben Tage nach Foster (1998).
 *
 * Monotonie = Mittelwert / Standardabweichung der Tageslast — ein Wert ueber
 * ~2 heisst: jeden Tag gleich viel, keine echten Ruhetage. Strain =
 * Wochenlast x Monotonie. Beides sind Ergaenzungen zur Load Ratio, keine
 * eigenen Alarme: sie sagen, WIE eine Woche belastet hat, nicht ob zu viel.
 * Ohne Streuung (alle Tage gleich, oder gar kein Training) gibt es keine
 * Monotonie — null statt einer Division durch 0.
 */
export function computeMonotonyStrain(
  dailyLoadByDate: Map<string, number>,
  todayIso: string,
): { monotony: number | null; strain: number | null; weekLoad: number } {
  const today = new Date(todayIso + "T00:00:00Z");
  const werte: number[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    werte.push(dailyLoadByDate.get(d.toISOString().slice(0, 10)) ?? 0);
  }
  const weekLoad = Math.round(werte.reduce((s, v) => s + v, 0));
  const mittel = weekLoad / 7;
  const varianz = werte.reduce((s, v) => s + (v - mittel) ** 2, 0) / 7;
  const sd = Math.sqrt(varianz);
  if (weekLoad === 0 || sd === 0) return { monotony: null, strain: null, weekLoad };
  const monotony = Math.round((mittel / sd) * 100) / 100;
  return { monotony, strain: Math.round(weekLoad * monotony), weekLoad };
}

export type InjuryRisk = { score: number; label: string; drivers: { name: string; severity: number }[] };

/**
 * Die Treiber tragen englische Schluessel ("Acwr Very High", "Ramp Rate
 * High") — auf der Seite heissen sie wie die Kennzahlen daneben.
 */
export function treiberText(name: string): string {
  const n = name.toLowerCase();
  if (n.startsWith("acwr")) {
    return n.includes("very high") ? "Load Ratio sehr hoch" : n.includes("very low") ? "Load Ratio sehr tief" : "Load Ratio normal";
  }
  if (n.startsWith("ramp")) return n.includes("high") ? "Rampe hoch" : "Rampe normal";
  return name;
}

// Eigene, transparent dokumentierte Komposition (keine klinisch validierte
// Formel — wie computeReadiness in lib/readiness.ts ein nachvollziehbarer,
// aber selbst gewählter Trainer-Heuristik-Score, kein medizinisches Urteil).
export function computeInjuryRisk(acwr: number, rampRate: number, acwrTragfaehig = true): InjuryRisk {
  // ACWR-Risiko: 0 innerhalb 0.8–1.3, steigt in beide Richtungen ausserhalb. Bei tiefer
  // Grundlast oder weniger als sechs Wochen Daten traegt die Load Ratio nicht
  // (lib/injuryKriterien.ts acwrTragfaehigAus) und zaehlt nicht mit.
  let acwrRisk = 0;
  if (acwrTragfaehig && acwr > 1.3) acwrRisk = clamp((acwr - 1.3) * 150, 0, 100);
  else if (acwrTragfaehig && acwr < 0.8) acwrRisk = clamp((0.8 - acwr) * 80, 0, 100);

  // Ramp-Rate-Risiko: 0 bis 6 Pkt/Woche, steigt danach.
  const rampRisk = clamp((rampRate - 6) * 15, 0, 100);

  const score = Math.round(clamp(0.6 * acwrRisk + 0.4 * rampRisk, 0, 100));
  const label = score >= 70 ? "Hoch" : score >= 35 ? "Moderat" : "Niedrig";

  const drivers = [
    { name: `Acwr ${acwr > 1.3 ? "Very High" : acwr < 0.8 ? "Very Low" : "Normal"}`, severity: acwrRisk },
    { name: rampRate > 6 ? "Ramp Rate High" : "Ramp Rate Normal", severity: rampRisk },
  ]
    .filter((d) => d.severity > 5)
    .sort((a, b) => b.severity - a.severity);

  return { score, label, drivers };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
