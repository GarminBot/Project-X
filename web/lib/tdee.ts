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

import type { Level, Sport } from "./framework";
import { leseGeschlecht } from "./geschlecht";

/** Mifflin-St Jeor liegt laut Quelle bei ±10 % gegenueber indirekter Kalorimetrie. */
export const MIFFLIN_UNSICHERHEIT = 0.1;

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
 * Die Schrittzahl waehlt nur den EIMER, sie wird nicht aufsummiert. Das ist
 * Absicht: Garmin zaehlt Laufschritte mit, eine Summe wuerde die Laufeinheit
 * ein zweites Mal berechnen. Eine grobe Zuordnung kann diesen Fehler
 * konstruktionsbedingt nicht machen.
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
};

/**
 * Meldet diese Quelle die Trainingskalorien OHNE Grundumsatzanteil?
 *
 * Apple (HKWorkout.totalEnergyBurned) = aktive Kalorien. Garmin und Strava
 * = Gesamtkalorien (aus den Daten geschlossen, siehe berechneTdee). EINE
 * Stelle fuer die drei Aufrufer (nutritionStore, redsZufuhr, redsLage), damit
 * die Regel nicht dreimal kopiert und einmal vergessen wird.
 */
export function kcalOhneGrundumsatz(source: string | null | undefined): boolean {
  return (source ?? "").trim() === "Apple Health";
}

export type TdeeErgebnis = {
  /** Mittelwert in kcal. */
  kcal: number;
  /** Untere und obere Grenze der ausgegebenen Spanne. */
  von: number;
  bis: number;
  grundumsatz: number;
  alltag: number;
  training: number;
  tef: number;
  palFaktor: number;
  palLabel: string;
  /** Klartext-Herleitung fuer Kontext und /admin. */
  herleitung: string;
  /** Angaben, die fehlen und die Genauigkeit begrenzen. */
  annahmen: string[];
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
  { muster: /gehen|walk|spazier/i, met: 3.5 },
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

  // ── 1. Grundumsatz (Mifflin-St Jeor) ─────────────────────────────────────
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
  if (istMann) bmr = basis + 5;
  else if (istFrau) bmr = basis - 161;
  else {
    // Mitte beider Varianten, Spanne entsprechend geweitet — statt eines
    // stillschweigend unterstellten Geschlechts.
    bmr = basis + 5 - GESCHLECHT_DIFFERENZ_KCAL / 2;
    geschlechtUnsicherheit = GESCHLECHT_DIFFERENZ_KCAL / 2;
    annahmen.push("Geschlecht nicht hinterlegt — gerechnet mit dem Mittel beider Formeln, Spanne entsprechend weiter");
  }

  // ── 2. Alltag (NEAT) ueber den PAL-Faktor ─────────────────────────────────
  const stufe =
    e.schritte != null && e.schritte > 0
      ? PAL_STUFEN.find((s) => e.schritte! >= s.abSchritte) ?? PAL_STUFEN[PAL_STUFEN.length - 1]
      : null;
  const pal = stufe?.pal ?? PAL_OHNE_DATEN;
  const palLabel = stufe ? `${stufe.label} (${e.schritte} Schritte)` : "normaler Alltag (keine Schrittzahl)";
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
    `Grundumsatz ${Math.round(bmr)} kcal (Mifflin-St Jeor: ${kg} kg, ${cm} cm, ${alter} Jahre)` +
    bewegungText +
    ` + Verdauung ${Math.round(tefMitte)} kcal`;

  return {
    kcal: Math.round(kcal),
    von: runde(kcal - spanne),
    bis: runde(kcal + spanne),
    grundumsatz: Math.round(bmr),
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

  // Protein und Fett halten (mit ihren Untergrenzen), Kohlenhydrate tragen die
  // Differenz.
  const proteinMin = gewichtKg ? Math.round(PROTEIN_MIN_G_PRO_KG * gewichtKg) : 0;
  const fettMin = gewichtKg ? Math.round(FETT_MIN_G_PRO_KG * gewichtKg) : 0;
  const protein = Math.max(makros.protein, proteinMin);
  const fett = Math.max(makros.fat, fettMin);
  const restKcal = tdeeKcal - protein * 4 - fett * 9;
  const carbs = Math.max(0, Math.round(restKcal / 4));

  const richtung = abweichung > 0 ? "zu hoch" : "zu niedrig";
  return {
    makros: { calories: Math.round(tdeeKcal), carbs, protein, fat: fett },
    angepasst: true,
    hinweis:
      `Die g/kg-Vorgabe lag ${Math.abs(Math.round(abweichung * 100))} % ${richtung} gegenüber dem gerechneten Tagesbedarf ` +
      `(${Math.round(brennwert)} statt ${Math.round(tdeeKcal)} kcal) und wurde über die Kohlenhydrate an die tatsächliche Tagesbelastung angepasst.`,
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
