// Tagesenergiebedarf — gerechnet, nicht geschaetzt (Abschnitt 6.5, R-36).
//
// WARUM DAS EIN BUGFIX IST, KEIN FEATURE: bis hierher hat das Modell den
// Kalorienbedarf frei geschaetzt (lib/nutritionStore.ts liess Claude "base"
// und "today" ableiten). Der Athlet hat den Fehler an einem konkreten Tag
// belegt: 3650 statt korrekt rund 2850 kcal bei 60 Min Z1-Lauf plus 50 Min
// Kraft plus Alltagsschritten — rund 800 kcal zu viel, jeden Tag, und damit
// die Grundlage fuer den abendlichen Naehrstoff-Hinweis und die Tagesziele
// auf /ernaehrung.
//
// Die Ursache benennt das Dokument selbst: die g/kg-Richtwerte aus 13/14
// wurden pauschal auf JEDEN Trainingstag angewendet, unabhaengig davon,
// wieviel an dem Tag tatsaechlich verbraucht wurde. "6-10 g/kg Kohlenhydrate"
// gilt fuer hochvolumige Tage; an einem moderaten Tag liegt der richtige Wert
// am unteren Rand dieser Spanne oder darunter.
//
// ARBEITSTEILUNG WIE UEBERALL SONST IN DIESEM PROJEKT: hier wird gerechnet,
// das Modell formuliert nur noch. Dieselbe Entscheidung wie bei der
// Ueberlastungs-Pruefung (lib/overload.ts) und dem Tages-Gate
// (lib/gating.ts) — und aus demselben Grund: eine Zahl, die das Modell
// herleiten soll, leitet es irgendwann falsch her.

import type { NutritionDayTarget, NutritionTargets } from "@/db/schema";
import type { Level, Sport } from "./framework";
import { leseGeschlecht } from "./geschlecht";
import { istGolf } from "./lastfrei";
import { sportFamilie } from "./sportFamilie";
import { shiftIsoDate } from "./time";

/**
 * Der gespeicherte Tageswert — aber nur, wenn er von `heute` ist.
 *
 * nutrition_targets.day wird ueberschrieben, nicht geloescht: liegt er ein
 * paar Tage zurueck, steht dort der Bedarf irgendeines frueheren Tages. Die
 * Morgennachricht nannte ihn trotzdem als "Zielwerte" fuer heute (in Fynns
 * Konto am 29.09. die Werte vom 24.09.), und der Ernaehrungs-Rueckfall im
 * Kontext verglich das heute Gegessene damit. /ernaehrung und der Chat
 * pruefen das Datum laengst (nutritionStore, renderNutritionTargets).
 */
export function tageswertVonHeute(targets: NutritionTargets | null | undefined, heute: string): NutritionDayTarget | null {
  const tag = targets?.day;
  return tag && tag.date === heute ? tag : null;
}

/**
 * Mifflin-St Jeor liegt laut Quelle bei ±10 % gegenueber indirekter
 * Kalorimetrie. Dieselbe Spanne gilt fuer Cunningham: ten Haaf & Weijs (2014)
 * messen die Treffsicherheit genau an diesem Band (±10 %).
 */
export const MIFFLIN_UNSICHERHEIT = 0.1;

// ── Grundumsatz aus der fettfreien Masse (6.5, Punkt 1b) ───────────────────
//
// Auf Fynns Wunsch (29.09.2026): liegt eine frische Koerperfettmessung vor
// (bei ihm die Hume-Waage ueber Apple Health), wird der Grundumsatz aus der
// fettfreien Masse gerechnet statt aus Gewicht, Groesse und Alter.
//
// CUNNINGHAM (1980), nicht Katch-McArdle: BMR = 500 + 22 x fettfreie Masse.
// Die beiden Studien an Sportlern pruefen genau diese Formel — Thompson &
// Manore (1996, Ausdauersportler): die genaueste, innerhalb 158 kcal/Tag bei
// Maennern; ten Haaf & Weijs (2014, 90 Freizeitsportler, 18-35 J.): 84.9 % der
// Maenner und 78.4 % der Frauen auf ±10 %, Mifflin und die uebrigen
// gaengigen Formeln unter 50 %. Bestaetigt ist dort Cunningham 1980;
// Katch-McArdle (370 + 21.6 x FFM) laege fuer Fynn 155 kcal tiefer.
//
// AUCH FUER AELTERE UND MIT EINER WAAGE: die beiden Studien oben waren an
// Juengeren. Frings-Meuthen et al. (2021) massen 113 Master-Athleten
// (35-84 J.), die fettfreie Masse per Bioimpedanz wie eine Hume-Waage:
// Cunningham lag bei Maennern im Mittel 4 % neben dem gemessenen Wert. In
// Produktion betrifft das ein Konto Anfang 50 mit 9 % Koerperfett: Mifflin
// sieht nur Alter, Groesse und Gewicht und rechnet 1'572 kcal, Cunningham
// aus der fettfreien Masse 1'928.

/** Eine Koerperfettmessung gilt so lange als frisch. Die fettfreie Masse aendert sich um Gramm je Woche, nicht um Kilo. */
export const KOERPERFETT_FRISCH_TAGE = 30;

/** Was eine Tageszeile dafuer mitbringen muss — getHealthMetrics liefert es. */
export type KoerperTag = { date: string; weightKg?: number | null; bodyFatPct?: number | null };

export type FettfreieMasse = {
  /** Median ueber die frischen Messungen. */
  kg: number;
  /** Die juengste Messung — fuer die Herleitung. */
  koerperfettPct: number;
  datum: string;
  /** Wie viele Messungen im Median stecken. */
  messungen: number;
};

/**
 * Die fettfreie Masse aus den Koerperfettmessungen der letzten
 * KOERPERFETT_FRISCH_TAGE Tage — oder null, wenn es keine frische gibt.
 *
 * DER MEDIAN, NICHT DIE JUENGSTE: eine Waage misst das Koerperfett ueber den
 * elektrischen Widerstand, und der haengt am Wasserhaushalt. Fynns zwei
 * Messungen lagen zwei Tage auseinander bei 10.8 und 12.2 % — mit der
 * juengsten allein sprang der Grundumsatz mit jeder Messung um 35 kcal, ohne
 * dass sich am Koerper etwas geaendert hat. Je Messung zaehlt das Gewicht
 * desselben Tages, sonst das juengste bekannte (`gewichtRueckfallKg`).
 */
export function fettfreieMasse(tage: KoerperTag[], heute: string, gewichtRueckfallKg: number | null): FettfreieMasse | null {
  const ab = shiftIsoDate(heute, -KOERPERFETT_FRISCH_TAGE);
  const messungen = tage
    .filter((t) => t.date >= ab && t.date <= heute && t.bodyFatPct != null && t.bodyFatPct >= 3 && t.bodyFatPct <= 60)
    .map((t) => {
      const kg = t.weightKg != null && t.weightKg >= 25 && t.weightKg <= 250 ? t.weightKg : gewichtRueckfallKg;
      return { datum: t.date, pct: t.bodyFatPct!, ffm: kg != null ? kg * (1 - t.bodyFatPct! / 100) : null };
    })
    .filter((m): m is { datum: string; pct: number; ffm: number } => m.ffm != null && m.ffm >= 25 && m.ffm <= 120)
    .sort((a, b) => b.datum.localeCompare(a.datum));
  if (messungen.length === 0) return null;
  const werte = messungen.map((m) => m.ffm).sort((a, b) => a - b);
  const mitte = Math.floor(werte.length / 2);
  const median = werte.length % 2 === 1 ? werte[mitte] : (werte[mitte - 1] + werte[mitte]) / 2;
  return { kg: median, koerperfettPct: messungen[0].pct, datum: messungen[0].datum, messungen: messungen.length };
}

/**
 * Zusaetzliche Unsicherheit, wenn das Geschlecht fehlt.
 *
 * Die beiden Mifflin-Varianten unterscheiden sich um genau 166 kcal (+5 gegen
 * −161). Ohne Angabe rechnen wir mit der Mitte und weiten die Spanne um die
 * halbe Differenz — dann enthaelt sie beide Varianten, statt eine davon
 * stillschweigend zu unterstellen.
 */
const GESCHLECHT_DIFFERENZ_KCAL = 166;

/** TEF (Thermic Effect of Food): 6.5 nennt 8-10 % der Summe. */
const TEF_ANTEIL_MIN = 0.08;
const TEF_ANTEIL_MAX = 0.1;

/**
 * PAL-Faktor fuer den Alltag OHNE die strukturierten Einheiten.
 *
 * 6.5 warnt ausdruecklich davor, NEAT doppelt zu den MET-Werten der Einheiten
 * zu addieren ("das war vermutlich eine Fehlerquelle"). Deshalb deckt dieser
 * Faktor nur das ab, was neben dem Training passiert — Arbeit, Weg, Haushalt.
 * Ein PAL von 1.9 waere ein Bauarbeiter, der zusaetzlich noch trainiert; fuer
 * einen Athleten mit Buerojob liegt der Alltagsanteil eher bei 1.3-1.4.
 *
 * Die Schrittzahl waehlt nur den EIMER, sie wird nicht aufsummiert. Garmin
 * zaehlt die Laufschritte aber mit — und dann waehlt auch der Eimer die
 * Laufeinheit ein zweites Mal. Hier stand, eine grobe Zuordnung koenne diesen
 * Fehler "konstruktionsbedingt nicht machen". Sie macht ihn: am 28.09.2026
 * zeigte Fynns Uhr 12'969 Schritte, davon rund 12'200 aus dem 74-Minuten-
 * Longrun. Der Rest des Tages lag bei gut 700 Schritten ("ueberwiegend
 * sitzend", 1.25), gerechnet wurde mit "aktiver Alltag" (1.42) — 297 kcal
 * Alltag, die in Wahrheit der Lauf waren, und der war schon als Training
 * drin. Deshalb zieht berechneTdee die Schritte der absolvierten Einheiten ab
 * (`schritteImZaehler`), BEVOR die Stufe gewaehlt wird.
 */
const PAL_STUFEN: { abSchritte: number; pal: number; label: string }[] = [
  { abSchritte: 15000, pal: 1.5, label: "sehr aktiver Alltag" },
  { abSchritte: 10000, pal: 1.42, label: "aktiver Alltag" },
  { abSchritte: 5000, pal: 1.34, label: "normaler Alltag" },
  { abSchritte: 0, pal: 1.25, label: "ueberwiegend sitzend" },
];
/** Ohne Schrittzahl: die mittlere Stufe, nicht die guenstigste. */
const PAL_OHNE_DATEN = 1.34;

export type TdeeEingabe = {
  gewichtKg: number | null;
  groesseCm: number | null;
  geburtsjahr: number | null;
  geschlecht: string | null;
  /** Schritte des Tages, falls das Geraet sie liefert. */
  schritte?: number | null;
  /**
   * GEMESSENE aktive Kalorien des GANZEN Tages (Apples Bewegen-Ring,
   * health_metrics.active_kcal): Alltag UND Training zusammen, ohne
   * Grundumsatz. Nur fuer ABGESCHLOSSENE Tage sinnvoll — der laufende Tag
   * ist zum Rechenzeitpunkt nie fertig gezaehlt, dort bleibt es bei der
   * Schaetzung. Liegt der Wert vor und ist er plausibel, ersetzt er
   * PAL-Alltag UND MET-Training in einem: ein Ring, der 812 kcal zaehlt, ist
   * naeher an der Wahrheit als zwei Schaetzungen, die sich addieren.
   */
  aktivKcalTag?: number | null;
  /**
   * Die fettfreie Masse aus einer frischen Koerperfettmessung (fettfreieMasse
   * oben). Liegt sie vor, rechnet der Grundumsatz nach Cunningham statt nach
   * Mifflin-St Jeor.
   */
  fettfreieMasse?: FettfreieMasse | null;
  /** Strukturierte Einheiten des Tages (absolviert ODER geplant). */
  einheiten: TdeeEinheit[];
  /** Fuer die Altersberechnung; Vorgabe ist das laufende Jahr. */
  jahr?: number;
};

export type TdeeEinheit = {
  /** Kurzbeschreibung, geht in die Herleitung. */
  titel: string;
  minuten: number;
  /** Sportart-Kennung wie in activities.type (deutsch oder englisch). */
  typ?: string | null;
  /** Durchschnittstempo in min/km, falls bekannt — praezisiert den MET-Wert. */
  paceMinProKm?: number | null;
  /** Distanz in km, falls Tempo fehlt aber Distanz und Dauer da sind. */
  distanzKm?: number | null;
  /**
   * Was die Uhr fuer diese Einheit gemessen hat (Gesamtkalorien).
   *
   * Wenn vorhanden und plausibel, gewinnt dieser Wert gegen jede MET-Schaetzung
   * — siehe die Messung im Kommentar an berechneTdee.
   */
  gemesseneKcal?: number | null;
  /**
   * true, wenn `gemesseneKcal` bereits OHNE den Grundumsatzanteil der
   * Trainingszeit gemeldet wurde — Apples totalEnergyBurned sind aktive
   * Kalorien. Dann darf berechneTdee den Ruheanteil nicht nochmals abziehen,
   * sonst fehlt er zweimal (bei 70 kg rund 70 kcal je Trainingsstunde).
   * Garmin und Strava melden Gesamtkalorien: false / weggelassen.
   */
  kcalOhneGrundumsatz?: boolean;
  /**
   * Schritte DIESER Einheit, die bereits in `TdeeEingabe.schritte` stecken.
   *
   * Nur fuer absolvierte Einheiten, die ein Geraet aufgezeichnet hat — eine
   * geplante Einheit ist noch nicht im Zaehler, und eine von Hand nachgetragene
   * lief meist ohne Uhr (Fynns Matches: 2'286 Schritte am ganzen Matchtag).
   * Geschaetzt mit `geschaetzteSchritte`. Fehlt der Wert, wird nichts
   * abgezogen — das ist das bisherige Verhalten.
   */
  schritteImZaehler?: number | null;
};

/**
 * Wie viele Schritte eine absolvierte Einheit in den Tageszaehler der Uhr
 * gebracht hat.
 *
 * Gemessen ist nur die Kadenz (Schritte je Minute, Garmins Detail), die
 * Minuten sind die Dauer der Einheit — das ueberschaetzt die Schritte leicht,
 * weil Pausen mitzaehlen, und das ist die vorsichtige Richtung: abgezogen wird
 * eher etwas zu viel Alltag als die Einheit ein zweites Mal gezaehlt.
 *
 * Ohne Kadenz ein Richtwert je Sportart: Laufen 165 je Minute (Freizeitlaeufer
 * liegen bei 155-175), Gehen und Wandern 105, Fussball 110 (ein Match mit
 * rund 10 km ergibt 9'000-12'000 Schritte). Rad, Schwimmen, Kraft und alles
 * andere: 0 — dort zaehlt die Uhr keine oder kaum Schritte.
 */
export function geschaetzteSchritte(e: { titel: string; typ?: string | null; minuten: number; kadenz?: number | null }): number {
  if (!(e.minuten > 0)) return 0;
  // Die Sportart ueber dieselbe Familie wie der Soll-Ist-Abgleich
  // (lib/sportFamilie.ts, je Wort statt im Fliesstext): "Langlauf" ist Ski,
  // "Grundlage" enthaelt kein "run". Gehen und Wandern kennt sie nicht als
  // Familie — die stehen deshalb einzeln hier.
  const familie = sportFamilie(e.titel, e.typ);
  let jeMinute: number | null = null;
  if (familie === "lauf") jeMinute = 165;
  else if (familie === "fussball") jeMinute = 110;
  else if (familie == null && /\b(wander\w*|hike|hiking|gehen|walk\w*|spazier\w*)\b/i.test(`${e.titel} ${e.typ ?? ""}`)) jeMinute = 105;
  if (jeMinute == null) return 0;
  // Die gemessene Kadenz nur in einem plausiblen Band. Unter 120 je Minute
  // laeuft niemand — ein solcher Wert zaehlt je Bein (so meldet Strava die
  // Laufkadenz) und ergaebe die Haelfte der Schritte.
  const untergrenze = familie === "lauf" ? 120 : 60;
  const kadenz = e.kadenz != null && e.kadenz >= untergrenze && e.kadenz <= 230 ? e.kadenz : jeMinute;
  return Math.round(kadenz * e.minuten);
}

/**
 * Meldet diese Quelle die Trainingskalorien OHNE Grundumsatzanteil?
 *
 * Apple (HKWorkout.totalEnergyBurned) = aktive Kalorien. Health Connect
 * ebenso: die Android-Sync-App schickt nur ActiveCaloriesBurned, nie den
 * Gesamtwert (lib/healthConnect/abbildung.ts). Garmin und Strava =
 * Gesamtkalorien (aus den Daten geschlossen, siehe berechneTdee). EINE
 * Stelle fuer die drei Aufrufer (nutritionStore, redsZufuhr, redsLage), damit
 * die Regel nicht dreimal kopiert und einmal vergessen wird.
 */
export function kcalOhneGrundumsatz(source: string | null | undefined): boolean {
  const q = (source ?? "").trim();
  return q === "Apple Health" || q === "Health Connect";
}

export type TdeeErgebnis = {
  /** Mittelwert in kcal. */
  kcal: number;
  /** Untere und obere Grenze der ausgegebenen Spanne. */
  von: number;
  bis: number;
  grundumsatz: number;
  /** Aus der fettfreien Masse (frische Koerperfettmessung) oder aus Gewicht, Groesse und Alter. */
  grundumsatzFormel: "cunningham" | "mifflin";
  alltag: number;
  training: number;
  tef: number;
  palFaktor: number;
  palLabel: string;
  /** Klartext-Herleitung fuer Kontext und /admin. */
  herleitung: string;
  /** Angaben, die fehlen und die Genauigkeit begrenzen. */
  annahmen: string[];
  /** Das Gewicht, mit dem gerechnet wurde — fuer das Protein-Ziel ab 45 (lib/nutritionStore.ts mitMastersProtein). */
  gewichtKg?: number | null;
};

/** Fehlt eine Pflichtangabe, wird NICHT geraten. */
export type TdeeNichtBerechenbar = { kcal: null; fehlend: string[]; hinweis: string };

// ── MET-Werte ──────────────────────────────────────────────────────────────
//
// Quelle laut Dokument: Compendium of Physical Activities (Ainsworth et al.,
// Fassung 2024). Wo Tempo vorliegt, wird der MET-Wert daraus gerechnet statt
// aus einer Tabelle gegriffen — eine Pauschale "Laufen = 8 MET" waere fuer
// einen 3:30er und einen 7:00er dieselbe Zahl.

/**
 * Laufen ueber die ACSM-Gleichung: VO2 = 0.2 * v[m/min] + 3.5, MET = VO2/3.5.
 *
 * Reproduziert genau die Spanne, die 6.5 nennt: 6 km/h ergibt 6.7 MET
 * ("langsames Z1/Z2 eher am unteren Ende"), 10 km/h ergibt 10.5 MET
 * ("~6.5-10.5+"). Das ist der Grund, diese Formel zu nehmen und nicht eine
 * Tabelle: sie trifft die dokumentierten Randwerte, ohne dass jemand sie
 * abtippt.
 */
export function metLaufen(kmProStunde: number): number {
  const mProMin = (kmProStunde * 1000) / 60;
  const vo2 = 0.2 * mProMin + 3.5;
  return Math.max(4, vo2 / 3.5);
}

/** Rad: Compendium-Stufen nach Geschwindigkeit (01010-01070). */
export function metRad(kmProStunde: number): number {
  if (kmProStunde >= 32) return 15.8;
  if (kmProStunde >= 25.5) return 12;
  if (kmProStunde >= 22.5) return 10;
  if (kmProStunde >= 19.5) return 8;
  if (kmProStunde >= 16) return 6.8;
  return 4;
}

const MET_GEHEN = 3.5;

/** Sportarten ohne Tempo-Bezug: fester Richtwert. */
const MET_PAUSCHAL: { muster: RegExp; met: number }[] = [
  // Kraft: 6.5 nennt "~3.5 MET (klassisches Mehrsatztraining) bis ~6
  // (intensiv/zirkelartig)". Der Titel entscheidet, sonst der konservative Wert.
  { muster: /zirkel|circuit|hiit|crossfit|hyrox|wod/i, met: 6 },
  { muster: /kraft|strength|gym|athletik|weight/i, met: 3.5 },
  { muster: /schwimm|swim/i, met: 8.3 },
  { muster: /rudern|row/i, met: 7 },
  { muster: /crosstrainer|elliptical/i, met: 5 },
  { muster: /yoga|pilates|mobility|dehnen|stretch/i, met: 3 },
  { muster: /wandern|hik/i, met: 6 },
  { muster: /gehen|walk|spazier/i, met: MET_GEHEN },
  { muster: /fussball|football|soccer/i, met: 8 },
  { muster: /ski|langlauf|tour/i, met: 8 },
  { muster: /motocross|mx|enduro/i, met: 8 },
];
/** Unbekannte Sportart: moderater Ausdauerwert statt Null oder Maximum. */
const MET_UNBEKANNT = 6;

/**
 * Richtwert nach Titel oder Sportart; null, wenn kein Muster passt.
 *
 * Exportiert, damit der Energie-Rechner auf /tools DIESELBE Tabelle liest
 * wie der Tagesbedarf (6.5) — eine zweite Liste daneben liefe auseinander.
 */
export function metPauschal(text: string): number | null {
  for (const p of MET_PAUSCHAL) {
    if (p.muster.test(text)) return p.met;
  }
  return null;
}

/**
 * MET-Wert einer Einheit. Tempo gewinnt, sonst Titel/Typ, sonst Pauschale.
 */
export function metFuerEinheit(e: TdeeEinheit): { met: number; quelle: string } {
  // Eine Runde Golf kostet, was ein Spaziergang kostet (R-161). Vor dem Lauf: in «Golfrunde» steckt «run».
  if (istGolf({ type: e.typ, title: e.titel })) return { met: MET_GEHEN, quelle: "Richtwert" };
  const text = `${e.titel} ${e.typ ?? ""}`;
  const istLauf = /lauf|run|jog|longrun|traillauf/i.test(text);
  const istRad = /rad|bike|cycl|ride|mtb|gravel|velo/i.test(text);

  // Tempo bevorzugt aus der Pace, ersatzweise aus Distanz und Dauer.
  let kmh: number | null = null;
  if (e.paceMinProKm && e.paceMinProKm > 0) kmh = 60 / e.paceMinProKm;
  else if (e.distanzKm && e.distanzKm > 0 && e.minuten > 0) kmh = e.distanzKm / (e.minuten / 60);

  if (istLauf && kmh && kmh >= 3 && kmh <= 25) return { met: metLaufen(kmh), quelle: `${kmh.toFixed(1)} km/h` };
  if (istRad && kmh && kmh >= 5 && kmh <= 70) return { met: metRad(kmh), quelle: `${kmh.toFixed(1)} km/h` };

  const pauschal = metPauschal(text);
  if (pauschal != null) return { met: pauschal, quelle: "Richtwert" };
  if (istLauf) return { met: 8.5, quelle: "Richtwert Laufen" };
  if (istRad) return { met: 8, quelle: "Richtwert Rad" };
  return { met: MET_UNBEKANNT, quelle: "Richtwert allgemein" };
}

/**
 * Ist eine geraeteseitige Kalorienangabe ueberhaupt brauchbar?
 *
 * Eine kaputte Zahl waere schlimmer als die Schaetzung, die sie ersetzt: sie
 * traegt das Etikett "gemessen" und wird deshalb nicht hinterfragt. Die
 * Grenzen sind bewusst weit — sie fangen Unsinn ab, keine Ausreisser.
 *
 * UNTEN gilt 2 MET, und die Zahl hat einen Grund: darunter liegt der Wert
 * unter dem RUHEUMSATZ derselben Zeit (rund 1 MET). Nach dem Abzug des
 * Grundumsatzes bliebe dann null — die Einheit haette also gar nichts
 * gekostet, was fuer jede Bewegung falsch ist. Eine erste Fassung hatte hier
 * 0.5 MET, und genau das ist passiert: 50 gemessene kcal fuer eine Stunde
 * Laufen galten als plausibel und ergaben einen Trainingsanteil von 0.
 * Selbst Yoga (3 MET) und Spazieren (2.5) liegen sicher darueber.
 *
 * OBEN 25 MET: mehr haelt niemand ueber eine ganze Einheit durch
 * (Sprint-Weltklasse liegt kurzzeitig darueber, nie im Schnitt).
 */
function istPlausibleTrainingsKcal(kcal: number, minuten: number, kg: number): boolean {
  if (!(minuten > 0) || !(kg > 0)) return false;
  const stunden = minuten / 60;
  const proStunde = kcal / stunden;
  return proStunde >= 2 * kg && proStunde <= 25 * kg;
}

/**
 * Der Tagesbedarf.
 *
 * DOPPELZAEHLUNG AN ZWEI STELLEN VERMIEDEN, beide sind klassische Fehler:
 *   1. NEAT gegen Training — der PAL-Faktor deckt nur den Alltag ab, und die
 *      Schrittzahl waehlt nur die Stufe, statt aufsummiert zu werden (6.5
 *      nennt das ausdruecklich als vermutete Fehlerquelle).
 *   2. Grundumsatz gegen MET — 1 MET entspricht ungefaehr dem Ruheumsatz.
 *      Waehrend der Trainingsstunde ist dieser Anteil im Grundumsatz UND im
 *      MET-Wert enthalten. Deshalb wird mit (MET − 1) gerechnet: der Aufschlag
 *      des Trainings ueber das hinaus, was der Koerper ohnehin verbraucht
 *      haette. Bei 70 kg und einer Stunde sind das 70 kcal Unterschied — genau
 *      die Groessenordnung, um die es hier geht.
 */
export function berechneTdee(e: TdeeEingabe): TdeeErgebnis | TdeeNichtBerechenbar {
  const fehlend: string[] = [];
  if (!e.gewichtKg || e.gewichtKg < 25 || e.gewichtKg > 250) fehlend.push("Gewicht");
  if (!e.groesseCm || e.groesseCm < 100 || e.groesseCm > 250) fehlend.push("Körpergrösse");
  if (!e.geburtsjahr) fehlend.push("Geburtsjahr");

  if (fehlend.length > 0) {
    return {
      kcal: null,
      fehlend,
      hinweis: `Für den Grundumsatz fehlt: ${fehlend.join(", ")}. Ohne diese Angaben lässt sich der Tagesbedarf nicht berechnen — eine geschätzte Zahl wäre irreführend.`,
    };
  }

  const kg = e.gewichtKg!;
  const cm = e.groesseCm!;
  const jahr = e.jahr ?? new Date().getFullYear();
  const alter = Math.max(10, Math.min(100, jahr - e.geburtsjahr!));

  // ── 1. Grundumsatz: Cunningham aus der fettfreien Masse, sonst Mifflin ───
  const basis = 10 * kg + 6.25 * cm - 5 * alter;
  // Ueber lib/geschlecht.ts statt zweier lokaler Listen: dieselbe Lesart
  // entscheidet seit RF-01 auch ueber Trainingsregeln, und zwei Lesarten
  // haetten aus denselben Daten zwei Antworten gemacht.
  const gLese = leseGeschlecht(e.geschlecht);
  const istMann = gLese === "m";
  const istFrau = gLese === "w";
  const annahmen: string[] = [];
  let bmr: number;
  let geschlechtUnsicherheit = 0;
  const ffm = e.fettfreieMasse;
  const cunningham = ffm != null && ffm.kg >= 25 && ffm.kg <= 120;
  let grundumsatzText = `Mifflin-St Jeor: ${kg} kg, ${cm} cm, ${alter} Jahre`;
  if (cunningham) {
    // Geschlecht und Alter braucht die Formel nicht — sie stecken in der
    // fettfreien Masse (Cunningham 1980: "add little to this estimation").
    // Deshalb auch keine geweitete Spanne, wenn das Geschlecht fehlt.
    bmr = 500 + 22 * ffm.kg;
    grundumsatzText =
      `Cunningham: ${ffm.kg.toFixed(1)} kg fettfreie Masse, ${ffm.koerperfettPct} % Körperfett vom ${ffm.datum}` +
      (ffm.messungen > 1 ? `, Median aus ${ffm.messungen} Messungen der letzten ${KOERPERFETT_FRISCH_TAGE} Tage` : "");
  } else if (istMann) bmr = basis + 5;
  else if (istFrau) bmr = basis - 161;
  else {
    // Mitte beider Varianten, Spanne entsprechend geweitet — statt eines
    // stillschweigend unterstellten Geschlechts.
    bmr = basis + 5 - GESCHLECHT_DIFFERENZ_KCAL / 2;
    geschlechtUnsicherheit = GESCHLECHT_DIFFERENZ_KCAL / 2;
    annahmen.push("Geschlecht nicht hinterlegt — gerechnet mit dem Mittel beider Formeln, Spanne entsprechend weiter");
  }

  // ── 2. Alltag (NEAT) ueber den PAL-Faktor ─────────────────────────────────
  //
  // Die Stufe waehlt der ALLTAG, nicht der Tageszaehler: die Schritte der
  // absolvierten Einheiten sind schon als Training gezaehlt (siehe
  // PAL_STUFEN). Weniger als null bleibt nicht uebrig — dann war der Rest des
  // Tages eben sitzend.
  const hatSchritte = e.schritte != null && e.schritte > 0;
  const trainingsSchritte = e.einheiten.reduce((s, x) => s + (x.schritteImZaehler != null && x.schritteImZaehler > 0 ? x.schritteImZaehler : 0), 0);
  const alltagsSchritte = hatSchritte ? Math.max(0, e.schritte! - trainingsSchritte) : null;
  const stufe =
    alltagsSchritte != null
      ? PAL_STUFEN.find((s) => alltagsSchritte >= s.abSchritte) ?? PAL_STUFEN[PAL_STUFEN.length - 1]
      : null;
  const pal = stufe?.pal ?? PAL_OHNE_DATEN;
  const palLabel = stufe
    ? trainingsSchritte > 0 && hatSchritte
      ? `${stufe.label} (${alltagsSchritte} Schritte ohne Training — ${e.schritte} gezählt, rund ${Math.min(trainingsSchritte, e.schritte!)} davon in den Einheiten)`
      : `${stufe.label} (${e.schritte} Schritte)`
    : "normaler Alltag (keine Schrittzahl)";
  if (!stufe) annahmen.push("Keine Schrittzahl vorhanden — Alltagsanteil mit dem mittleren Richtwert gerechnet");
  const alltag = bmr * (pal - 1);

  // ── 3. Strukturierte Einheiten ───────────────────────────────────────────
  //
  // GEMESSEN SCHLAEGT GESCHAETZT. Die Uhr rechnet mit Herzfrequenz, Alter,
  // Gewicht und einem kalibrierten Modell; eine MET-Tabelle kann das nicht
  // einholen. An 25 echten Einheiten gemessen (03.09.2026) lag unsere
  // Schaetzung im Mittel 34.4 % neben der Uhr, und zwar mit System:
  //
  //   Laufen   -2 bis -8 %   (die ACSM-Gleichung mit Pace trifft)
  //   Rad     +26 bis +210 % (ohne Geschwindigkeit greift ein Richtwert, und
  //                           eine lockere Fahrt sieht darin aus wie eine
  //                           zuegige — 122 kcal gemessen, 378 geschaetzt)
  //   Kraft   -33 bis -62 %  (der Richtwert kennt weder Satzzahl noch Pausen)
  //
  // WARUM DER GRUNDUMSATZ ABGEZOGEN WIRD: Garmin liefert die GESAMTkalorien
  // der Einheit, also inklusive dessen, was der Koerper in dieser Zeit ohnehin
  // verbraucht haette. Dieser Anteil steckt bereits im Grundumsatz oben — ihn
  // stehen zu lassen waere genau die Doppelzaehlung, die der Kommentar an
  // dieser Funktion fuer den MET-Weg beschreibt.
  //
  // Dass es Gesamt- und nicht Aktivkalorien sind, ist aus den Daten
  // geschlossen und nicht dokumentiert: beim Laufen, wo die Schaetzung
  // zuverlaessig ist, liegt sie systematisch rund 7 % unter der Uhr — genau
  // die Groessenordnung des Grundumsatzanteils einer Trainingsstunde. Sollte
  // Garmin doch schon aktive Kalorien liefern, unterschaetzen wir um eben
  // diesen Anteil. Das ist die sichere Richtung: lieber etwas zu wenig
  // empfehlen als zu viel.
  let training = 0;
  const teile: string[] = [];
  // Summe der gemessenen Trainings-Kalorien — als Untergrenze fuer den
  // gemessenen Tageswert (siehe unten): ein Ring, der weniger zaehlt als das
  // eine Training des Tages, ist unvollstaendig, nicht die Wahrheit.
  let trainingGemessenAktiv = 0;
  for (const einheit of e.einheiten) {
    if (!(einheit.minuten > 0)) continue;
    const stunden = einheit.minuten / 60;
    const gemessen = einheit.gemesseneKcal;
    if (gemessen != null && gemessen > 0 && istPlausibleTrainingsKcal(gemessen, einheit.minuten, kg)) {
      trainingGemessenAktiv += einheit.kcalOhneGrundumsatz ? gemessen : Math.max(0, gemessen - (bmr / 24) * stunden);
      if (einheit.kcalOhneGrundumsatz) {
        // Apple meldet aktive Kalorien — der Ruheanteil ist schon draussen.
        training += gemessen;
        teile.push(`${einheit.titel} ${Math.round(einheit.minuten)} Min: ${Math.round(gemessen)} kcal aktiv laut Uhr (ohne Grundumsatzanteil gemeldet)`);
        continue;
      }
      // Grundumsatz-Anteil der Trainingszeit herausrechnen (siehe oben).
      const ruheAnteil = (bmr / 24) * stunden;
      const netto = Math.max(0, gemessen - ruheAnteil);
      training += netto;
      teile.push(
        `${einheit.titel} ${Math.round(einheit.minuten)} Min: ${Math.round(gemessen)} kcal laut Uhr, ` +
          `abzueglich ${Math.round(ruheAnteil)} kcal Grundumsatz = ${Math.round(netto)} kcal`,
      );
      continue;
    }
    const { met, quelle } = metFuerEinheit(einheit);
    const kcal = Math.max(0, met - 1) * kg * stunden;
    training += kcal;
    teile.push(
      `${einheit.titel} ${Math.round(einheit.minuten)} Min bei ${met.toFixed(1)} MET (${quelle}, geschaetzt) = ${Math.round(kcal)} kcal`,
    );
  }

  // ── 3b. Gemessener Tageswert schlaegt beide Schaetzungen ────────────────
  //
  // Apples Bewegen-Ring zaehlt Alltag und Training des ganzen Tages, ohne
  // Grundumsatz — also genau (alltag + training) hier. Plausibel heisst:
  // mindestens so viel wie das gemessene Training des Tages (sonst ist der
  // Ring noch nicht fertig gezaehlt) und nicht mehr als ein Ultra-Tag.
  let bewegung = alltag + training;
  let bewegungText =
    ` + Alltag ${Math.round(alltag)} kcal (${palLabel}, Faktor ${pal})` +
    (teile.length > 0 ? ` + Training ${Math.round(training)} kcal (${teile.join("; ")})` : " + kein strukturiertes Training");
  let alltagAus = alltag;
  let trainingAus = training;
  const aktiv = e.aktivKcalTag;
  if (aktiv != null && aktiv > 0 && aktiv <= 15000 && aktiv >= trainingGemessenAktiv) {
    bewegung = aktiv;
    // Fuer die Ausgabe: das Training behaelt seinen gemessenen Anteil, der
    // Rest ist Alltag — eine Aufteilung der gemessenen Summe, keine zweite
    // Schaetzung obendrauf.
    trainingAus = Math.min(aktiv, trainingGemessenAktiv);
    alltagAus = aktiv - trainingAus;
    bewegungText = ` + Bewegung ${Math.round(aktiv)} kcal (aktive Kalorien laut Uhr, Alltag und Training zusammen${
      teile.length > 0 ? `; davon Training ${Math.round(trainingAus)} kcal` : ""
    })`;
    annahmen.push("Alltag und Training aus den gemessenen aktiven Kalorien des Tages, nicht geschaetzt");
  }

  // ── 4. TEF ────────────────────────────────────────────────────────────────
  const zwischensumme = bmr + bewegung;
  const tefMitte = zwischensumme * ((TEF_ANTEIL_MIN + TEF_ANTEIL_MAX) / 2);
  const kcal = zwischensumme + tefMitte;

  // Spanne: Mifflin-Unsicherheit plus ggf. die Geschlechts-Unschaerfe.
  const spanne = kcal * MIFFLIN_UNSICHERHEIT + geschlechtUnsicherheit;
  const runde = (n: number) => Math.round(n / 50) * 50;

  const herleitung =
    `Grundumsatz ${Math.round(bmr)} kcal (${grundumsatzText})` +
    bewegungText +
    ` + Verdauung ${Math.round(tefMitte)} kcal`;

  return {
    kcal: Math.round(kcal),
    von: runde(kcal - spanne),
    bis: runde(kcal + spanne),
    grundumsatz: Math.round(bmr),
    grundumsatzFormel: cunningham ? "cunningham" : "mifflin",
    alltag: Math.round(alltagAus),
    training: Math.round(trainingAus),
    tef: Math.round(tefMitte),
    palFaktor: pal,
    palLabel,
    herleitung,
    annahmen,
  };
}

// ── Konsistenzregel (6.5, der eigentliche Bugfix) ──────────────────────────

/** Ab dieser Abweichung wird die g/kg-Vorgabe an den echten Bedarf angepasst. */
export const KONSISTENZ_TOLERANZ = 0.15;

/** Untergrenzen, die auch beim Nachjustieren nicht unterschritten werden. */
const PROTEIN_MIN_G_PRO_KG = 1.6;
const FETT_MIN_G_PRO_KG = 0.8;

export type Makros = { calories: number; carbs: number; protein: number; fat: number };

export type KonsistenzErgebnis = {
  makros: Makros;
  angepasst: boolean;
  /** Klartext, falls angepasst wurde — geht in die Begruendung fuer den Athleten. */
  hinweis: string;
};

/**
 * 6.5: "Die g/kg-Richtwerte fuer Kohlenhydrate/Protein duerfen nicht
 * unabhaengig von dieser TDEE-Berechnung ausgegeben werden."
 *
 * Weicht die Brennwert-Summe der vorgeschlagenen Makros um mehr als die
 * Toleranz vom gerechneten Bedarf ab, wird nachjustiert — und zwar ueber die
 * KOHLENHYDRATE. Das ist die fachlich richtige Stellschraube: Protein ist eine
 * Untergrenze (Muskelerhalt), Fett hat eine hormonelle Untergrenze, und
 * gerade die Kohlenhydrat-Spanne aus 13.1 ist die trainingsabhaengige
 * ("6-10 g/kg gilt fuer hochvolumige Tage" — genau der Satz, an dem der
 * gemeldete Fehler haengt).
 */
export function pruefeKonsistenz(makros: Makros, tdeeKcal: number, gewichtKg: number | null): KonsistenzErgebnis {
  const brennwert = makros.carbs * 4 + makros.protein * 4 + makros.fat * 9;
  if (!(tdeeKcal > 0) || !(brennwert > 0)) {
    return { makros, angepasst: false, hinweis: "" };
  }
  const abweichung = (brennwert - tdeeKcal) / tdeeKcal;
  if (Math.abs(abweichung) <= KONSISTENZ_TOLERANZ) {
    return { makros, angepasst: false, hinweis: "" };
  }

  const richtung = abweichung > 0 ? "zu hoch" : "zu niedrig";
  return {
    makros: kohlenhydrateTragenRest(makros, tdeeKcal, gewichtKg),
    angepasst: true,
    hinweis:
      `Die g/kg-Vorgabe lag ${Math.abs(Math.round(abweichung * 100))} % ${richtung} gegenüber dem gerechneten Tagesbedarf ` +
      `(${Math.round(brennwert)} statt ${Math.round(tdeeKcal)} kcal) und wurde über die Kohlenhydrate an die tatsächliche Tagesbelastung angepasst.`,
  };
}

/** Protein und Fett halten (mit ihren Untergrenzen), die Kohlenhydrate tragen die Differenz zum Bedarf. */
function kohlenhydrateTragenRest(makros: Makros, tdeeKcal: number, gewichtKg: number | null): Makros {
  const proteinMin = gewichtKg ? Math.round(PROTEIN_MIN_G_PRO_KG * gewichtKg) : 0;
  const fettMin = gewichtKg ? Math.round(FETT_MIN_G_PRO_KG * gewichtKg) : 0;
  const protein = Math.max(makros.protein, proteinMin);
  const fett = Math.max(makros.fat, fettMin);
  const restKcal = tdeeKcal - protein * 4 - fett * 9;
  const carbs = Math.max(0, Math.round(restKcal / 4));
  return { calories: Math.round(tdeeKcal), carbs, protein, fat: fett };
}

/**
 * Wie weit die GENANNTE Kalorienzahl vom gerechneten Bedarf abweichen darf —
 * nur Rundung. Die Zahl ist eine Kennzahl, keine Abwaegung.
 */
export const KALORIEN_TOLERANZ = 0.02;

/**
 * Der Tageswert, den der Athlet sieht, IST der gerechnete Bedarf.
 *
 * pruefeKonsistenz schaut nur auf die Makros: sie durften bis 15 % neben dem
 * Bedarf liegen, und die Kalorienzahl selbst wurde gar nicht verglichen. Das
 * Modell konnte also 3'600 kcal nennen, Makros fuer 3'100 liefern, und bei
 * einem gerechneten Bedarf von 2'900 blieb alles stehen — angezeigt wurden die
 * 3'600. Der Prompt sagt dem Modell zwar "verbindlich", aber ein Satz im
 * Prompt ist keine Pruefung.
 *
 * Deshalb zuerst die bisherige Makro-Regel, dann die Zahl selbst: liegt sie
 * mehr als die Rundung daneben, gilt die gerechnete, Protein und Fett bleiben
 * (mit ihren Untergrenzen), die Kohlenhydrate tragen die Differenz — wie bei
 * den Makros. Die Verteilung bleibt damit beim Modell, die Summe nicht.
 */
export function bindeAnBedarf(makros: Makros, tdeeKcal: number, gewichtKg: number | null): KonsistenzErgebnis {
  const k = pruefeKonsistenz(makros, tdeeKcal, gewichtKg);
  if (k.angepasst || !(tdeeKcal > 0)) return k;
  if (Math.abs(makros.calories - tdeeKcal) <= tdeeKcal * KALORIEN_TOLERANZ) return k;
  return {
    makros: kohlenhydrateTragenRest(makros, tdeeKcal, gewichtKg),
    angepasst: true,
    hinweis:
      `Genannt waren ${Math.round(makros.calories)} kcal, gerechnet sind ${Math.round(tdeeKcal)} kcal — es gilt die gerechnete Zahl, ` +
      "die Kohlenhydrate tragen die Differenz.",
  };
}

/**
 * Wieviel Kohlenhydrate an diesem Tag plausibel sind — 13.1 gibt 3-12 g/kg je
 * nach Belastung vor. Dient nur der Plausibilitaetspruefung, nicht der
 * Berechnung: den Wert bestimmt der Bedarf, nicht die Tabelle.
 */
export function kohlenhydratSpanne(gewichtKg: number | null): { min: number; max: number } | null {
  if (!gewichtKg || gewichtKg < 25) return null;
  return { min: Math.round(3 * gewichtKg), max: Math.round(12 * gewichtKg) };
}

/** Kurzfassung fuer den Coach-Kontext — bewusst knapp, das geht in jeden Prompt. */
export function renderTdee(t: TdeeErgebnis | TdeeNichtBerechenbar): string {
  if (t.kcal == null) return t.hinweis;
  return (
    `${t.von}-${t.bis} kcal (Grundumsatz ${t.grundumsatz}, Alltag ${t.alltag}, Training ${t.training}, Verdauung ${t.tef})` +
    (t.annahmen.length > 0 ? ` — ${t.annahmen.join("; ")}` : "")
  );
}

/** Level und Sportart gehen nicht in die Formel ein — nur fuer Typvertraeglichkeit exportiert. */
export type TdeeKontext = { sport: Sport; level: Level };
