// Der Plan wird gegen die Realitaet gegengelesen, BEVOR der Athlet ihn glaubt.
//
// ── WARUM ────────────────────────────────────────────────────────────────────
// Abschnitt 6 nennt als Abschluss jeder Plan-Erstellung einen Sanity-Check:
// "Beides muss uebereinstimmen, bevor ein Plan als fertig gilt." Der Grund ist
// praktisch, nicht formal — ein Modell kann eine Zone korrekt AUSRECHNEN und
// trotzdem eine Zahl ausgeben, die der Athlet seit Monaten nicht laeuft. Genau
// das war der gemeldete Fehler.
//
// lib/trainingsRealitaet.ts stellt dem Modell die Wirklichkeit VOR der
// Erstellung hin. Diese Datei prueft DANACH, ob es sie benutzt hat. Beides
// zusammen, weil ein Prompt eine Bitte ist und eine Rechnung eine Aussage.
//
// ── LESEZEIT, NICHT SPEICHERZEIT ─────────────────────────────────────────────
// Die Befunde werden NICHT in die Datenbank geschrieben, sondern bei jedem
// Aufruf neu gerechnet — dieselbe Entscheidung wie beim Soll-Ist-Abgleich
// (getPlanAdherence). Ein gespeicherter Befund waere ab der naechsten
// synchronisierten Einheit veraltet, muesste invalidiert werden, und genau
// solche Invalidierungen sind in diesem Projekt schon mehrfach vergessen
// worden. Ausserdem gilt die Pruefung so sofort auch fuer Plaene, die vor
// diesem Code entstanden sind.
//
// ── WAS DIESE DATEI NICHT TUT ────────────────────────────────────────────────
// Sie korrigiert nichts. Ein Befund heisst "das passt nicht zusammen", nicht
// "der Plan ist falsch": eine bewusste Steigerung nach einer Pause, ein
// Trainingslager oder ein Wettkampf-Taper sehen von aussen wie ein Ausreisser
// aus. Automatisch nachzubessern hiesse, die Abwaegung zu ueberschreiben, die
// das Modell aus Wettkampf, Lager, Testwoche und Ueberlastung gerade getroffen
// hat. Deshalb: berichten, nicht mutieren.

import { decktFixenTerminAb, faelltAus, istWeicherVerstoss, pruefeVereinbarungen, type VereinbarungsArt } from "./skeleton";
import { ohneDokumentVerweise } from "./internesWissen";
import { zaehltZumUmfang } from "./pistentag";
import { classifySport, type SportBucket } from "./trainingLoad";
import { formatPace } from "./analyticsShaping";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";
import type { MakroUrheber, MakroWas, RegelEinheit, TrainingSkeleton } from "@/db/schema";
import type { Band, TrainingsRealitaet } from "./trainingsRealitaet";
import { pruefeTonalitaet, SCHWELLE_HINWEIS, SCHWELLE_WARNUNG, type TonTag } from "./tonalitaet";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { katalogAm, type BlockOption } from "./grundmodell";
import { zielwertBefunde, type Zielbaender } from "./zielBaender";
import { kontrollwertBefunde, type KontrollLage } from "./kontrollwert";
import { titelDerSportart } from "./freieSportart";
import { sportFamilie, TITEL_DER_FAMILIE } from "./sportFamilie";
import { arbeitszeitBefunde, type ArbeitszeitStand } from "./arbeitszeit";
import { pflichtterminBefunde, type PflichtTermin } from "./pflichttermin";
import { krankheitsVerstoss } from "./krankheitSperre";
import type { KrankheitsLage } from "./krankheit";
import { gemachteSlots, sperrBefund, type Sperre } from "./beschwerden";
import type { SportFamilie } from "./sportFamilie";
import { formenDerZeile, monotonieBefunde, type Disziplin, type FamilienWoche, type FamilienZeile } from "./einheitenFamilien";
import { fahrtageOhnePlanB } from "./fahrtagPlanB";
import { fahrtagTrotzAbsage } from "./verfuegbarkeit";
import { istMxEinheit } from "./mx";
import { planDosis } from "./reiz";
import { rennserieBefunde, type RennserieMarker } from "./rennserie";
import { abstandsVerstoesse, reizPlaetze, type AbstandKontext } from "./harteTage";
import { kraftVerstoesse, type KraftKontext } from "./kraftAbstand";
import { zielwerteImTest } from "./testOhneZiel";
import { einheitPasst, kraftVerbotenAm, regelVerstoesse, verbotenAm, type RegelLageHeute, type RegelZeile } from "./festeRegelnPruefung";
import { regelGiltAm } from "./festeRegeln";
import { mitKurzenDaten } from "./zeitformat";
import { folgeText, langeFolgen, type Folge } from "./folgetage";
import { folgeErlaubtAus, makroBefunde, makroWocheAm, type MakroBefund } from "./makroplan";
import { alleUmfangsVerstoesse } from "./lastJeSportart";
import { grenzeFuer, wochenMinuten, type UmfangKontext } from "./wochenumfang";

import type { Level, Sport } from "./framework";
import { litVarianteAus, vo2maxVarianteAus } from "./sessionVarianten";
import { ARM_PUMP_PRO_WOCHE, istArmPumpBaustein } from "./armPump";
import { istSprintPivotSport, type KraftPhase } from "./kraftphase";
import { PLYO_STUFEN, istPlyoEinheit, kontakteAus, plyoStufeAus, type PlyoRahmen } from "./plyometrie";
import { HYROX_HARTE_TAGE_MAX } from "./hyrox";
import {
  BLOCK_QUALITAET_MAX,
  BLOCK_VERTEILT_ABSTAND_TAGE,
  HARTE_TAGE_ABSTAND_TAGE,
  HARTE_TAGE_MAX,
  VO2MAX_SPAETESTENS_TAGE,
  blockwocheAm,
  vo2maxReizMitDosis,
  type MastersPruefKontext,
  type Vo2maxStand,
} from "./masters";
import { qualitaetBefund, istKraftZeile, kraftBefund, langerLaufBefund, sportBefunde, vo2maxBefund, wochenBilanzen, type SollFuerWoche, type WochenBilanz, type WochenZeile, mxLuecke } from "./wochenvertrag";

/** "Mo 16.11." — fuer die Texte an den Athleten. */
const kurzDatumSanity = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

// ── WAS VON EINEM BEFUND AUF DIE SEITE DES ATHLETEN DARF ─────────────────────
//
// Die Befunde haben zwei Leser. Der Coach bekommt sie im Kontext und handelt
// danach; ihr `text` ist deshalb oft ein Auftrag an ihn ("Vereinbar sie mit dem
// Athleten (update_athlete_settings: anker, streichreihenfolge)"). /plan zeigte
// bis zum 14.11.2026 jeden Befund ohne `athletenText` mit genau diesem Text —
// der Athlet las den Auftrag ans Modell samt Werkzeugnamen.
//
// Die Regel steht hier und nicht in der Seite, damit jede Anzeige dieselbe
// Antwort bekommt:
//   - `athletenText` ist fuer den Athleten geschrieben und gilt immer.
//   - Der Vergleich mit seinen eigenen Trainings (Tempo, Puls, Umfang, Dauer)
//     spricht ihn an ("real laeufst du …").
//   - Ein harter Fehler (fester Termin fehlt, eine Schranke ist gebrochen) und
//     eine verletzte Abmachung der Wochenstruktur (Warnung der Art "struktur")
//     betreffen etwas, das ER vereinbart hat.
//   - Alles andere ist ein Pruefhinweis an den Coach und bleibt dort.
// Dazu ein Netz gegen den naechsten Befund, der es vergisst: ein Text mit einer
// Kennung aus dem Code oder mit dem Athleten in der dritten Person geht nie hinaus.
const ATHLETEN_ARTEN: ReadonlySet<Befund["art"]> = new Set<Befund["art"]>(["tempo", "puls", "volumen", "dauer"]);
const INTERN_MUSTER = /[a-z]{3,}_[a-z_]{3,}|\b(?:dem|den|des|der|vom|zum|mit)\s+Athlet(?:en|in)?\b|\bDer\s+Athlet\b/;

/** Der Befund in den Worten fuer den Athleten — oder null, wenn er nur den Coach angeht. */
export function athletenZeile(b: Pick<Befund, "art" | "stufe" | "text" | "athletenText">): string | null {
  if (b.athletenText) return b.athletenText;
  const eigeneAbmachung = b.stufe === "fehler" || (b.art === "struktur" && b.stufe === "warnung");
  if (!ATHLETEN_ARTEN.has(b.art) && !eigeneAbmachung) return null;
  const text = ohneDokumentVerweise(b.text, { nackteAbschnitte: true });
  return INTERN_MUSTER.test(text) ? null : mitKurzenDaten(text);
}

export type Befund = {
  /** Womit der Athlet den Befund verknuepfen kann. */
  datum?: string;
  art: "tempo" | "puls" | "volumen" | "dauer" | "struktur" | "kontinuitaet" | "tonalitaet" | "intensitaet" | "kraft" | "umfang" | "test" | "zielwert" | "arbeitszeit" | "pflichttermin" | "gesundheit";
  /** Eine Zeile im Klartext, ohne Fachjargon. */
  text: string;
  /**
   * "hinweis" ist eine Auffaelligkeit, "warnung" ein klarer Widerspruch.
   *
   * "fehler" gibt es nur fuer EINEN Fall, und das Anforderungsdokument sagt
   * ihn woertlich: fehlt ein bestaetigter Fixtermin in der neu generierten
   * Woche komplett, "ist das ein harter Fehler, kein Grenzfall — Generierung
   * darf in diesem Fall nicht als abgeschlossen gelten". Genau dafuer gibt es
   * planUnvollstaendig() weiter unten.
   */
  stufe: "hinweis" | "warnung" | "fehler";
  /**
   * Nur bei Check 3: welche feste Vereinbarung verletzt ist. Die Planung
   * braucht das, um ein begruendbar fehlendes Paar (Taper, Deload) von einem
   * harten Verstoss zu unterscheiden — am Text liesse sich das nur raten.
   */
  vereinbarung?: VereinbarungsArt;
  /**
   * Nur bei den Wochen-Befunden (lib/wochenvertrag.ts): der Montag der Woche und
   * die Tage, an denen ein Eintrag den Befund beheben koennte. Der Neuaufbau
   * entscheidet daran, ob ein zweiter Versuch ihn loesen kann — am
   * Text liesse sich das nur raten.
   */
  woche?: string;
  behebbar?: string[];
  /**
   * Nur beim Abstand harter Tage (lib/harteTage.ts): das Paar, und der Tag, dessen harte
   * Einheit weichen kann. `ziel: null` heisst, beide Seiten stehen fest — das entscheidet
   * der Athlet, kein zweiter Versuch.
   */
  abstand?: { vor: string; nach: string; ziel: string | null };
  /**
   * Nur bei schwerer Beinkraft vor einer harten Einheit, an Folgetagen oder zu oft
   * (lib/kraftAbstand.ts): der Tag der Kraft und der Tag, den die letzte Sicherung
   * leicht machen darf (`netzZiel: null` heisst, sie steht fest).
   */
  kraftAbstand?: { art: "amFahrtag" | "vorReiz" | "folgetag" | "zuOft"; datum: string; reizDatum: string | null; netzZiel: string | null };
  /** Nur beim Makroplan (lib/makroplan.ts, Validator 27): was in der Woche ab `datum` abweicht. */
  vorgabe?: { was: MakroWas; soll: number; ist: number; zuViel: boolean; von?: MakroUrheber };
  /** Nur bei zu vielen Fahrtagen oder harten Tagen hintereinander (lib/folgetage.ts, Validator 28): die ganze Reihe. */
  folge?: { was: "mx" | "hart"; tage: string[] };
  /** Bricht eine feste Regel des Athleten (lib/festeRegeln.ts) — das Chat-Werkzeug prueft sie je Operation selbst. */
  festeRegel?: true;
  /** Der Befund kommt aus einer vereinbarten Wochenzahl (Skelett, wochenregeln). */
  wochenregel?: "qualitaet" | "vo2max" | "sport" | "langerLauf";
  /**
   * Bei wochenregel "sport": welche Sportart (SPORTS-Kennung) — /plan zeigt je Sportart einen Hinweis.
   * Bei art "umfang": die Sportart mit Stossbelastung, die allein zu viel traegt (lib/lastJeSportart.ts).
   */
  sport?: string;
  /** Nur bei art "umfang": so viele Minuten traegt die Woche (bei `sport`: in dieser Sportart) … */
  minuten?: number;
  /** … und hoechstens so viele duerfte sie tragen. */
  hoechstens?: number;
  /**
   * Nur bei R-85 (lib/rennserie.ts): Frische-Hierarchie oder Dirt-Bike-Pause, bei der
   * Frische dazu der Tag davor mit der harten Off-Bike-Einheit. Der Neuaufbau wertet diese
   * Befunde nicht hier, sondern ueber rennserieBefunde mit den Zeilen, die er aendern darf.
   */
  rennserie?: "frische" | "bikepause";
  vortag?: string;
  /** Derselbe Befund in den Worten des Athleten (Umlaute, keine Regelnummern) — fuer /plan. */
  athletenText?: string;
};

export type PruefbarerTag = {
  date: string;
  title: string;
  detail: string;
  durationMin?: number | null;
  /** Echte Arbeitszeit einer harten Einheit im Zielband (lib/reiz.ts) — daran haengt, ob sie als Reiz zaehlt. */
  arbeitMin?: number | null;
  sessionTyp?: string | null;
  /** planned_workouts.outcome — "ausgefallen" zaehlt nicht als Einheit (Wochenvertrag). */
  outcome?: string | null;
  /**
   * Tagesabschnitt und Startzeit — fuer die festen Vereinbarungen ueber
   * Anzahl und Tageszeit ("Mi keine Doppeleinheit", "Di nie vormittags").
   * Fehlen sie, prueft Check 3 nur die Anzahl der Zeilen je Tag.
   */
  slot?: string | null;
  startTime?: string | null;
  watchSport?: string | null;
  /**
   * Nur fuer Check 5 (Tonalitaet): eine vom Athleten vereinbarte Zeile wird
   * nicht bewertet. Das Feld stand zuerst nur in `vorwoche` — die Ausnahme
   * wirkte damit auf einer Seite, und ein gepinnter Tag der AKTUELLEN Woche
   * ging trotzdem in die Messung ein.
   */
  pinned?: boolean | null;
};

/**
 * Ab wann ein Zielband als Widerspruch gilt.
 *
 * Abschnitt 6 nennt "mehr als 10-15 %". Der untere Wert erzeugt einen Hinweis,
 * der obere eine Warnung — eine einzige Schwelle wuerde entweder zu viel
 * Rauschen oder zu wenig Signal liefern.
 */
const TOLERANZ_HINWEIS = 0.1;
const TOLERANZ_WARNUNG = 0.15;

/**
 * Wochenvolumen: die Progressionsregel erlaubt +10 %.
 *
 * Bewusst grosszuegiger geprueft (+25 % Hinweis, +40 % Warnung): die reale
 * Zahl ist ein Durchschnitt ueber acht Wochen und enthaelt Ruhewochen,
 * Krankheit und Ferien. Wer sie als harte Obergrenze naehme, wuerde nach jeder
 * Pause jede normale Wiederaufnahme anschlagen lassen.
 */
const VOLUMEN_HINWEIS = 1.25;
const VOLUMEN_WARNUNG = 1.4;

/**
 * Laengste Einheit gegen die bisher laengste.
 *
 * Die 30 % sind bewusst mehr als die Wochen-Progression: eine einzelne lange
 * Einheit steigert man in groesseren Schritten als das Gesamtvolumen. Ab 60 %
 * ist es keine Progression mehr, sondern ein Sprung ins Unbekannte — und der
 * Longrun ist die Einheit, bei der genau das am haeufigsten schiefgeht.
 */
const DAUER_HINWEIS = 1.3;
const DAUER_WARNUNG = 1.6;

/** Unter dieser Dauer sagt eine Einzeleinheit nichts ueber Progression. */
const MIN_RELEVANTE_DAUER = 30;

/**
 * Pace-Angaben aus dem Freitext.
 *
 * Verlangt ausdruecklich die Einheit (min/km oder /km) — ohne sie waere jedes
 * "6x800" und jede Uhrzeit ein Treffer. Ein Band ("4:30-4:45 min/km") liefert
 * beide Werte, eine Einzelangabe nur einen.
 */
function paceAus(text: string): number[] {
  const werte: number[] = [];
  const re = /(\d{1,2}):(\d{2})(?:\s*(?:-|–|—|bis)\s*(\d{1,2}):(\d{2}))?\s*(?:min\s*\/\s*km|\/\s*km)/gi;
  for (const m of text.matchAll(re)) {
    werte.push(Number(m[1]) + Number(m[2]) / 60);
    if (m[3]) werte.push(Number(m[3]) + Number(m[4]) / 60);
  }
  return werte.filter((v) => v > 2 && v < 15);
}

/**
 * Pulsangaben aus dem Freitext.
 *
 * Nur BAENDER ("130-150 bpm"), keine Einzelwerte: ein einzelner Puls im Text
 * ist haeufiger eine Schwellenangabe oder ein Rueckblick als ein Ziel, und ein
 * falscher Treffer waere hier besonders irrefuehrend.
 */
function pulsAus(text: string): number[] {
  const werte: number[] = [];
  const re = /(\d{2,3})\s*(?:-|–|—|bis)\s*(\d{2,3})\s*(?:bpm|S\/min|Schlaege|Schläge|Puls)/gi;
  for (const m of text.matchAll(re)) {
    werte.push(Number(m[1]), Number(m[2]));
  }
  return werte.filter((v) => v >= 60 && v <= 220);
}

/**
 * Intensitaetsband aus dem Session-Typ.
 *
 * Muss zur Einteilung in lib/trainingsRealitaet.ts passen, sonst vergleicht
 * die Pruefung Aepfel mit Birnen: dort trennt der Ø-Puls gegen die Schwelle,
 * hier der deklarierte Typ. Beide meinen dasselbe — "wie hart war/wird das".
 * Kraft, Ruhe, Fix und Wettkampf haben keine vergleichbare Pace und fallen
 * bewusst ganz heraus.
 */
function bandAusTyp(typ: string | null | undefined): Band | null {
  if (typ === "z1z2") return "locker";
  if (typ === "schwelle") return "moderat";
  if (typ === "hit") return "hart";
  return null;
}

/**
 * Nennt der Text eine Vorgabe fuer ein SEGMENT statt fuer die ganze Einheit?
 *
 * ── DER FEHLER, DEN DAS BEHEBT, WAR IN PRODUKTION LIVE ──────────────────────
 *
 * `g.medianPace` ist der Median ueber `avgPaceMinPerKm` GANZER Einheiten —
 * Ein- und Auslaufen eingerechnet. Der Plantext nennt bei einer
 * Intervalleinheit die Zielpace DER INTERVALLE. Das sind zwei verschiedene
 * Groessen, und `paceAus` greift jede Angabe im Text, wobei bewusst die am
 * weitesten abweichende gewinnt.
 *
 * An zwei von vier Produktionskonten gemessen, beide als "warnung":
 *
 *   "15 Min locker einlaufen, 4x4 Min bei Schwellenpace ~4:48/km ...
 *    3 Min Trabpause, 10 Min Auslaufen"
 *      -> "Zieltempo 4:48/km, real laeufst du 5:51/km"
 *
 * Der Plan ist richtig, die Meldung falsch: 4:48 gilt fuer 16 der 41 Minuten.
 * Beim zweiten Konto stand sogar im selben Satz, dass der Wert aus einem
 * Feldtest von vor einer Woche stammt.
 *
 * Es reicht NICHT, die Pruefung auf `z1z2` zu beschraenken — ein progressiver
 * Longrun oder Steigerungen am Ende einer lockeren Einheit sind ebenfalls
 * Segment-Vorgaben, und der Plan-Prompt verlangt ausdruecklich praezise
 * Baender ("4:52-5:04 min/km" statt "ca. 5 min/km"), erzeugt also gerade die
 * mehrfachen Angaben, an denen der Vergleich haengenbleibt.
 *
 * BEWUSST NICHT ERSETZT durch einen Vergleich gegen die hinterlegte
 * Schwellenpace: das waere die richtige Bezugsgroesse fuer ein Intervall, aber
 * `TrainingsRealitaet` traegt die Schwellenwerte nicht, und ein Check, der
 * hier stillschweigend etwas anderes vergleicht, waere schwerer zu
 * durchschauen als gar keiner. Was bleibt, ist die durchgehende Einheit — und
 * genau dort war der urspruenglich gemeldete Fehler ("locker geplant, aber zu
 * schnell vorgegeben").
 */
function nennteSegmentvorgabe(text: string): boolean {
  return (
    // Struktur: "6x1000m", "4×6 min"
    /\d+\s*[x×]\s*\d+/.test(text) ||
    // Abschnitts-Woerter. "steiger" statt "steigerung", weil der Text ebenso
    // "steigern" schreibt — an genau dieser Stelle ging die erste Fassung
    // durch.
    /intervall|steiger|beschleunig|trabpause|fahrtspiel|tempowechsel|wiederholung|antritt|sprint|pyramide|moto|zügig|zuegig|renntempo|marathonpace|wettkampftempo|mittelteil|schlussteil|diagonalen/i.test(
      text,
    ) ||
    // BEZUG statt Vorgabe: "bleib klar langsamer als deine Schwellenpace von
    // 4:30", "zum Vergleich: dein Feldtest ergab 4:15". Beides nennt eine
    // Pace, um sie ABZUGRENZEN — der zweite Fall war einer der beiden
    // Produktionsbefunde.
    /langsamer als|schneller als|nicht schneller|zum vergleich|feldtest|schwellenpace|schwellentempo|test ergab/i.test(
      text,
    )
  );
}

function sportAus(tag: PruefbarerTag): SportBucket {
  if (tag.watchSport === "running") return "run";
  if (tag.watchSport === "cycling") return "ride";
  if (tag.watchSport === "swimming") return "swim";
  return classifySport(tag.title);
}

const abweichung = (soll: number, ist: number) => Math.abs(soll - ist) / ist;

/**
 * Der eigentliche Abgleich.
 *
 * `realitaet` darf leer sein — dann gibt es schlicht nichts zu vergleichen und
 * die Funktion liefert eine leere Liste. Ein Athlet ohne Trainingshistorie
 * bekommt also keine Befunde statt falscher.
 */
export type PruefKontext = {
  /** Fuer Check 3: die bestaetigte Struktur (R-35). */
  skelett?: TrainingSkeleton | null;
  /**
   * Eine laufende Fundamentphase (lib/fundament.ts). Beim Wiedereinstieg gibt es
   * keine Formate ueber der Schwelle (11.4) — eine "hit"-Zeile ist dann ein Befund.
   */
  fundament?: {
    art: "einsteiger" | "wiedereinstieg";
    ohneUeberSchwelle: boolean;
    /** Wiedereinstieg: letzter Tag ohne Intensitaet (die ersten zwei Wochen) — null, wenn vorbei. */
    ohneIntensitaetBis?: string | null;
  } | null;
  /** Fuer Check 4: die Woche VOR dem Planungsfenster, aus planned_workouts. */
  vorwoche?: {
    date: string;
    durationMin?: number | null;
    arbeitMin?: number | null;
    sessionTyp?: string | null;
    /** Nur fuer Check 5 (Tonalitaet, Abschnitt 7) — die Kontinuitaets-Pruefung
     * rechnet mit Minuten und braucht den Text nicht. */
    title?: string | null;
    detail?: string | null;
    pinned?: boolean | null;
    outcome?: string | null;
    /** Tagesabschnitt und Startzeit: ohne sie stand die Kraft von gestern immer auf 20 Uhr (Pruefer-Befund 16.11.2026). */
    slot?: string | null;
    startTime?: string | null;
    watchSport?: string | null;
  }[];
  /**
   * Fuer Check 4 und die uebrigen Wochenvergleiche (Hyrox, Masters, Varianten,
   * Sprache): ein nachvollziehbarer Ausloeser fuer einen Sprung (Testwoche,
   * Deload, Taper, Lager, Krankheit). Ist einer gesetzt, ist eine Abweichung
   * BEABSICHTIGT und wird nicht gemeldet.
   *
   * Der Grund wird aus STRUKTUR gerechnet (lib/planPruefKontext.ts: Zyklus,
   * Wettkaempfe, Lager, Krankheit), nie aus dem Wortlaut des Phasen-Labels. Das
   * Label schreibt das Modell frei, und schon "Kraft-Retest" schaltete sechs
   * Pruefungen fuer bis zu 21 Tage ab (Audit 10.11.2026, P-1).
   */
  wechselGrund?: string | null;
  /**
   * Der Wochenvertrag (lib/wochenvertrag.ts) fuer Check 6 (R-51, Qualitaetsreize)
   * und Check 7 (R-66/R-68, Kraft): das SOLL je Kalenderwoche samt Ausnahmen.
   *
   * Kommt vom Aufrufer statt hier gerechnet zu werden, weil dafuer Sportart,
   * Level, Wochenstunden, Zyklus-Position, Wettkaempfe und Abmachungen noetig
   * sind — Werte, die planSanity sonst nirgends braucht. Ohne diesen Eintrag
   * laufen beide Checks nicht.
   */
  wochen?: {
    soll: SollFuerWoche;
    /** Der Ortstag des Aufrufers — vor ihm liegt das Vergangene. */
    heute: string;
    /** Tage mit aufgezeichneter Kraft (Aktivitaeten): die Wahrheit fuer alles vor heute. */
    kraftErledigt?: ReadonlySet<string> | null;
    /** Aufgezeichnete Einheiten mit Sportart — fuer die vereinbarten Sportarten vor heute (Wochenregel "sport"). */
    sportErledigt?: readonly { date: string; familie: import("./sportFamilie").SportFamilie | null; was?: string | null; durationMin?: number | null }[] | null;
    /** Hat `vorwoche` die vergangenen Zeilen der angebrochenen Woche geliefert? */
    vergangenesGeliefert?: boolean;
    gesperrteTage?: ReadonlySet<string>;
    /** Die Wettkampftage selbst: die Erholung danach gehoert nicht dem Netz. */
    renntage?: ReadonlySet<string>;
    gesperrteWochentage?: ReadonlySet<string>;
    /** Tage mit Motocross ausserhalb des Plans (aufgezeichnet, Rennen): dort nie Kraft (lib/kraftAbstand.ts). */
    fahrtage?: ReadonlySet<string>;
    /** Zeilen, die das Netz nicht anfassen darf (Anker des Skeletts). */
    geschuetzt?: (z: WochenZeile) => boolean;
    /** MX ausserhalb einer Rennserie: das Fenster der harten Einheiten je Zahl der Fahrtage (lib/planPruefKontext.ts mxFensterFuer). */
    mxFenster?: (fahrtage: number) => { min: number; max: number } | null;
  } | null;
  /** Fuer Check 7 (R-66/R-68): die Sportart entscheidet, ob ein Kraft-Slot erwartet wird. */
  sport?: Sport | null;
  /**
   * Die vereinbarte Blockphase von Rad/MTB (lib/grundmodell.ts wirksameBlockOption): in ihren
   * Wochen gilt das Zyklus-Budget statt des Katalogs nach Wochenstunden. Fehlt = keine.
   */
  blockOption?: BlockOption | null;
  /** Die Zielbaender aus dem letzten Test (lib/zielBaender.ts): jede Vorgabe einer Einheit liegt in ihrem Band. */
  zielbaender?: Zielbaender | null;
  /** Sein Puls bei einem Tempo oder einer Leistung (lib/kontrollwert.ts): Vorgabe und Kontrollwert passen zusammen. */
  kontrolle?: KontrollLage | null;
  /** Die Pflichttermine von Dritten (lib/pflichttermin.ts): die zwei Tage davor ohne harte Einheit. */
  pflichttermine?: readonly PflichtTermin[];
  /** Validator 21 (lib/krankheitSperre.ts): die Krankheitslage von heute. null = nicht bekannt. */
  krankheit?: { lage: KrankheitsLage; hauptsport: string | null; heuteGemacht: ReadonlyMap<SportFamilie, number> } | null;
  /** Validator 22 und 23 (lib/beschwerden.ts, lib/beschwerdeRueckkehr.ts): was gemeldete Beschwerden heute sperren. */
  beschwerden?: { sperre: Sperre; hauptsport: string | null; heuteGemacht: ReadonlyMap<SportFamilie, number> } | null;
  /** Die Verfuegbarkeit je Fahrtag (lib/verfuegbarkeit.ts): an einem abgesagten Tag kein Fahrtag. Fehlt = keine. */
  verfuegbarkeit?: unknown;
  /**
   * Die Einheitenfamilien (lib/einheitenFamilien.ts), nur fuer Laufen und Rad: die vergangenen
   * Zeilen der letzten drei Wochen (Monotonie am selben Wochentag), die Wochen ohne Pflicht fuer
   * Antritt und Sprint und je Kalenderwoche, was die Familien verlangen (Auftrag an den Neuaufbau).
   */
  familien?: {
    disziplinen: readonly Disziplin[];
    vergangen: readonly FamilienZeile[];
    antrittAusgenommen: (montag: string) => boolean;
    wochen: (von: string, bis: string) => FamilienWoche[];
  } | null;
  /**
   * Die zuletzt erreichte Arbeitszeit je Reizart (lib/arbeitszeit.ts), ob die Stufen des Deltas
   * gelten (Rad, MTB) und welche Wochen eine Ausnahme der Qualitaet haben. Fehlt im Chat (er
   * kennt keine vergangenen Planzeilen) und ohne Ausdauerkern.
   */
  arbeitszeit?: { stand: ArbeitszeitStand; stufen: boolean; ausnahmeAm: (montag: string) => boolean } | null;
  /** Fuer Check 7: die Kraftphase (lib/kraftphase.ts). "erhalt" macht aus dem Hinweis eine Warnung. */
  kraftphase?: KraftPhase | null;
  /** Fuer Check 8 (R-67): welche Plyometrie-Stufe erlaubt ist. */
  plyo?: PlyoRahmen | null;
  /** Fuer Check 10 (R-83): Masters-Rahmen, Zyklus und Stand des VO2max-Reizes (lib/masters.ts). */
  masters?: MastersPruefKontext | null;
  /**
   * VO2max-Erhalt fuer alle mit Ausdauerkern OHNE Masters-Rahmen (lib/masters.ts vo2maxPflichtAus,
   * seit dem 16.11.2026): der Stand des letzten Reizes aus den vergangenen Planzeilen. null = gilt
   * nicht, Masters (Check 10 prueft dort), oder keine Vergangenheit bekannt (Chat).
   */
  vo2maxErhalt?: { stand: Vo2maxStand } | null;
  /** Fuer Check 11 (R-84): das Level entscheidet, welche Varianten erlaubt sind. */
  varianten?: { level: Level } | null;
  /**
   * Fuer Check 3 (Doppeltage): die Leistungsklasse des Profils. Waehrend der
   * Fundamentphase rechnen Zyklus und Varianten wie fuer Einsteiger, die
   * Vereinbarungen nicht: Neuaufbau und Edit-Werkzeug pruefen sie mit
   * dem Level des Profils, und /plan muss dasselbe sehen. Fehlt = varianten.level.
   */
  leistungsLevel?: Level;
  /** Fuer Check 3: Wettkampftage — dort ist ein fehlendes Paar keine Abweichung. */
  wettkampfDaten?: ReadonlySet<string>;
  /** R-85: die Marker der MX-Rennserien — fuer die Dirt-Bike-Pause nach einer Serie (lib/rennserie.ts). */
  rennserien?: readonly RennserieMarker[];
  /**
   * Der Abstand harter Tage (lib/harteTage.ts): Mindestabstand, Blockwochen, Ausnahmen,
   * die harten festen Termine des Skeletts und die aufgezeichneten harten Tage. `heute`
   * und die Wettkampftage kommen aus `wochen`. Ohne den Eintrag laeuft die Pruefung nicht.
   */
  abstand?: Omit<AbstandKontext, "heute" | "renntage"> | null;
  /**
   * Schwere Beinkraft und die harte Einheit (lib/kraftAbstand.ts): ob Kraft der Sport
   * selbst ist (dann gelten Folgetage und Wochenzahl nicht) und welche Tage einen festen
   * Termin des Skeletts tragen, dazu die Fahrtage, die nicht im Plan stehen (aufgezeichnet
   * oder MX-Rennen). Der Rest kommt aus `abstand`. Ohne den Eintrag laeuft die Pruefung nicht.
   */
  kraftAbstand?: Pick<KraftKontext, "ohneHaeufigkeit" | "fixTag" | "fixTagOhneMx" | "fahrtage"> | null;
  /**
   * Der Wochenumfang aus dem Ist (lib/wochenumfang.ts): der reale Schnitt seiner letzten
   * normalen Wochen, die Minuten der vergangenen Tage, Entlastungswochen und Ausnahmen.
   * `heute` kommt aus `wochen`. Steht er (mit Schnitt), ersetzt seine Pruefung die alte
   * Volumen-Pruefung gegen den Acht-Wochen-Schnitt.
   */
  umfang?: Omit<UmfangKontext, "heute"> | null;
};

export function pruefePlan(
  plan: PruefbarerTag[],
  realitaet: TrainingsRealitaet,
  ctx: PruefKontext = {},
): Befund[] {
  const befunde: Befund[] = [];

  // Die Wochenzahlen (Kraft, Qualitaetsreize) werden EINMAL je Kalenderwoche
  // gerechnet und von drei Pruefungen gelesen. Die vergangenen Zeilen der
  // angebrochenen Woche stehen in `vorwoche`: ohne sie wuerde eine Kraft vom
  // Dienstag am Donnerstag als fehlend gemeldet.
  const bilanzen = wochenBilanzenFuer(plan, ctx);

  // Die Struktur-Pruefungen brauchen KEINE Trainingshistorie — sie vergleichen
  // den Plan mit einer Vereinbarung, nicht mit gemessenen Werten. Sie laufen
  // deshalb VOR dem Ausstieg unten, sonst faenden sie bei einem neuen Athleten
  // nie statt.
  befunde.push(...pruefeStruktur(plan, ctx));
  befunde.push(...pruefeKontinuitaet(plan, ctx));
  befunde.push(...pruefeSprache(plan, ctx));
  befunde.push(...pruefeQualitaetsreize(plan, ctx, bilanzen));
  befunde.push(...pruefeVo2maxBlock(ctx, bilanzen));
  befunde.push(...pruefeSportarten(ctx, bilanzen));
  befunde.push(...pruefeLangerLauf(ctx, bilanzen));
  befunde.push(...pruefeKraft(plan, ctx, bilanzen));
  befunde.push(...pruefePlyo(plan, ctx));
  befunde.push(...pruefeHyroxDichte(plan, ctx));
  befunde.push(...pruefeMasters(plan, ctx));
  befunde.push(...pruefeVo2maxErhalt(plan, ctx));
  befunde.push(...pruefeVarianten(plan, ctx));
  befunde.push(...pruefeFamilien(plan, ctx, bilanzen));
  befunde.push(...pruefePlanB(plan, ctx));
  befunde.push(...pruefeVerfuegbarkeit(plan, ctx));
  befunde.push(...pruefeArmPump(plan, ctx, bilanzen));
  befunde.push(...pruefeFundament(plan, ctx));
  befunde.push(...pruefeRennserie(plan, ctx));
  befunde.push(...pruefeAbstand(plan, ctx));
  befunde.push(...pruefeKraftAbstand(plan, ctx));
  befunde.push(...pruefeFesteRegeln(plan, ctx));
  befunde.push(...pruefeMakroplan(plan, ctx));
  befunde.push(...folgetageBefunde(plan, ctx).map(({ folge, text }) => ({ datum: folge.tage[folge.tage.length - 1], art: "intensitaet" as const, stufe: "warnung" as const, text, folge: { was: folge.was, tage: folge.tage } })));
  befunde.push(...pruefeUmfang(plan, ctx));
  befunde.push(...pruefeTestOhneZiel(plan, ctx));
  befunde.push(...pruefeZielwerte(plan, ctx));
  befunde.push(...pruefeArbeitszeit(plan, ctx));
  befunde.push(...pruefePflichttermine(plan, ctx));
  befunde.push(...pruefeKrankheit(plan, ctx));
  befunde.push(...pruefeBeschwerden(plan, ctx));

  if (realitaet.einheiten === 0) return befunde;

  const gruppe = (sport: SportBucket, band: Band) =>
    realitaet.gruppen.find((g) => g.sport === sport && g.band === band);

  // ── 1. Zielbaender gegen die realen Mediane ───────────────────────────────
  for (const tag of plan) {
    const band = bandAusTyp(tag.sessionTyp);
    if (!band) continue;
    const sport = sportAus(tag);
    const g = gruppe(sport, band);
    if (!g) continue;
    // OHNE gemessenen Schwellenpuls FUER DIESE SPORTART ist die Einteilung in
    // locker/moderat/hart keine echte Klassifikation, und ihr Median damit
    // keine Zielgroesse.
    //
    // An einem Produktionskonto nachgestellt: Rad-Athlet ohne `lthrRide`, also
    // greift der LAUF-Schwellenwert. Rad-Puls liegt bei gleicher relativer
    // Intensitaet systematisch tiefer — Pendelfahrten, Rekom und Grundlage
    // landen gemeinsam in "locker", Median 112-121 bpm. Der Plan gab
    // "Ø Puls 130-145 bpm" vor, was fuer diesen Athleten richtig ist, und
    // bekam VIER fast wortgleiche Warnungen. Aufloesen liesse sich das nur,
    // indem man das Ziel auf den Mischwert senkt — also den Plan
    // verschlechtert.
    //
    // Fuer die LASTRECHNUNG bleibt der Ersatzwert richtig; dort ist ein grober
    // Wert besser als keiner. Fuer einen Soll-Ist-Vergleich ist er es nicht.
    if (g.schwellenBasis !== "gemessen") continue;
    const text = `${tag.title} ${tag.detail}`;
    // Nennt der Text eine SEGMENT-Vorgabe, ist er hier nicht vergleichbar —
    // siehe nennteSegmentvorgabe(). Der Tag faellt ganz heraus, fuer Tempo
    // wie fuer Puls: beide Angaben gelten dann dem Intervall, nicht der
    // Einheit.
    if (nennteSegmentvorgabe(text)) continue;

    if (g.medianPace) {
      // DER AM BESTEN PASSENDE WERT ENTSCHEIDET, nicht der am weitesten
      // abweichende.
      //
      // Hier stand die Umkehrung, mit der Begruendung: "ein Band, dessen eine
      // Haelfte passt und dessen andere um 30 % danebenliegt, ist trotzdem
      // falsch gesetzt." Das stimmt fuer ein BAND — nur kann `paceAus` ein
      // Band nicht von zwei getrennten Angaben unterscheiden, und getrennte
      // Angaben sind der Normalfall, weil der Plan-Prompt Struktur UND
      // praezise Baender verlangt.
      //
      // Gemessen an konstruierten, aber realistischen Texten (alle z1z2,
      // Historie 14x locker @ 5:54/km): "90 Min ruhig bei 5:35-5:50, die
      // letzten 20 Min auf Marathonpace 4:55" wurde als Warnung gemeldet,
      // obwohl 5:35-5:50 exakt die Realitaet trifft. Sechs von sieben
      // Formulierungen dieser Art schlugen falsch an.
      //
      // Umgekehrt gilt: nennt der Text ueberhaupt eine Pace, die zur Realitaet
      // passt, ist die Einheit richtig kalibriert — die uebrigen Angaben
      // gehoeren zu einem Abschnitt oder sind ein Bezug ("dein Feldtest ergab
      // 4:15"). Der Preis ist ein sinnlos weites Band, das jetzt durchgeht.
      // Das ist der seltenere und harmlosere Fehler.
      const paces = paceAus(text);
      const bester = paces.reduce<number | null>(
        (m, p) => (m === null || abweichung(p, g.medianPace!) < abweichung(m, g.medianPace!) ? p : m),
        null,
      );
      if (bester !== null) {
        const d = abweichung(bester, g.medianPace);
        const schlimmster = bester;
        if (d > TOLERANZ_HINWEIS) {
          befunde.push({
            datum: tag.date,
            art: "tempo",
            stufe: d > TOLERANZ_WARNUNG ? "warnung" : "hinweis",
            text: `${tag.title}: Zieltempo ${formatPace(schlimmster)}, real laeufst du in dieser Intensitaet aber ${formatPace(g.medianPace)} (${g.anzahl} Einheiten).`,
          });
        }
      }
    }

    if (g.medianHf) {
      // Dieselbe Umkehrung wie beim Tempo, aus demselben Grund.
      const pulse = pulsAus(text);
      const schlimmster = pulse.reduce<number | null>(
        (m, p) => (m === null || abweichung(p, g.medianHf!) < abweichung(m, g.medianHf!) ? p : m),
        null,
      );
      if (schlimmster !== null) {
        const d = abweichung(schlimmster, g.medianHf);
        if (d > TOLERANZ_HINWEIS) {
          befunde.push({
            datum: tag.date,
            art: "puls",
            stufe: d > TOLERANZ_WARNUNG ? "warnung" : "hinweis",
            text: `${tag.title}: Zielpuls ${schlimmster} bpm, real liegst du in dieser Intensitaet bei ${g.medianHf} bpm.`,
          });
        }
      }
    }
  }

  // ── 2. Wochenvolumen ──────────────────────────────────────────────────────
  // Kalenderwochen, nicht 7er-Bloecke ab heute: der Athlet denkt und plant in
  // Wochen, und die reale Zahl ist ebenfalls ein Wochenwert.
  const wochen = new Map<string, number>();
  for (const tag of plan) {
    if (!tag.durationMin || !zaehltZumUmfang({ title: tag.title })) continue;
    const key = kalenderwoche(tag.date);
    // Ein unlesbares Datum kommt aus der Datenbank, nicht aus dem Code — und
    // diese Funktion laeuft beim Rendern von /plan. Ein Wurf hier waere eine
    // Fehlerseite statt eines Plans, wegen einer Nebenrechnung. Der Tag faellt
    // aus der Volumen-Summe, alles andere bleibt.
    if (!key) continue;
    wochen.set(key, (wochen.get(key) ?? 0) + tag.durationMin);
  }
  // Steht der Wochenumfang aus dem Ist (lib/wochenumfang.ts), gilt er: eine zweite Zahl
  // gegen einen anderen Schnitt widerspraeche ihm im selben Gespraech.
  if (realitaet.minutenProWoche > 0 && umfangKontextAus(ctx)?.schnitt.minuten == null) {
    for (const [key, minuten] of wochen) {
      const faktor = minuten / realitaet.minutenProWoche;
      if (faktor > VOLUMEN_HINWEIS) {
        befunde.push({
          art: "volumen",
          stufe: faktor > VOLUMEN_WARNUNG ? "warnung" : "hinweis",
          text: `Woche ab ${key}: ${Math.round(minuten)} Min geplant, real trainierst du ${realitaet.minutenProWoche} Min/Woche — das sind ${Math.round((faktor - 1) * 100)} % mehr.`,
        });
      }
    }
  }

  // ── 3. Laengste Einheit ───────────────────────────────────────────────────
  if (realitaet.laengsteEinheitMin >= MIN_RELEVANTE_DAUER) {
    // Ein Tag auf der Piste ist auch hier keine lange Einheit: das Ist nebenan kennt ihn nicht (R-156).
    const laengste = plan.filter((t) => zaehltZumUmfang({ title: t.title })).reduce<PruefbarerTag | null>(
      (m, t) => ((t.durationMin ?? 0) > (m?.durationMin ?? 0) ? t : m),
      null,
    );
    const dauer = laengste?.durationMin ?? 0;
    if (dauer >= MIN_RELEVANTE_DAUER) {
      const faktor = dauer / realitaet.laengsteEinheitMin;
      if (faktor > DAUER_HINWEIS) {
        befunde.push({
          datum: laengste!.date,
          art: "dauer",
          stufe: faktor > DAUER_WARNUNG ? "warnung" : "hinweis",
          text: `${laengste!.title}: ${dauer} Min geplant, deine bisher laengste Einheit waren ${realitaet.laengsteEinheitMin} Min.`,
        });
      }
    }
  }

  return befunde;
}

/**
 * Check 3: Session-Typ-Verteilung gegen das Trainingsskelett (R-35).
 *
 * Das Anforderungsdokument ist hier ungewoehnlich deutlich: fehlt ein
 * bestaetigter Fixtermin in der neu generierten Woche komplett, "ist das ein
 * harter Fehler, kein Grenzfall". Deshalb `stufe: "fehler"` statt "warnung" —
 * und deshalb prueft es PRO WOCHE, nicht pro Fenster: ein Termin, der in Woche
 * eins steht und in Woche zwei fehlt, ist genau der gemeldete Praxisfall.
 *
 * Eine Ausschlussregel ("freitags nie Schwelle") ist dagegen eine Warnung: der
 * Tag hat stattgefunden, nur mit der falschen Intensitaet.
 */
function pruefeStruktur(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const s = ctx.skelett;
  if (!s) return [];
  const befunde: Befund[] = [];

  // Nach Kalenderwoche gruppieren; eine angeschnittene Woche zaehlt nicht mit,
  // sonst meldet jeder Planungsstart am Mittwoch alle Mo/Di als "fehlend".
  const wochen = new Map<string, PruefbarerTag[]>();
  for (const tag of plan) {
    const key = kalenderwoche(tag.date);
    if (!key) continue;
    (wochen.get(key) ?? wochen.set(key, []).get(key)!).push(tag);
  }

  // Die Raender des Planungsfensters. Sie entscheiden, ob ein fehlender Tag
  // eine AUSLASSUNG ist oder einfach ausserhalb des geplanten Zeitraums liegt.
  const daten = plan.map((t) => t.date).sort();
  const erster = daten[0];
  const letzter = daten[daten.length - 1];

  for (const [woche, tage] of wochen) {
    for (const e of s.eintraege) {
      if (e.rolle !== "fix" && !e.anker) continue;

      // WICHTIG — hier stand vorher `if (!tageImPlan.has(e.tag)) continue`,
      // also genau die Umkehrung dessen, was die Regel leisten soll: fehlte
      // der fixe Dienstag KOMPLETT, wurde nichts gemeldet; gemeldet wurde nur,
      // wenn der Tag existierte und falsch belegt war. Der schwerere Fall —
      // der Termin ist ersatzlos verschwunden — fiel damit durch, und das ist
      // genau der vom Athleten gemeldete Fall ("Social Ride fiel nach einer
      // Woche weg"). Im Browser-Testat aufgefallen, nicht im Unit-Test: dort
      // lag der Tag immer im Plan.
      //
      // Der urspruengliche Zweck des Guards bleibt erhalten, nur praeziser:
      // eine angeschnittene Woche soll nicht ihre Tage VOR dem Planungsstart
      // als fehlend melden. Entscheidend ist also das DATUM im Fenster, nicht
      // ob eine Planzeile existiert.
      const tagesDatum = datumImWochentag(woche, e.tag);
      if (!tagesDatum || tagesDatum < erster || tagesDatum > letzter) continue;

      const anDemTag = tage.filter((t) => weekdayShortZurich(t.date) === e.tag);

      // R-61: eine Ankereinheit wird NIE gestrichen. Fehlt der Tag oder steht
      // dort ein Ruhetag, ist das derselbe harte Fehler wie ein fehlender
      // Fixtermin — es sei denn, der Athlet hat den Tag selbst geleert
      // (pinned): dann war es seine Entscheidung, nicht die des Plans.
      if (e.rolle !== "fix") {
        if (anDemTag.some((t) => t.pinned)) continue;
        const traegtEinheit = anDemTag.some((t) => t.sessionTyp !== "ruhe" && !/ruhetag|regeneration ohne/i.test(t.title));
        if (!traegtEinheit) {
          befunde.push({
            datum: tagesDatum,
            art: "struktur",
            stufe: "fehler",
            text: `Ankereinheit (${e.tag}${e.slot ? " " + e.slot : ""}, ${tagesDatum}) fehlt im Plan — sie ist als Anker vereinbart und wird nie gestrichen (R-61). Bei knapper Woche fallen die Streich-Einheiten, nicht der Anker.`,
          });
        }
        continue;
      }

      // EIN ABGESAGTER TERMIN FEHLT NICHT. Faellt der feste Termin an diesem Datum
      // aus (TrainingSkeleton.ausfaelle, vom Coach ueber fixFaelltAus eingetragen),
      // erzwingt ihn die Normalisierung dort nicht mehr — und diese Pruefung meldete
      // ihn bis zum 14.11.2026 trotzdem als "fest vereinbart, darf nicht wegfallen":
      // ein mit Grund abgesagter Termin stand als harter Fehler auf /plan und machte
      // den Plan "unvollstaendig". Dieselbe Frage wie in lib/planNormalize.ts.
      if (faelltAus(s, tagesDatum, e)) continue;
      // Ein FREIWILLIGER Termin ("Matchli (freiwillig)") darf fehlen: ob er diese
      // Woche drin steht, entscheidet die Planung (lib/planNormalize.ts erzwingt ihn
      // aus demselben Grund nicht).
      if (e.freiwillig) continue;

      const abgedeckt = anDemTag.some(
        // DIESELBE Frage wie in lib/planNormalize.ts, und seit diesem Commit
        // auch dieselbe Antwort. Hier stand eine eigene Fassung, die nur den
        // Hinweis-Kern kannte: ein Skeletteintrag mit Sportart, aber ohne
        // Hinweis galt der Normalisierung als abgedeckt (sie ergaenzte also
        // nichts) und dieser Pruefung als fehlend — gemeldet als "fehler", die
        // einzige harte Stufe, an der planUnvollstaendig haengt.
        (t) => decktFixenTerminAb(t, e),
      );
      if (!abgedeckt) {
        befunde.push({
          datum: tagesDatum,
          art: "struktur",
          stufe: "fehler",
          text:
            anDemTag.length === 0
              ? `${e.hinweis ?? "Fester Termin"} (${e.tag}, ${tagesDatum}) fehlt im Plan — der Termin ist fest vereinbart und darf nicht wegfallen.`
              : `${e.hinweis ?? "Fester Termin"} (${e.tag}) fehlt in der Woche ab ${woche} — der Termin ist fest vereinbart und darf nicht wegfallen.`,
        });
      }
    }

    // R-61: jeder Plan benennt 1-2 Ankereinheiten. Traegt das Skelett keine,
    // muss der Plan sie selbst markieren ("Ankereinheit" im detail) — sonst
    // gibt es bei knapper Woche keine vereinbarte Reihenfolge, nur eine
    // Tagesentscheidung. Einmal je Woche, als Hinweis.
    if (!s.eintraege.some((e) => e.anker) && tage.length >= 5 && !tage.some((t) => /ankereinheit|\banker\b/i.test(`${t.title} ${t.detail}`))) {
      befunde.push({
        datum: tage.map((t) => t.date).sort()[0],
        art: "struktur",
        stufe: "hinweis",
        text: `Woche ab ${woche}: keine Ankereinheit benannt — jede Woche braucht 1-2 Ankereinheiten (R-61; werden nie gestrichen) und eine vorab vereinbarte Streichreihenfolge. Vereinbar sie mit dem Athleten (update_athlete_settings: anker, streichreihenfolge).`,
      });
    }

    for (const a of (s.ausschluesse ?? []).filter((x) => x.was === "intensitaet")) {
      const verletzt = tage.filter((t) => weekdayShortZurich(t.date) === a.tag && HARTE_TYPEN.has(t.sessionTyp ?? ""));
      for (const t of verletzt) {
        befunde.push({
          datum: t.date,
          art: "struktur",
          stufe: "warnung",
          text: `${t.title} am ${a.tag} (${t.date}): an diesem Tag war "keine harte Einheit" vereinbart.`,
        });
      }
    }
  }

  // ── ANZAHL UND TAGESZEIT (Doppeltag, "hoechstens eine", "nie vormittags") ─
  //
  // Eine Einheit vor 12 Uhr an einem Tag, an dem der Athlet nicht kann, oder
  // eine zweite Einheit an einem Tag, an dem er keine zweite schafft, findet
  // nicht statt — das ist derselbe harte Fall wie ein fehlender Fixtermin,
  // deshalb "fehler". Ein fehlendes Paar an einem vereinbarten Doppeltag ist
  // eine Warnung: der Tag findet statt, nur mit weniger als abgemacht, und
  // Taper, Gate oder Lager duerfen das begruenden (R-35).
  for (const v of pruefeVereinbarungen(s, plan, ctx.leistungsLevel ?? ctx.varianten?.level ?? "amateur", { ohnePaar: ctx.wettkampfDaten })) {
    befunde.push({ datum: v.datum, art: "struktur", stufe: istWeicherVerstoss(v.art) ? "warnung" : "fehler", text: v.text, vereinbarung: v.art });
  }
  return befunde;
}

const HARTE_TYPEN = QUALITAET_SESSION_TYPEN;

/** Deckt der Titel den vereinbarten Termin ab? Nur der Titel, nicht die Prosa. */
/**
 * Check 4: die neue Zyklus-Woche gegen die vorherige.
 *
 * "Sprunghafte, unbegruendete Aenderungen zur Vorwoche erkennen — nur bei
 * nachvollziehbarem Auslöser abweichen, sonst Kontinuitaet wahren."
 *
 * Bewusst nur ZWEI grobe Groessen (Umfang und Anzahl Einheiten): eine feinere
 * Pruefung wuerde jede normale Umverteilung anschlagen lassen, und der Plan
 * SOLL sich von Woche zu Woche unterscheiden — nur nicht sprunghaft.
 */
function pruefeKontinuitaet(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const vor = ctx.vorwoche ?? [];
  if (vor.length === 0) return [];
  // Ein bekannter Auslöser macht den Sprung zur Absicht — dann ist die
  // Abweichung das gewuenschte Verhalten, nicht ein Befund.
  if (ctx.wechselGrund) return [];

  // Die erste VOLLSTAENDIGE Woche des Fensters. Eine angeschnittene taugt nicht
  // zum Vergleich — sie ist per Konstruktion kleiner.
  const wochen = new Map<string, PruefbarerTag[]>();
  for (const t of plan) {
    const key = kalenderwoche(t.date);
    if (!key) continue;
    (wochen.get(key) ?? wochen.set(key, []).get(key)!).push(t);
  }
  const ersteVolle = [...wochen.entries()].sort(([a], [b]) => a.localeCompare(b)).find(([, t]) => t.length >= 5);
  if (!ersteVolle) return [];
  const [woche, tage] = ersteVolle;

  // Ein Tag auf der Piste ist kein Sprung im Umfang (R-156).
  const min = (t: { title?: string | null; durationMin?: number | null }) => (zaehltZumUmfang({ title: t.title }) ? (t.durationMin ?? 0) : 0);
  const minutenNeu = tage.reduce((s, t) => s + min(t), 0);
  const minutenAlt = vor.reduce((s, t) => s + min(t), 0);
  const einheitenNeu = tage.filter((t) => min(t) > 0).length;
  const einheitenAlt = vor.filter((t) => min(t) > 0).length;

  const befunde: Befund[] = [];
  if (minutenAlt > 0) {
    const faktor = minutenNeu / minutenAlt;
    // +/- 40 %: die Progressionsregel erlaubt +10 %, eine Deload-Woche nimmt
    // 30-35 % weg (R-02). Erst darueber ist es ein Sprung ohne Erklaerung.
    if (faktor > 1.4 || faktor < 0.6) {
      befunde.push({
        art: "kontinuitaet",
        stufe: "warnung",
        text: `Woche ab ${woche}: ${Math.round(minutenNeu)} Min gegenüber ${Math.round(minutenAlt)} Min in der Vorwoche — ${Math.round((faktor - 1) * 100)} %, ohne erkennbaren Auslöser (kein Test, kein Deload, kein Taper).`,
      });
    }
  }
  if (Math.abs(einheitenNeu - einheitenAlt) >= 3) {
    befunde.push({
      art: "kontinuitaet",
      stufe: "hinweis",
      text: `Woche ab ${woche}: ${einheitenNeu} Einheiten gegenüber ${einheitenAlt} in der Vorwoche.`,
    });
  }
  return befunde;
}

/**
 * Die Wochenbilanzen dieses Plans (lib/wochenvertrag.ts) — leer ohne `ctx.wochen`.
 *
 * Gezaehlt wird ab dem Montag der laufenden Woche: der Plan plus die vergangenen
 * Zeilen dieser Woche aus `vorwoche`. Fruehere Wochen sind kein Gegenstand mehr
 * (und `vorwoche` traegt sie nur zur Haelfte).
 */
export function wochenBilanzenFuer(plan: PruefbarerTag[], ctx: PruefKontext): WochenBilanz[] {
  const w = ctx.wochen;
  if (!w) return [];
  const montag = wochenMontag(w.heute);
  const imPlan = new Set(plan.map((t) => t.date));
  const vergangen = (ctx.vorwoche ?? [])
    .filter((v) => v.date >= montag && !imPlan.has(v.date))
    .map((v) => ({ date: v.date, title: v.title ?? "", detail: v.detail ?? "", sessionTyp: v.sessionTyp, durationMin: v.durationMin, arbeitMin: v.arbeitMin, pinned: v.pinned, outcome: v.outcome, watchSport: v.watchSport }));
  const abstand = abstandKontextAus(ctx);
  const zeilenFuerAbstand = abstand ? abstandZeilen(plan, ctx) : [];
  const umfang = umfangKontextAus(ctx);
  const regeln = ctx.skelett?.festeRegeln;
  return wochenBilanzen({
    zeilen: [...vergangen, ...plan.filter((t) => t.date >= montag)],
    heute: w.heute,
    soll: w.soll,
    kraftErledigt: w.kraftErledigt,
    sportErledigt: w.sportErledigt,
    vergangenesGeliefert: w.vergangenesGeliefert,
    gesperrteTage: w.gesperrteTage,
    renntage: w.renntage,
    gesperrteWochentage: w.gesperrteWochentage,
    fahrtage: w.fahrtage,
    kraftVerboten: regeln?.length ? (d) => kraftVerbotenAm(d, [...vergangen, ...plan], regeln, regelLageAus(ctx, w.heute)) : undefined,
    sportVerboten: regeln?.length
      ? (d, sportart) => verbotenAm({ date: d, title: titelDerSportart(sportart), detail: "", sessionTyp: "z1z2" }, [...vergangen, ...plan], regeln, regelLageAus(ctx, w.heute))
      : undefined,
    geschuetzt: w.geschuetzt,
    // EINE MX-EINHEIT IST EIN QUALITAETSREIZ — unabhaengig davon, wie das Modell
    // sie getippt hat (siehe pruefeQualitaetsreize).
    istQualitaet: (z) => QUALITAETSREIZ.has(z.sessionTyp ?? "") || istMxEinheit(z.title, z.detail ?? ""),
    // Abstand geht vor Anzahl: wo in der Woche noch ein Reiz Platz hat. Ohne Platz
    // verfaellt er, und die fehlende Zahl ist kein Befund (lib/harteTage.ts).
    reizPlaetze: abstand ? (mo, so) => reizPlaetze(zeilenFuerAbstand, abstand, mo, so, reizGesperrtAm(ctx)) : undefined,
    // "wenn es drin liegt": der Platz einer weichen Sportart haengt an der Umfang-Grenze der Woche.
    umfangGrenze: umfang ? (mo) => grenzeFuer(mo, umfang)?.grenze ?? null : undefined,
    vergangenProTag: umfang?.vergangenProTag,
    mxFenster: w.mxFenster,
  });
}

/** Was die Pruefung der festen Regeln ausser den Zeilen braucht. */
export const regelLageAus = (ctx: PruefKontext, heute: string): RegelLageHeute => ({ heute, fahrtage: ctx.wochen?.fahrtage, folgeErlaubt: folgeErlaubtAus(ctx.skelett?.makroplan) });

/** Der Kontext fuer lib/harteTage.ts — null, wenn der Aufrufer ihn nicht mitgibt. */
export function abstandKontextAus(ctx: PruefKontext): AbstandKontext | null {
  if (!ctx.abstand || !ctx.wochen) return null;
  return { ...ctx.abstand, heute: ctx.wochen.heute, renntage: ctx.wochen.renntage };
}

/**
 * Die Zeilen, an denen der Abstand gemessen wird: der Plan und davor die vergangenen
 * Planzeilen, die er nicht selbst traegt — der harte Tag von gestern zaehlt fuer morgen.
 *
 * Die Sportart der Uhr geht mit: fast jeder dritte Titel nennt keine («VO2max auf dem Peloton»,
 * «Grundlage locker»), und eine feste Regel fuers Rad oder den Lauf sah diese Einheiten nicht.
 */
export function abstandZeilen(plan: readonly PruefbarerTag[], ctx: PruefKontext): RegelZeile[] {
  const imPlan = new Set(plan.map((t) => t.date));
  const davor = (ctx.vorwoche ?? [])
    .filter((v) => !imPlan.has(v.date))
    // Was nicht im Plan steht, aendert die Planung nicht: auch die Zeilen von heute, wenn die
    // Wochenplanung am Sonntagabend erst ab Montag plant (Pruefer-Befund 16.11.2026).
    .map((v) => ({ date: v.date, title: v.title ?? "", detail: v.detail ?? "", sessionTyp: v.sessionTyp, durationMin: v.durationMin, arbeitMin: v.arbeitMin, slot: v.slot, startTime: v.startTime, pinned: v.pinned, outcome: v.outcome, watchSport: v.watchSport, fest: true }));
  return [
    ...davor,
    ...plan.map((t) => ({ date: t.date, title: t.title, detail: t.detail, sessionTyp: t.sessionTyp, durationMin: t.durationMin, arbeitMin: t.arbeitMin, slot: t.slot, startTime: t.startTime, pinned: t.pinned, outcome: t.outcome, watchSport: t.watchSport })),
  ];
}

/** Der Kontext fuer lib/wochenumfang.ts — null, wenn der Aufrufer ihn nicht mitgibt. */
export function umfangKontextAus(ctx: PruefKontext): UmfangKontext | null {
  if (!ctx.umfang || !ctx.wochen) return null;
  return { ...ctx.umfang, heute: ctx.wochen.heute };
}

/**
 * Der Wochenumfang gegen den realen Schnitt, zusammen (lib/wochenumfang.ts) und je Sportart mit
 * Stossbelastung (lib/lastJeSportart.ts, Validator 29): ein Befund fuer den Coach, nie fuer den
 * Athleten — zu viel fuehrt zur Neuplanung, nicht zu einem Hinweis.
 */
function pruefeUmfang(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const k = umfangKontextAus(ctx);
  if (!k || plan.length === 0) return [];
  return alleUmfangsVerstoesse(plan, k).map((v) => ({
    datum: v.montag,
    art: "umfang" as const,
    stufe: v.hart ? ("warnung" as const) : ("hinweis" as const),
    minuten: v.geplant,
    // «Zu wenig» in einer Entlastungswoche misst an einer unteren Grenze.
    ...(v.geplant > v.grenze ? { hoechstens: v.grenze } : {}),
    ...(v.sport ? { sport: v.sport } : {}),
    text: v.text,
  }));
}

/**
 * Ein Leistungstest nennt keinen Zielwert und keinen Bezug auf den letzten Wert
 * (lib/testOhneZiel.ts). Fuer den Coach mit dem gefundenen Satzteil; der Athlet liest
 * in seinen Worten, wie er den Test angeht — er sieht die Vorgabe ja im Text. Das Netz
 * bereinigt den Text im Planlauf; stehen bleibt der Befund bei einem vereinbarten Test
 * und bei einem, dessen Protokoll der Code nicht kennt (Schwimmen).
 */
function pruefeTestOhneZiel(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const heute = ctx.wochen?.heute;
  return plan.flatMap((t) => {
    if ((heute && t.date < heute) || t.outcome === "ausgefallen") return [];
    const werte = zielwerteImTest(t);
    if (werte.length === 0) return [];
    return [
      {
        datum: t.date,
        art: "test" as const,
        stufe: "warnung" as const,
        text:
          `${kurzDatumSanity(t.date)} ("${t.title}"): der Leistungstest nennt einen Zielwert (${werte.map((w) => `«${w}»`).join(", ")}). ` +
          `Ein Test hat keine Vorgabe und keinen Bezug auf den letzten Wert — sonst deckelt sie das Ergebnis, und die Zonen veralten trotz Test. ` +
          `Nur Protokoll, Pacing-Hinweis (gleichmaessig maximal, nicht zu schnell starten) und was gewertet wird.`,
        athletenText: `Im Test am ${kurzDatumSanity(t.date)} steht eine Vorgabe. Mach ihn ohne: so schnell, wie du es gleichmässig durchhältst, und nicht zu schnell starten — das Ergebnis setzt deine neuen Zonen.`,
      },
    ];
  });
}

/**
 * Die Watt- und Pace-Vorgaben der Einheiten gegen die Zielbaender aus dem letzten Test
 * (lib/zielBaender.ts). Eine Warnung: die Zahl steht im Plan des Athleten, und eine zu hohe
 * Vorgabe macht aus einer Grundlage eine harte Einheit oder aus einem VO2max-Reiz einen
 * Abbruch. Korrigieren kann sie nur der Coach (die Zahl steht im Freitext).
 */
function pruefeZielwerte(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  if (plan.length === 0) return [];
  const zeilen = plan.filter((t) => t.outcome !== "ausgefallen");
  const opts = { ab: ctx.wochen?.heute ?? plan.map((t) => t.date).sort()[0], hauptFamilie: sportFamilie(ctx.sport ?? undefined) };
  return [
    ...(ctx.zielbaender ? zielwertBefunde(zeilen, ctx.zielbaender, opts) : []),
    // R-149: der erwartete Puls beim vorgegebenen Tempo liegt unter dem Deckel daneben.
    ...(ctx.kontrolle ? kontrollwertBefunde(zeilen, ctx.kontrolle, opts) : []),
  ].map((b) => ({ datum: b.datum, art: "zielwert" as const, stufe: "warnung" as const, text: b.text, athletenText: b.athletenText }));
}

/**
 * Eine kommende Woche plant eine Reizart kuerzer als zuletzt erreicht (lib/arbeitszeit.ts). Ein
 * Hinweis: eine Ruecknahme kann begruendet sein (Muedigkeit, Wiedereinstieg), dann sagt der
 * Coach warum — der Athlet liest es in seinen Worten.
 */
function pruefeArbeitszeit(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const a = ctx.arbeitszeit;
  if (!a || plan.length === 0) return [];
  const ab = ctx.wochen?.heute ?? plan.map((t) => t.date).sort()[0];
  return arbeitszeitBefunde(plan, a.stand, { ab, mitStufen: a.stufen, ausnahmeAm: a.ausnahmeAm }).map((b) => ({
    datum: b.woche,
    art: "arbeitszeit" as const,
    stufe: "hinweis" as const,
    text: b.text,
    athletenText: b.athletenText,
  }));
}

/**
 * Eine harte Einheit in den zwei Tagen vor einem Pflichttermin (lib/pflichttermin.ts). Eine
 * Warnung: der Termin ist nicht verschiebbar, also weicht die Einheit.
 */
/**
 * Validator 21 (R-122): solange eine Krankheit offen ist oder der Wiedereinstieg laeuft, steht keine
 * Einheit ueber der erlaubten Stufe im Plan. Der Code ersetzt sie auf jedem Schreibweg
 * (lib/krankheitAblauf.ts); ein Befund hier heisst, dass ein Weg daran vorbeiging.
 */
function pruefeKrankheit(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const k = ctx.krankheit;
  const heute = ctx.wochen?.heute;
  if (!k || !heute) return [];
  const gemacht = gemachteSlots(plan, { heute, hauptsport: k.hauptsport, heuteGemacht: k.heuteGemacht });
  return plan.flatMap((z) => {
    const text = krankheitsVerstoss(z, k.lage, { heute, gemacht });
    if (!text) return [];
    return [
      {
        datum: z.date,
        art: "gesundheit" as const,
        stufe: "warnung" as const,
        text,
        athletenText: `«${z.title}» ist mehr, als ${k.lage.lage === "keine" ? "im Wiedereinstieg nach deiner Krankheit" : "vor deiner Freigabe"} vorgesehen ist.`,
      },
    ];
  });
}

/**
 * Validator 22 (Sperrliste) und 23 (Wiederaufbau), dazu jede andere Sperre einer Beschwerde: der
 * Code ersetzt die Zeile auf jedem Schreibweg (lib/beschwerdenAblauf.ts), ein Befund hier heisst,
 * dass ein Weg daran vorbeiging. Die Uebungen, die der Athlet ausgeschlossen hat, prueft
 * lib/festeRegelnPruefung.ts.
 */
function pruefeBeschwerden(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const b = ctx.beschwerden;
  const heute = ctx.wochen?.heute;
  if (!b || !heute || b.sperre.leer) return [];
  const gemacht = gemachteSlots(plan, { heute, hauptsport: b.hauptsport, heuteGemacht: b.heuteGemacht });
  return plan.flatMap((z) => {
    // Was heute schon gemacht ist, ist kein Auftrag mehr — aber nur diese Einheit, nicht der ganze Tag.
    if (z.date === heute && gemacht.has(z.slot ?? "ganztags")) return [];
    const befund = sperrBefund(z, b.sperre, { heute, hauptsport: b.hauptsport });
    return befund ? [{ datum: z.date, art: "gesundheit" as const, stufe: "warnung" as const, ...befund }] : [];
  });
}

function pruefePflichttermine(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  if (!ctx.pflichttermine?.length || plan.length === 0) return [];
  const ab = ctx.wochen?.heute ?? plan.map((t) => t.date).sort()[0];
  return pflichtterminBefunde(plan, ctx.pflichttermine, { ab }).map((b) => ({
    datum: b.datum,
    art: "pflichttermin" as const,
    stufe: "warnung" as const,
    text: b.text,
    athletenText: b.athletenText,
  }));
}

/** Der Kontext fuer lib/kraftAbstand.ts — null, wenn der Aufrufer ihn nicht mitgibt. */
export function kraftKontextAus(ctx: PruefKontext): KraftKontext | null {
  const k = abstandKontextAus(ctx);
  if (!k || !ctx.kraftAbstand) return null;
  return { ...k, ...ctx.kraftAbstand };
}

/**
 * Schwere Beinkraft nie in den 24 h vor einer harten Einheit, nie an zwei Tagen in
 * Folge, hoechstens an zwei Tagen je Woche (lib/kraftAbstand.ts). Ein Befund fuer den
 * Coach; der Athlet liest ihn nur, wenn die Krafteinheit feststeht.
 */
function pruefeKraftAbstand(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const k = kraftKontextAus(ctx);
  if (!k || plan.length === 0) return [];
  return kraftVerstoesse(abstandZeilen(plan, ctx), k).map((v) => ({
    datum: v.datum,
    art: "kraft" as const,
    stufe: "warnung" as const,
    text: v.text,
    kraftAbstand: { art: v.art, datum: v.datum, reizDatum: v.reizDatum, netzZiel: v.netzZiel },
    ...(v.athletenText ? { athletenText: v.athletenText } : {}),
  }));
}

/**
 * Die festen Regeln des Athleten (lib/festeRegeln.ts). Ein Befund ist ein FEHLER: er hat
 * ausdruecklich gesagt, dass es das nie geben soll.
 */
function pruefeFesteRegeln(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const regeln = ctx.skelett?.festeRegeln;
  if (!regeln?.length || !ctx.wochen) return [];
  return regelVerstoesse(abstandZeilen(plan, ctx), regeln, regelLageAus(ctx, ctx.wochen.heute)).map((v) => ({
    datum: v.datum,
    festeRegel: true as const,
    art: "struktur" as const,
    stufe: "fehler" as const,
    text: v.text,
    athletenText: v.athletenText,
  }));
}

/** Weicht eine Woche vom abgemachten oder vorgegebenen Plan ab (lib/makroplan.ts, Validator 27)? Auch fuer den Zweitversuch. */
export function makroBefundeFuer(plan: PruefbarerTag[], ctx: PruefKontext): MakroBefund[] {
  const makro = ctx.skelett?.makroplan;
  const w = ctx.wochen;
  if (!makro || !w) return [];
  const umfang = umfangKontextAus(ctx);
  const imPlan = new Set(plan.map((t) => t.date));
  const alle: RegelZeile[] = [...(ctx.vorwoche ?? []).filter((v) => !imPlan.has(v.date)).map((v) => ({ ...v, title: v.title ?? "" })), ...plan];
  // Vor heute zaehlt auch, was er ungeplant gemacht hat.
  const gemacht: RegelZeile[] = (w.sportErledigt ?? [])
    .filter((x) => x.date < w.heute && x.familie != null && TITEL_DER_FAMILIE[x.familie] != null)
    .map((x) => ({ date: x.date, title: TITEL_DER_FAMILIE[x.familie!]!, sessionTyp: x.familie === "kraft" ? "kraft" : null, durationMin: x.durationMin ?? null }));
  return makroBefunde(
    makro,
    wochenBilanzenFuer(plan, ctx).map((b) => {
      const drin = (z: { date: string }) => z.date >= b.montag && z.date <= b.sonntag;
      const zeilen = alle.filter(drin);
      const einheiten = (e: RegelEinheit) => {
        const geplant = zeilen.filter((z) => einheitPasst(z, e));
        const tage = new Set(geplant.map((z) => z.date));
        return [...geplant, ...gemacht.filter((z) => drin(z) && einheitPasst(z, e) && !tage.has(z.date))];
      };
      const gefahren = new Set([...(w.fahrtage ?? [])].filter((date) => drin({ date })));
      const fahrten = new Set([...gefahren, ...zeilen.filter((z) => einheitPasst(z, "mx")).map((z) => z.date)]);
      const soll = makroWocheAm(makro, b.montag);
      const anker = soll?.anker ? einheiten(soll.anker.art).sort((x, y) => (y.durationMin ?? 0) - (x.durationMin ?? 0))[0] : undefined;
      return {
        montag: b.montag,
        vollstaendig: b.vollstaendig,
        fahrtage: fahrten.size,
        fahrtageOffen: [...fahrten].filter((d) => d >= w.heute && !gefahren.has(d)).length,
        minuten: umfang ? wochenMinuten(plan, umfang, b.montag) : null,
        grenzeMin: umfang ? (grenzeFuer(b.montag, umfang)?.grenze ?? null) : null,
        krank: w.soll(b.montag, b.sonntag).ausnahmen.some((a) => a.art === "krank" && a.von <= b.sonntag && a.bis >= b.montag),
        anker: anker ? { minuten: anker.durationMin ?? null } : null,
        anzahl: Object.fromEntries(
          (Object.keys(soll?.anzahl ?? {}) as RegelEinheit[]).map((e) => {
            const seine = einheiten(e);
            return [e, { ist: seine.length, offen: seine.filter((z) => z.date >= w.heute).length }];
          }),
        ),
      };
    }),
  );
}

function pruefeMakroplan(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  return makroBefundeFuer(plan, ctx).map((b) => ({
    datum: b.montag,
    art: "struktur" as const,
    stufe: "warnung" as const,
    text: b.text,
    athletenText: b.athletenText,
    vorgabe: { was: b.was, soll: b.soll, ist: b.ist, zuViel: b.zuViel, ...(b.von ? { von: b.von } : {}) },
  }));
}

/**
 * Zu viele Fahrtage oder harte Tage hintereinander (lib/folgetage.ts, Validator 28). `offen`: einen
 * davon kann die Planung verlegen (kein vereinbarter Tag, kein fester Termin). Ohne Text fuer den
 * Athleten: der Coach klaert es mit ihm, bevor es so im Plan steht.
 */
export function folgetageBefunde(plan: PruefbarerTag[], ctx: PruefKontext): { folge: Folge; offen: boolean; text: string }[] {
  const k = abstandKontextAus(ctx);
  if (!k || plan.length === 0) return [];
  const eigene = new Set((ctx.skelett?.festeRegeln ?? []).flatMap((r) => (r.art === "folge" && (r.einheit === "mx" || r.einheit === "hart") && regelGiltAm(r, k.heute) ? [r.einheit] : [])));
  const beweglich = new Set(plan.filter((t) => t.date >= k.heute && t.pinned !== true && t.sessionTyp !== "ruhe" && k.harterFixTag?.(t.date) !== true).map((t) => t.date));
  return langeFolgen(abstandZeilen(plan, ctx), k, { fahrtage: ctx.wochen?.fahrtage, eigene, sport: ctx.sport }).map((folge) => ({ folge, offen: folge.tage.some((d) => beweglich.has(d)), text: folgeText(folge) }));
}

/** Tage, die aus anderem Grund keinen Reiz aufnehmen: Ruhetag oder fester Termin des Skeletts, "keine harte Einheit", Wettkampf und der Tag davor, ein Termin mit anderen. */
export function reizGesperrtAm(ctx: PruefKontext): (datum: string) => boolean {
  const w = ctx.wochen;
  const ohneHart = new Set((ctx.skelett?.ausschluesse ?? []).filter((x) => x.was === "intensitaet").map((x) => x.tag as string));
  // «Harte Einheiten nur am Wochenende»: an den uebrigen Tagen fehlt dann keine.
  const fenster = (ctx.skelett?.festeRegeln ?? []).filter((r) => r.art === "fenster");
  return (d) => {
    const tag = weekdayShortZurich(d);
    return (
      w?.gesperrteTage?.has(d) === true ||
      w?.gesperrteWochentage?.has(tag) === true ||
      ohneHart.has(tag) ||
      verbotenAm({ date: d, title: "Harte Einheit", detail: "", sessionTyp: "hit" }, [], fenster, { heute: d })
    );
  };
}

/**
 * Der Abstand harter Tage (lib/harteTage.ts): mindestens 48 h, ab 45 Jahren 72 h —
 * ueber die Wochengrenze und mit Wettkampf, Fahrtag und dem festen Termin einer
 * intensiven Nebensportart.
 *
 * Was pruefeMasters schon meldet (zwei als hart getippte Tage in den ersten sieben
 * Plantagen), steht hier nicht ein zweites Mal. Die letzte Sicherung vor dem
 * Schreiben (lib/wochenvertragNetz.ts) rechnet mit allen Paaren.
 */
function pruefeAbstand(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const k = abstandKontextAus(ctx);
  if (!k || plan.length === 0) return [];
  const zeilen = abstandZeilen(plan, ctx);
  const start = plan.map((t) => t.date).sort()[0];
  const mastersEnde = plusTage(start, 6);
  const alsHartGetippt = new Set(
    zeilen.filter((z) => z.outcome !== "ausgefallen" && (HARTE_TYPEN.has(z.sessionTyp ?? "") || z.sessionTyp === "wettkampf")).map((z) => z.date),
  );
  const meldetMasters = (vor: string, nach: string) =>
    ctx.masters != null && !ctx.wechselGrund && nach >= start && nach <= mastersEnde && alsHartGetippt.has(vor) && alsHartGetippt.has(nach);
  return abstandsVerstoesse(zeilen, k)
    .filter((v) => !meldetMasters(v.vor, v.nach))
    .map((v) => ({
      datum: v.nach,
      art: "intensitaet" as const,
      stufe: "warnung" as const,
      text: v.text,
      abstand: { vor: v.vor, nach: v.nach, ziel: v.ziel },
      ...(v.athletenText ? { athletenText: v.athletenText } : {}),
    }));
}

/** Was R-51 als "Qualitaetsreiz zwischen Z3 und Z5" zaehlt. */
const QUALITAETSREIZ = QUALITAET_SESSION_TYPEN;

/**
 * R-85 (16.4.11 Punkt 2 und 5, lib/rennserie.ts), nur fuer MX:
 *   - Frische-Hierarchie: ein Fahrtag direkt nach einer harten Off-Bike-Einheit ist ein
 *     Sturzrisiko, nicht nur ein Qualitaetsproblem. Das gilt fuer JEDEN Fahrtag (Punkt 2
 *     praezisiert R-42/R-54 allgemein), nicht nur in der Serie;
 *   - Dirt-Bike-Pause: in den 14 Tagen nach dem letzten Serienrennen keine Motos.
 * Art "struktur", Stufe "warnung": wie ein gebrochener Doppeltag loest es im Neuaufbau an
 * den Zeilen, die er aendern darf, den zweiten Versuch aus, macht den Plan aber nicht unvollstaendig.
 */
function pruefeRennserie(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  return rennserieBefunde(plan, { sport: ctx.sport, serien: ctx.rennserien, ab: ctx.wochen?.heute ?? "" }).map((b) => ({
    datum: b.datum,
    rennserie: b.art,
    ...(b.vortag ? { vortag: b.vortag } : {}),
    art: "struktur" as const,
    stufe: "warnung" as const,
    text: b.text,
    athletenText: b.athletenText,
  }));
}

/**
 * R-86 / 11.4: waehrend eines langen Wiedereinstiegs gibt es KEINE Formate ueber der
 * Schwelle — die Qualitaet ist genau eine Schwelleneinheit je Woche (die Zahl prueft
 * der Wochenvertrag). Eine "hit"-Zeile ab heute ist deshalb eine Warnung. Beim
 * Einsteiger gelten die Einsteiger-Formen (Steigerungen, moderate Tempo-Einheit);
 * dort prueft das hier nichts zusaetzlich.
 */
function pruefeFundament(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  if (!ctx.fundament?.ohneUeberSchwelle) return [];
  const heute = ctx.wochen?.heute ?? "";
  const ohneBis = ctx.fundament.ohneIntensitaetBis ?? null;
  return plan
    .filter((t) => t.date >= heute && !istMxEinheit(t.title, t.detail))
    .filter((t) => t.sessionTyp === "hit" || (t.sessionTyp === "schwelle" && ohneBis != null && t.date <= ohneBis))
    .map((t) =>
      // Die ersten zwei Wochen nach der Pause: noch gar nichts Hartes (11.3) — auch keine
      // Schwelle. Danach genau eine Schwelleneinheit je Woche, nichts darueber.
      ohneBis != null && t.date <= ohneBis
        ? {
            datum: t.date,
            art: "intensitaet" as const,
            stufe: "warnung" as const,
            text:
              `${t.date} "${t.title}": harte Einheit (${t.sessionTyp}) in den ersten zwei Wochen der Fundamentphase (Wiedereinstieg, R-86) — bis ${ohneBis} keine Intensitaet. ` +
              `Mach daraus eine lockere Einheit; die erste Schwelleneinheit kommt danach.`,
            athletenText: `Am ${kurzDatumSanity(t.date)} steht eine harte Einheit. In den ersten zwei Wochen deines Wiedereinstiegs ist noch nichts Hartes vorgesehen (bis ${kurzDatumSanity(ohneBis)}) — sag es dem Coach im Chat, er passt sie an.`,
          }
        : {
            datum: t.date,
            art: "intensitaet" as const,
            stufe: "warnung" as const,
            text:
              `${t.date} "${t.title}": Format ueber der Schwelle (hit) waehrend der Fundamentphase (Wiedereinstieg, R-86). ` +
              `Bis zum Ende der Phase gibt es genau EINE Schwelleneinheit je Woche und nichts darueber — mach daraus eine Schwelleneinheit.`,
            athletenText: `Am ${kurzDatumSanity(t.date)} steht eine Einheit über der Schwelle. In deinem Wiedereinstieg ist pro Woche eine Schwelleneinheit vorgesehen, noch nichts darüber — sag es dem Coach im Chat, er passt sie an.`,
          },
    );
}

/**
 * Der VEREINBARTE VO2max-Entwicklungsblock (R-83, Wochenregel "vo2max"): eine
 * ausgeplante Woche ohne VO2max-Format mit Dosis ist eine Warnung — eine Abmachung
 * wie die vereinbarte Qualitaetszahl, deshalb mit Zweitversuch im Neuaufbau.
 * Gezaehlt im Wochenvertrag (lib/wochenvertrag.ts vo2maxBefund), hier nur
 * gemeldet. Ausnahmen (Deload, Taper, Wettkampf, Krankheit) lassen den Block ruhen.
 */
/**
 * Eine vereinbarte Sportart ("Rad 1x pro Woche", Wochenregel "sport") fehlt in einer
 * ausgeplanten Woche. Dieselbe Stufe wie die vereinbarte Qualitaetszahl: eine Warnung,
 * offen auf /plan in den Worten des Athleten, als Verstoss im Zweitversuch.
 */
function pruefeSportarten(ctx: PruefKontext, bilanzen: WochenBilanz[]): Befund[] {
  const heute = ctx.wochen?.heute ?? "";
  return bilanzen
    .filter((b) => b.sonntag >= heute)
    .flatMap((b) =>
      sportBefunde(b).map(
        (s): Befund => ({ datum: b.montag, woche: b.montag, art: "struktur", stufe: "warnung", wochenregel: "sport", sport: s.sport, text: s.text, athletenText: s.athletenText }),
      ),
    );
}

/** Der lange Lauf je Woche (lib/langerLauf.ts): weich, eine Warnung je Woche ohne ihn. */
function pruefeLangerLauf(ctx: PruefKontext, bilanzen: WochenBilanz[]): Befund[] {
  const heute = ctx.wochen?.heute ?? "";
  return bilanzen.flatMap((b): Befund[] => {
    if (b.sonntag < heute) return [];
    const l = langerLaufBefund(b);
    return l ? [{ datum: b.montag, woche: b.montag, art: "struktur", stufe: "warnung", wochenregel: "langerLauf", text: l.text, athletenText: l.athletenText }] : [];
  });
}

function pruefeVo2maxBlock(ctx: PruefKontext, bilanzen: WochenBilanz[]): Befund[] {
  const heute = ctx.wochen?.heute ?? "";
  const befunde: Befund[] = [];
  for (const b of bilanzen) {
    if (b.sonntag < heute) continue;
    const block = vo2maxBefund(b);
    if (!block) continue;
    befunde.push({
      datum: b.montag,
      woche: b.montag,
      art: "intensitaet",
      stufe: "warnung",
      wochenregel: "vo2max",
      text: block.text,
      athletenText: block.athletenText,
    });
  }
  return befunde;
}

/**
 * Check 6: enthaelt die Woche die vorgesehene Anzahl Qualitaetsreize?
 * (R-51, Abschnitt 1.1; R-83 fuer Masters)
 *
 * DIE LUECKE, DIE DAS SCHLIESST. R-51 stand im Kontext — als Satz. Gerechnet
 * wurde die Zahl auch (lib/intensitaet.ts), und der Coach bekam sie zu lesen.
 * Was nie stattfand: nachzusehen, ob der erzeugte Plan sie auch enthaelt. Fuer
 * einen Mehrsport-Athleten prueft lib/mehrsport.ts wenigstens die OBERgrenze;
 * fuer einen Ein-Sport-Athleten gab es gar keine Pruefung — und das ist
 * ausgerechnet die Zielgruppe von R-51.
 *
 * WARUM DIE UNTERGRENZE DIE WICHTIGERE HAELFTE IST: sie steigt bei SINKENDEM
 * Volumen (1 normal, 2 unter 6 h/Woche). Das ist kontraintuitiv — die
 * naheliegende Reaktion auf wenig Zeit ist, die harte Einheit zu streichen.
 * Genau davor warnt Abschnitt 1.1: die Prozentverteilung ist die FOLGE der
 * festen Mindestanzahl, wer sie senkt, landet unter dem 65:35-Floor.
 *
 * NUR EIN HINWEIS, NIE EINE WARNUNG fuer die Untergrenze. Es gibt zu viele
 * legitime Gruende fuer eine Woche ohne harte Einheit — Ueberlastung (R-14), die
 * Woche nach einem Rennen, ein Infekt. Die maschinell erkennbaren sind als
 * Ausnahme der Woche gerechnet (lib/planPruefKontext.ts: Deload, Test, Taper,
 * Lager, Krankheit, MX-Rennserie), die uebrigen weiss nur der Athlet.
 *
 * KALENDERWOCHEN, NICHT "DIE ERSTEN SIEBEN TAGE". Hier stand `datenSortiert
 * .slice(0, 7)`: ein Planfenster beginnt an sechs von sieben Tagen mitten in der
 * Woche, die Pruefung galt also einer Woche, die der Athlet nie als Woche
 * erlebt, und das Zyklus-Budget (das mit dem Datum von HEUTE gerechnet war)
 * stimmte fuer die Tage 8-14 in einem Drittel der Faelle nicht (84 Starttage
 * nachgestellt, 28 falsch). Jetzt hat jede Woche ihr eigenes Soll (Blockwoche,
 * Deload und Testwoche wechseln), und die zweite Woche wird mitgeprueft.
 */
function pruefeQualitaetsreize(plan: PruefbarerTag[], ctx: PruefKontext, bilanzen: WochenBilanz[]): Befund[] {
  const heute = ctx.wochen?.heute ?? "";
  const befunde: Befund[] = [];
  for (const b of bilanzen) {
    const q = b.qualitaet;
    // Eine vergangene Woche ist kein Befund mehr. Eine Woche mit Ausnahme (Deload,
    // Test, Taper, Lager, Krankheit, Wiedereinstieg) hat eine abweichende Besetzung
    // zur Absicht.
    if (!q || q.ausgenommen || b.sonntag < heute) continue;
    const tage = plan.filter((t) => t.date >= b.montag && t.date <= b.sonntag);
    const woche = b.montag;

    // EINE WETTKAMPFWOCHE WIRD NICHT GEPRUEFT. Ein Rennen ist der maximale
    // Qualitaetsreiz, und drumherum stehen Taper und Erholung — weder Unter-
    // noch Obergrenze einer normalen Woche passen darauf.
    if (tage.some((t) => t.sessionTyp === "wettkampf")) continue;

    // EINE MX-EINHEIT IST EIN QUALITAETSREIZ — unabhaengig davon, wie das Modell
    // sie getippt hat.
    //
    // 16.4.4 Punkt 2 sagt es woertlich: "Die MX-Einheiten SIND die Qualitaetsreize
    // des MX-Athleten und belegen die HIT-Slots planmaessig". Der sessionTyp
    // allein traegt das nicht: an den Produktionszeilen desselben Athleten liegen
    // Moto-Serien als hit, schwelle UND z1z2 in der Tabelle — das Modell
    // entscheidet es bei jedem Lauf neu, und sessionTypAusText faellt fuer
    // "Balm bei Guensberg Mo" auf z1z2 zurueck.
    //
    // Beide Auspraegungen waren falsch, in entgegengesetzte Richtung: als "hit"
    // kam die Kontingent-Warnung, als "z1z2" der Hinweis "keine harte Einheit,
    // R-51 sieht 1 vor" — also die Einladung, zu drei Moto-Tagen noch eine harte
    // Einheit dazuzuplanen. istMxEinheit erkennt sie zuverlaessig (46 von 46
    // Produktionstreffern), also entscheidet das hier der Code.
    // R-84 Punkt 4: eine harte Einheit UNTER der Mindestdosis "faerbt" die Woche,
    // fuellt sie aber nicht — sie zaehlt in `q.ist` nicht mit (lib/wochenvertrag.ts).
    // Hier steht sie als eigener Befund, damit der Coach die Zahl nachbessert, statt
    // sich ueber die fehlende Einheit zu wundern. Nur in Wochen ohne Ausnahme: im
    // Deload und im Taper wird die Intensitaet bewusst nur kurz angetippt.
    for (const t of tage) {
      const d = t.date >= heute ? planDosis(t) : null;
      if (!d || d.dosis !== "darunter" || istMxEinheit(t.title, t.detail)) continue;
      const band = d.art === "vo2max" ? "ueber der Schwelle" : "an der Schwelle";
      befunde.push({
        datum: t.date,
        art: "intensitaet",
        stufe: "warnung",
        text:
          `${t.date} "${t.title}": ${d.arbeitMin} Min Arbeitszeit ${band} — unter der Mindestdosis von ${d.mindestMin} Min (R-84 Punkt 4). ` +
          `Sie zaehlt NICHT als Reiz der Woche. Plane genug Arbeitszeit (z. B. drei Serien statt einer) oder fuehre sie als lockere Einheit mit Steigerungen (z1z2).`,
        athletenText: `Die harte Einheit am ${kurzDatumSanity(t.date)} hat ${d.arbeitMin} Minuten im Zielband. Damit sie als Reiz zählt, braucht sie mindestens ${d.mindestMin} Minuten — sag es dem Coach im Chat, er passt sie an.`,
      });
    }

    const anzahl = q.ist;
    const mxAnteil = tage.filter((t) => istMxEinheit(t.title, t.detail)).length;

    if (anzahl < q.min) {
      // Das Minimum urteilt nur ueber eine Woche, die man ganz sieht.
      if (!q.minBeurteilbar) continue;
      // Abstand geht vor Anzahl: ohne Platz mit Abstand verfaellt der Reiz (lib/harteTage.ts).
      if (q.platz != null && q.platz.length === 0) continue;
      // Eine VEREINBARTE Zahl ist eine Abmachung: ihr Fehlen ist eine Warnung, die der
      // Neuaufbau als Verstoss zaehlt und mit einem zweiten Versuch nachbessert (lib/wochenvertrag.ts).
      // MX ausserhalb einer Rennserie: was die Fahrtage der Woche verlangen (lib/wochenvertrag.ts mxLuecke).
      const mx = mxLuecke(b);
      if (mx) {
        befunde.push({ datum: woche, art: "intensitaet", stufe: "hinweis", text: mx.text, athletenText: mx.athletenText });
        continue;
      }
      const vereinbart = qualitaetBefund(b);
      if (vereinbart) {
        befunde.push({
          datum: woche,
          woche,
          art: "intensitaet",
          stufe: "warnung",
          wochenregel: "qualitaet",
          text: vereinbart.text,
          athletenText: vereinbart.athletenText,
        });
        continue;
      }
      befunde.push({
        datum: woche,
        art: "intensitaet",
        stufe: "hinweis",
        text:
          `Woche ab ${woche}: ${anzahl === 0 ? "keine harte Einheit" : `${anzahl} harte Einheit${anzahl === 1 ? "" : "en"}`} (Schwelle oder HIT) — vorgesehen sind ${q.min === q.max ? q.min : `${q.min} bis ${q.max}`}. ` +
          // Mit Ausdauerkern kommt die Zahl aus dem Mindestkatalog nach Wochenstunden (lib/intensitaet.ts),
          // nicht aus dem Floor der Verteilung: dort gilt sie bei jedem Volumen.
          (katalogAm(ctx.sport, woche, ctx.blockOption)
            ? `Die Zahl ist die Untergrenze nach Wochenstunden: Schwelle jede Woche, dazu VO2max oder Wettkampftempo. `
            : `Bei wenig Wochenstunden STEIGT die Mindestanzahl, weil sich das Verhaeltnis sonst unter den 65:35-Floor verschiebt. `) +
          `Ist es Absicht (Erholung, Krankheit), passt es so — dann sag es, statt es mit einer Phase zu begruenden, die nicht im Plan steht.`,
      });
      continue;
    }
    if (anzahl > q.max) {
      // ── DER MX-ATHLET: DIE ZAHL STIMMT, DIE KONSEQUENZ WAR FALSCH ──────────
      //
      // 16.4.4 Punkt 2 nennt genau diesen Fall als beobachtetes Fehlverhalten.
      // Die MX-Einheiten belegen die harten Slots PLANMAESSIG — das ist der
      // Normalzustand eines Athleten, der stabil 2-3 mal pro Woche faehrt, kein
      // Ueberlastungssignal. Das Dokument zieht daraus eine eng gefasste Folge:
      //
      //   "'Kontingent durch MX belegt' bedeutet also 'keine ZUSAETZLICHE
      //    Schwelleneinheit auf dem Rad', nicht 'uebrige Tage streichen'."
      //
      // Diese Warnung geht in JEDES Gespraech (der Kontext filtert nur
      // "tonalitaet" und "kontinuitaet") — sie ist der gemessene Druck hinter dem
      // in 16.4.4 beschriebenen Fehler. Unterdrueckt wird sie NICHT: das Dokument
      // sagt ausdruecklich, dass die Belegung planmaessig ist, nicht dass sie
      // nicht stattfindet. Eine unterdrueckte Warnung waere ausserdem blind fuer
      // den Fall, den sie hier gerade verhindern soll — die zusaetzliche
      // Rad-Schwelleneinheit.
      //
      // NUR MX heisst: JEDE harte Einheit der Woche ist eine MX-Einheit. Die erste
      // Fassung fragte "passen die Nicht-MX-Einheiten allein ins Kontingent?" und
      // stufte 2 MX + 1 Rad-Schwelle als planmaessig ein — genau der Fall, den das
      // Dokument benennt (die Rad-Schwelle ist die ZUSAETZLICHE Einheit).
      const nurMx = mxAnteil > 0 && anzahl === mxAnteil;
      // Belegen die MX-Einheiten das Kontingent schon allein, ist jede weitere
      // harte Einheit die "zusaetzliche Schwelleneinheit auf dem Rad".
      const mxBelegtSchon = mxAnteil >= q.max && anzahl > mxAnteil;
      befunde.push({
        datum: woche,
        art: "intensitaet",
        stufe: nurMx ? "hinweis" : "warnung",
        text: nurMx
          ? `Woche ab ${woche}: ${anzahl} harte Einheiten bei einem Kontingent von ${q.max} — alle davon MX. Das ist planmaessig: die MX-Einheiten SIND seine Qualitaetsreize und belegen die harten Slots (16.4.4). Es heisst, dass diese Woche KEINE zusaetzliche Schwelleneinheit auf dem Rad dazukommt — es heisst NICHT, die uebrigen Tage zu streichen. Die lockere Grundlage und die Athletiktage bleiben stehen (R-53, R-10/R-11).`
          : mxBelegtSchon
            ? `Woche ab ${woche}: ${anzahl} harte Einheiten bei einem Kontingent von ${q.max} — davon ${mxAnteil} MX. Die MX-Einheiten belegen das Kontingent bereits (16.4.4), die ${anzahl - mxAnteil > 1 ? `${anzahl - mxAnteil} weiteren harten Einheiten kommen` : "weitere harte Einheit kommt"} obendrauf. Zu streichen ist diese Zusatzbelastung — nicht die lockere Grundlage und nicht die Athletiktage (R-47, R-53).`
            : `Woche ab ${woche}: ${anzahl} harte Einheiten, vorgesehen sind hoechstens ${q.max}. Das Kontingent gilt fuer die Summe ueber alle Sportarten, nicht pro Sportart (R-41).`,
      });
    }
  }
  return befunde;
}

/**
 * Check 7: der Kraft-Slot ueber die Saison (R-66 / 8.5) und die
 * Praeventionsuebungen (R-68 / 8.7).
 *
 * Die eine Zusage, die hier geprueft wird: "Kraft nie auf null". Eine
 * Erhaltungseinheit pro Woche haelt die Gewinne nachweislich, null fuehrt zum
 * Verlust — deshalb ist auch die Taper-Woche KEINE Ausnahme: dort ist der Umfang
 * reduziert, die Einheit bleibt (die Ausnahmen rechnet lib/planPruefKontext.ts).
 *
 * KALENDERWOCHE, EINE ZAEHLUNG. Das war ein "Hinweis" ueber die ersten sieben
 * Plantage, im Neuaufbau nie aufgerufen und im damaligen Nachtlauf-Filter nie durchgelassen:
 * bei Fynn fehlte Kraft in drei von fuenf Wochen, und keine Stelle merkte es. Die
 * Zaehlung steht jetzt in lib/wochenvertrag.ts; Neuaufbau und Netz lesen
 * dieselbe Antwort, und ein Befund ist "warnung", sobald die Woche ausgeplant ist.
 */
function pruefeKraft(plan: PruefbarerTag[], ctx: PruefKontext, bilanzen: WochenBilanz[]): Befund[] {
  const heute = ctx.wochen?.heute ?? "";
  const sport = ctx.sport;
  const befunde: Befund[] = [];
  for (const b of bilanzen) {
    if (b.sonntag < heute) continue;
    const f = kraftBefund(b, { erhalt: ctx.kraftphase === "erhalt" });
    if (f) befunde.push(f);
  }
  if (sport && istSprintPivotSport(sport)) {
    // R-68: Nordic Hamstring Curls sind fuer Sprint-/Pivot-Sportarten FESTER
    // Bestandteil des Kraft-Slots — nicht eine Option unter vielen. Je Kalenderwoche,
    // unabhaengig vom Wochenvertrag (die Uebung zaehlt, nicht die Anzahl).
    for (const woche of [...new Set(plan.map((t) => wochenMontag(t.date)))].sort()) {
      if (shiftIsoDate(woche, 6) < heute) continue;
      const kraft = plan.filter((t) => t.date >= woche && t.date <= shiftIsoDate(woche, 6) && istKraftZeile(t));
      if (kraft.length > 0 && !kraft.some((t) => /nordic|hamstring/i.test(`${t.title} ${t.detail}`))) {
        befunde.push({
          datum: woche,
          art: "kraft",
          stufe: "hinweis",
          text: `Woche ab ${woche}: Krafteinheit ohne Nordic Hamstring Curls — fuer Sprint-/Pivot-Sportarten sind sie 1-2x/Woche fester Bestandteil des Kraft-Slots, rund 60-70 % weniger Hamstring-Verletzungen (R-68, 8.7).`,
        });
      }
    }
  }
  return befunde;
}

/** Eine harte Hyrox-Einheit: Intensitaet ODER die spezifischen Schluesseleinheiten aus 16.5. */
const HYROX_HART = /compromised|simulation|grosser block|8 runden|maximalkraft|kraft schwer|schwer/i;

/**
 * Check 9: das Hyrox-Kontingent (R-61 / 16.5.2) — "zwei harte Tage pro
 * Woche, mehr nicht". NUR fuer Hyrox: Abschnitt 1 erlaubt der Blockwoche
 * anderer Sportarten bis zu fuenf HIT-Einheiten, und 16.5.2 formuliert die
 * Zwei ausdruecklich fuer die Hyrox-Wochenstruktur (Kraft schwer +
 * Compromised/Block). Gezaehlt werden TAGE, nicht Zeilen — ein AM/PM-Paar
 * an einem harten Tag ist ein harter Tag.
 */
function pruefeHyroxDichte(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  if (ctx.sport !== "hyrox") return [];
  if (ctx.wechselGrund) return [];
  const datenSortiert = [...new Set(plan.map((t) => t.date))].sort();
  if (datenSortiert.length < 7) return [];
  const fenster = new Set(datenSortiert.slice(0, 7));
  const tage = plan.filter((t) => fenster.has(t.date));
  if (tage.some((t) => t.sessionTyp === "wettkampf")) return [];
  const harteTage = new Set(
    tage
      .filter((t) => HARTE_TYPEN.has(t.sessionTyp ?? "") || HYROX_HART.test(`${t.title} ${t.detail}`))
      .map((t) => t.date),
  );
  if (harteTage.size <= HYROX_HARTE_TAGE_MAX) return [];
  return [
    {
      datum: datenSortiert[0],
      art: "intensitaet",
      stufe: "warnung",
      text: `Woche ab ${datenSortiert[0]}: ${harteTage.size} harte Tage — Hyrox traegt hoechstens ${HYROX_HARTE_TAGE_MAX} (z. B. Kraft schwer + Compromised/Block), alles dazwischen Technik oder locker (R-61, 16.5.2). Bei knapper Woche fallen die Streich-Einheiten, nicht der Anker.`,
    },
  ];
}

const TAG_MS = 86_400_000;
const tageZwischen = (von: string, bis: string) =>
  Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / TAG_MS);
const plusTage = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * TAG_MS).toISOString().slice(0, 10);

/**
 * Check 10: Masters (R-83 / 1.3).
 *
 * Drei Zusagen, alle aus dem Abschnitt, mit dem Entscheid vom 24.10.2026 zur
 * Blockwoche (lib/masters.ts, Kopf):
 *   - harte Tage mindestens 72 h auseinander, ausserhalb der Blockwoche
 *     hoechstens zwei pro Zykluswoche;
 *   - in der REDUZIERTEN Blockwoche (ab ~50 J. oder unter 8 h) hoechstens drei,
 *     mindestens 48 h auseinander — die kuerzere Haelfte des verteilten
 *     Modells ("1 Qualitaetsreiz alle 2-3 Tage"), das der Abschnitt erlaubt;
 *     in der Blockwoche der 45-49-Jaehrigen mit >= 8 h gilt nichts davon;
 *   - mind. alle 1-2 Wochen ein echter VO2max-Reiz mit Dosis (Update vom
 *     11.11.2026; nur wo die vergangenen Planzeilen bekannt sind, nicht fuer
 *     Einsteiger und nicht waehrend eines Entwicklungsblocks — den zaehlt der
 *     Wochenvertrag, pruefeVo2maxBlock).
 *
 * Geprueft werden die ersten sieben Tage des Fensters plus die Vorwoche fuer
 * den ersten Abstand — dieselbe Wahl wie bei Check 6, aus denselben Gruenden.
 * Ein Wettkampf ist ein harter Tag (der Abstand danach zaehlt), eine
 * Wettkampfwoche bekommt aber keinen Deckel: Taper und Erholung drumherum
 * passen auf keine normale Woche.
 */
function pruefeMasters(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const m = ctx.masters;
  if (!m) return [];
  if (ctx.wechselGrund) return [];
  const datenSortiert = [...new Set(plan.map((t) => t.date))].sort();
  if (datenSortiert.length === 0) return [];
  const start = datenSortiert[0];
  const ende = plusTage(start, 6);
  const hyrox = ctx.sport === "hyrox";
  const istHart = (t: { sessionTyp?: string | null; title?: string | null; detail?: string | null }) =>
    HARTE_TYPEN.has(t.sessionTyp ?? "") ||
    t.sessionTyp === "wettkampf" ||
    (hyrox && HYROX_HART.test(`${t.title ?? ""} ${t.detail ?? ""}`));

  // Datum -> ist es ein Wettkampf? Gezaehlt werden TAGE, nicht Zeilen.
  const harte = new Map<string, boolean>();
  for (const t of [...(ctx.vorwoche ?? []), ...plan]) {
    if (t.date > ende || !istHart(t)) continue;
    harte.set(t.date, (harte.get(t.date) ?? false) || t.sessionTyp === "wettkampf");
  }
  const tage = [...harte.keys()].sort();
  const befunde: Befund[] = [];

  // ── Abstaende ──
  for (let i = 1; i < tage.length; i++) {
    const vor = tage[i - 1];
    const nach = tage[i];
    if (nach < start) continue;
    const imBlock = blockwocheAm(m, vor) && blockwocheAm(m, nach);
    if (imBlock && !m.rahmen.blockReduziert) continue;
    const min = imBlock ? BLOCK_VERTEILT_ABSTAND_TAGE : HARTE_TAGE_ABSTAND_TAGE;
    const abstand = tageZwischen(vor, nach);
    if (abstand >= min) continue;
    befunde.push({
      datum: nach,
      art: "intensitaet",
      stufe: "warnung",
      text: imBlock
        ? `${nach}: harter Tag ${abstand * 24} h nach dem vom ${vor} — in deiner reduzierten Blockwoche (${m.rahmen.blockGrund}) mindestens ${BLOCK_VERTEILT_ABSTAND_TAGE * 24} h, besser 72 h (R-83, 1.3).`
        : `${nach}: harter Tag ${abstand * 24} h nach dem vom ${vor} — ab 45 mindestens 72 h zwischen harten Tagen, die Erholung verlangsamt sich mit dem Alter (R-83, 1.3).`,
    });
  }

  // ── Deckel je Zykluswoche ──
  // Seit dem 12.11.2026 ist eine Zykluswoche die Kalenderwoche (lib/zyklus.ts
  // zyklusStichtag) — dieselbe Woche, die blockwocheAm und der Wochenvertrag meinen.
  // Vorher zaehlte hier die Woche ab dem Wochentag der Registrierung.
  const wochen = new Map<string, string[]>();
  for (const d of tage) {
    const w = wochenMontag(d);
    wochen.set(w, [...(wochen.get(w) ?? []), d]);
  }
  for (const [, daten] of wochen) {
    if (!daten.some((d) => d >= start)) continue;
    if (daten.some((d) => harte.get(d))) continue;
    const block = blockwocheAm(m, daten[0]);
    if (block && !m.rahmen.blockReduziert) continue;
    const max = block ? BLOCK_QUALITAET_MAX : HARTE_TAGE_MAX;
    if (daten.length <= max) continue;
    befunde.push({
      datum: daten[0],
      art: "intensitaet",
      stufe: "warnung",
      text: block
        ? `Blockwoche ab ${daten[0]}: ${daten.length} harte Tage — reduziert (${m.rahmen.blockGrund}) sind es hoechstens ${BLOCK_QUALITAET_MAX} mit 72 h Abstand, oder das verteilte Modell (R-83, 1.3).`
        : `Woche ab ${daten[0]}: ${daten.length} harte Tage — ab 45 ${m.rahmen.mitBlockwoche ? "ausserhalb der Blockwoche " : ""}hoechstens ${HARTE_TAGE_MAX} (R-83, 1.3).`,
    });
  }

  // ── VO2max-Pflicht (Erhalt) ──
  // Laeuft ein Entwicklungsblock, zaehlt ihn der Wochenvertrag je Woche als Abmachung
  // (pruefeVo2maxBlock) — der Erhaltungshinweis sagte dasselbe ein zweites Mal.
  const startMontag = wochenMontag(start);
  const imBlock = ctx.wochen?.soll(startMontag, plusTage(startMontag, 6)).vo2max != null;
  const erhalt = m.rahmen.vo2maxPflicht && !imBlock ? vo2maxErhaltBefund(plan, m.vo2max, start, ende, true) : null;
  if (erhalt) befunde.push(erhalt);

  // ── Der Wochenstandard ab 45 (Fynns Delta vom 14.11.2026) ──
  // Nicht mehr harte Tage, aber ein hoeherer VO2max-Anteil daran: bei zwei harten Tagen in der
  // Woche ist einer VO2max (mit Dosis). Nicht in der Blockwoche (eigene Masters-Regel), nicht
  // in einer Wettkampfwoche, und nicht doppelt neben dem Erhaltungshinweis.
  if (m.rahmen.vo2maxPflicht && !imBlock && !erhalt && !blockwocheAm(m, start)) {
    const imFenster = tage.filter((d) => d >= start && d <= ende);
    const vo2 = plan.some((t) => t.date >= start && t.date <= ende && vo2maxReizMitDosis(t));
    if (imFenster.length >= 2 && !imFenster.some((d) => harte.get(d)) && !vo2) {
      befunde.push({
        datum: imFenster[0],
        art: "intensitaet",
        stufe: "hinweis",
        text:
          `Woche ab ${imFenster[0]}: ${imFenster.length} harte Tage, keiner davon ein VO2max-Reiz mit Dosis — ab 45 ist bei zwei harten Tagen ` +
          `der Standard je Woche 1x VO2max (mind. 12 Min ueber der Schwelle, gelenkschonend: Huegel oder Kurzintervalle) und 1x Schwelle.`,
      });
    }
  }
  return befunde;
}

/**
 * Der VO2max-Erhalt: hoechstens 14 Tage ohne VO2max-Reiz mit Dosis. EINE Rechnung fuer
 * Masters (Check 10, Begruendung mit dem Alter) und alle anderen mit Ausdauerkern (seit dem
 * 16.11.2026, pruefeVo2maxErhalt). Nur mit Dosis (12 Min ueber der Schwelle): eine Serie
 * 30/15 "faerbt" nur. In einer Woche ohne Intensitaet (krank, Beschwerde, Wiedereinstieg) und
 * in Taper, Entlastung oder Lager fragt niemand: diese Ausnahmen beginnen alle heute und setzen
 * so den Wechselgrund, vor dem pruefeMasters und pruefeVo2maxErhalt gar nicht erst pruefen.
 */
function vo2maxErhaltBefund(
  plan: PruefbarerTag[],
  v: Vo2maxStand | null | undefined,
  start: string,
  ende: string,
  masters: boolean,
): Befund | null {
  if (v?.tageSeit == null) return null;
  const geplant = plan.filter((t) => t.date >= start && t.date <= ende && vo2maxReizMitDosis(t)).map((t) => t.date).sort()[0];
  // Schon ueberfaellig, und die Woche plant ihn ein: mehr geht nicht. Vorher stand auch dann
  // "der naechste erst am …" — gegen genau die Planung, die die Regel verlangt.
  if (geplant && v.tageSeit >= VO2MAX_SPAETESTENS_TAGE) return null;
  const luecke = geplant ? v.tageSeit + tageZwischen(start, geplant) : v.tageSeit + 7;
  if (luecke <= VO2MAX_SPAETESTENS_TAGE) return null;
  return {
    datum: geplant ?? start,
    art: "intensitaet",
    stufe: "hinweis",
    text:
      `${v.letzter ? `Letzter VO2max-Reiz am ${v.letzter}` : `Seit ${v.tageSeit} Tagen kein VO2max-Reiz im Plan`}` +
      `${geplant ? `, der naechste erst am ${geplant}` : ", und auch diese Woche keiner"} — ` +
      (masters
        ? `ab 45 gehoert mind. alle 1-2 Wochen einer hinein, mit mind. 12 Min ueber der Schwelle ` +
          `(Ueber-Schwellen-Format, Ronnestad-Kurzintervalle oder Bossi-Variation): VO2max verfaellt im Alter schneller als die Schwelle (R-83, 1.3).`
        : `mind. alle 1-2 Wochen (hoechstens 14 Tage Abstand) gehoert einer hinein, mit mind. 12 Min ueber der Schwelle ` +
          `(Ueber-Schwellen-Format, Ronnestad-Kurzintervalle oder Bossi-Variation): sonst verdraengt die Schwellenarbeit ihn ueber Monate.`),
  };
}

/**
 * VO2max-Erhalt fuer alle mit Ausdauerkern ohne Masters-Rahmen (Fynns Delta vom 14.11.2026,
 * "VO2max universell"; Masters prueft Check 10). Geprueft werden die ersten sieben Tage des
 * Fensters, wie in Check 10, und nur, wo die vergangenen Planzeilen bekannt sind.
 */
function pruefeVo2maxErhalt(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const e = ctx.vo2maxErhalt;
  if (!e || ctx.masters || ctx.wechselGrund) return [];
  const daten = [...new Set(plan.map((t) => t.date))].sort();
  if (daten.length === 0) return [];
  const start = daten[0];
  const startMontag = wochenMontag(start);
  if (ctx.wochen?.soll(startMontag, plusTage(startMontag, 6)).vo2max != null) return [];
  const b = vo2maxErhaltBefund(plan, e.stand, start, plusTage(start, 6), false);
  return b ? [b] : [];
}

/**
 * Check 11: Session-Varianten Rad/Lauf (R-84 / 4.2).
 *
 * Die Rotation selbst ist gerechnet (lib/sessionVarianten.ts) und haelt die
 * Monotonie-Regel per Konstruktion. Pruefen laesst sich hier, ob der Plan sie
 * ueberhaupt umsetzt — drei oder mehr lockere Rad-/Lauf-Einheiten, von denen
 * keine eine Variante traegt, sind genau die Monotonie, gegen die 4.2 steht —
 * und ob ein Einsteiger nur bekommt, was 4.2 ihm erlaubt.
 *
 * Nur Hinweise: die Variante ist ein Werkzeug gegen Monotonie, keine
 * Sicherheitsgrenze.
 */
function pruefeVarianten(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const v = ctx.varianten;
  if (!v) return [];
  if (ctx.wechselGrund) return [];
  const datenSortiert = [...new Set(plan.map((t) => t.date))].sort();
  if (datenSortiert.length === 0) return [];
  const ende = plusTage(datenSortiert[0], 6);
  const tage = plan.filter((t) => t.date <= ende);
  const text = (t: PruefbarerTag) => `${t.title} ${t.detail}`;
  const radLauf = (t: PruefbarerTag) => {
    const s = sportAus(t);
    return s === "run" || s === "ride";
  };
  const locker = tage.filter((t) => t.sessionTyp === "z1z2" && radLauf(t));
  const befunde: Befund[] = [];

  if (locker.length >= 3 && !locker.some((t) => litVarianteAus(text(t)))) {
    befunde.push({
      datum: datenSortiert[0],
      art: "intensitaet",
      stufe: "hinweis",
      text: `Woche ab ${datenSortiert[0]}: ${locker.length} lockere Rad-/Lauf-Einheiten, alle gleich gebaut — die Ausgestaltung rotiert (gleichmaessig, Kadenz-Bloecke, Antritte am Ende, Fahrtspiel, Negative Split), sonst wird es monoton. Zone und Dauer bleiben (R-84, 4.2).`,
    });
  }

  if (v.level === "einsteiger") {
    const zuViel = tage.filter((t) => {
      if (!radLauf(t)) return false;
      if (t.sessionTyp === "z1z2") {
        const l = litVarianteAus(text(t));
        return l === "V4" || l === "V5";
      }
      if (t.sessionTyp === "hit") {
        const h = vo2maxVarianteAus(text(t));
        return h === "b" || h === "c";
      }
      return false;
    });
    for (const t of zuViel) {
      befunde.push({
        datum: t.date,
        art: "intensitaet",
        stufe: "hinweis",
        text: `${t.title}: Einsteiger bekommen nur die gleichmaessige Form, Kadenz-Bloecke und Antritte am Ende, bei VO2max nur die klassische Form oder den Huegel (R-84, 4.2).`,
      });
    }
  }
  return befunde;
}

/**
 * Check 11b: die Einheitenfamilien (lib/einheitenFamilien.ts), nur fuer Laufen und Rad.
 *
 * Jede ganze Woche mindestens einmal Antritt und Sprint am Ende einer lockeren Einheit — ausser
 * krank, mit einer Beschwerde, die die Hauptsportart sperrt, und im Wiedereinstieg ohne
 * Intensitaet; Entlastung, Taper und Test lassen die Steigerungen stehen. Und keine Form dreimal
 * in Folge am selben Wochentag, gezaehlt ueber die vergangenen Zeilen und den Plan.
 *
 * Nur Hinweise: beides haelt die Beine schnell und den Reiz frisch, keine Sicherheitsgrenze.
 */
function pruefeFamilien(plan: PruefbarerTag[], ctx: PruefKontext, bilanzen: WochenBilanz[]): Befund[] {
  const f = ctx.familien;
  if (!f || plan.length === 0) return [];
  const heute = ctx.wochen?.heute ?? [...plan.map((t) => t.date)].sort()[0];
  const befunde: Befund[] = [];
  for (const woche of [...new Set(plan.map((t) => wochenMontag(t.date)))].sort()) {
    const sonntag = shiftIsoDate(woche, 6);
    if (sonntag < heute || f.antrittAusgenommen(woche)) continue;
    const bilanz = bilanzen.find((b) => b.montag === woche);
    const tage = plan.filter((t) => t.date >= woche && t.date <= sonntag);
    const ganz = bilanz ? bilanz.vollstaendig : new Set(tage.map((t) => t.date)).size === 7;
    if (!ganz) continue;
    const erster = tage.map((t) => t.date).sort()[0] ?? woche;
    const vorher: PruefbarerTag[] = (ctx.vorwoche ?? [])
      .filter((t) => t.date >= woche && t.date < erster)
      .map((t) => ({ ...t, title: t.title ?? "", detail: t.detail ?? "" }));
    const alle = [...vorher, ...tage].filter((t) => t.outcome !== "ausgefallen");
    if (alle.some((t) => formenDerZeile(t).some((x) => x.familie === "antritt"))) continue;
    const locker = alle.filter((t) => {
      if (t.sessionTyp !== "z1z2") return false;
      const s = sportAus(t);
      return s === "run" || s === "ride";
    });
    if (locker.length < 2) continue;
    befunde.push({
      datum: woche,
      art: "intensitaet",
      stufe: "hinweis",
      text: `Woche ab ${kurzDatumSanity(woche)}: keine Einheit mit Antritt und Sprint — jede Woche gehoert mindestens eine lockere Einheit mit Steigerungen oder kurzen Sprints am Ende dazu (kein harter Tag; Form nach «## Einheitenfamilien»).`,
      athletenText: `In der Woche ab ${kurzDatumSanity(woche)} steht keine Einheit mit Steigerungen oder kurzen Sprints. Ein paar kurze, schnelle Abschnitte am Ende einer lockeren Einheit halten die Beine schnell — sag es dem Coach, er baut sie ein.`,
    });
  }
  for (const b of monotonieBefunde([...f.vergangen, ...plan], heute)) {
    befunde.push({ datum: b.datum, art: "intensitaet", stufe: "hinweis", text: b.text, athletenText: b.athletenText });
  }
  return befunde;
}

/**
 * Ein Fahrtag ohne vorab benannten Ersatz (lib/fahrtagPlanB.ts). Nur ein Befund fuer den Coach:
 * ohne athletenText steht er nicht auf /plan, aber im Kontext, und der Coach kann ihn nachtragen.
 */
function pruefePlanB(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  if (ctx.sport !== "mx" || plan.length === 0) return [];
  const ab = ctx.wochen?.heute ?? [...plan.map((t) => t.date)].sort()[0];
  return fahrtageOhnePlanB(plan, ab).map((b) => ({ datum: b.datum, art: "intensitaet" as const, stufe: "hinweis" as const, text: b.text }));
}

/**
 * Ein Fahrtag an einem Tag, den der Athlet abgesagt hat (lib/verfuegbarkeit.ts) — eine Warnung
 * auf /plan in seinen Worten. Der Neuaufbau zaehlt denselben Befund im Zweitversuch.
 */
function pruefeVerfuegbarkeit(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  if (ctx.sport !== "mx" || plan.length === 0 || !ctx.verfuegbarkeit) return [];
  const ab = ctx.wochen?.heute ?? [...plan.map((t) => t.date)].sort()[0];
  return fahrtagTrotzAbsage(plan, ctx.verfuegbarkeit, ab).map((b) => ({
    datum: b.datum,
    art: "struktur" as const,
    stufe: "warnung" as const,
    text: b.text,
    athletenText: b.athletenText,
  }));
}

/**
 * Check 12: Arm-Pump-Praevention beim MX-Athleten (R-82 / 16.4.10).
 *
 * "2x/Woche als 10-15-Min-Baustein im bestehenden Kraft-Slot, kein separates
 * Modul" — der Baustein lebt IN den Krafteinheiten. Erwartet wird er deshalb
 * in so vielen Krafteinheiten der Woche, wie es gibt, hoechstens zwei: wer
 * nur eine Krafteinheit hat (Erhaltungsdosis), bekommt ihn einmal, und eine
 * eigene zweite Einheit nur dafuer verlangt die Regel nicht.
 *
 * Nur ein Hinweis, und dieselben Ausnahmen wie bei Check 7: in einer Woche
 * mit Krankheit oder einer vereinbarten Kraftpause ist eine Kraftwoche ohne ihn
 * die Absicht. Je Kalenderwoche, wie die Kraft selbst.
 */
function pruefeArmPump(plan: PruefbarerTag[], ctx: PruefKontext, bilanzen: WochenBilanz[]): Befund[] {
  if (ctx.sport !== "mx") return [];
  const heute = ctx.wochen?.heute ?? "";
  const befunde: Befund[] = [];
  for (const woche of [...new Set(plan.map((t) => wochenMontag(t.date)))].sort()) {
    const sonntag = shiftIsoDate(woche, 6);
    if (sonntag < heute) continue;
    const bilanz = bilanzen.find((b) => b.montag === woche);
    const tage = plan.filter((t) => t.date >= woche && t.date <= sonntag);
    // Ohne Wochenvertrag (nur die Sportart im Kontext) gilt eine Woche als
    // beurteilbar, wenn alle sieben Tage im Plan stehen.
    const ganz = bilanz ? bilanz.vollstaendig : new Set(tage.map((t) => t.date)).size === 7;
    if (!ganz || bilanz?.kraft?.ausgenommen) continue;
    const kraft = tage.filter(istKraftZeile);
    if (kraft.length === 0) continue;
    const soll = Math.min(ARM_PUMP_PRO_WOCHE, kraft.length);
    const mit = kraft.filter((t) => istArmPumpBaustein(`${t.title} ${t.detail}`)).length;
    if (mit >= soll) continue;
    befunde.push({
      datum: woche,
      art: "kraft",
      stufe: "hinweis",
      text:
        mit === 0
          ? `Woche ab ${woche}: keine Krafteinheit traegt den Arm-Pump-Baustein — 2x pro Woche 10-15 Min Haltekraft, exzentrische Unterarm-Arbeit, Griff-Kraftausdauer und Schulterguertel im Kraft-Slot (R-82, 16.4.10).`
          : `Woche ab ${woche}: nur ${mit} von ${soll} Krafteinheiten tragen den Arm-Pump-Baustein — vorgesehen ist er 2x pro Woche im Kraft-Slot (R-82, 16.4.10).`,
    });
  }
  return befunde;
}

/**
 * Check 8: Plyometrie-Dosierung (R-67 / 8.6).
 *
 * Bodenkontakte sind die Dosierungsgroesse — eine Einheit ueber der
 * Kontaktzahl ihrer Stufe oder auf einer Stufe, die der Athlet noch nicht
 * tragen darf, ist ein Verletzungsrisiko, das sich erst Wochen spaeter zeigt.
 * "Immer frisch" laesst sich am Text nur grob pruefen; die Uhrzeit-Reihenfolge
 * kennt der Plan hier nicht.
 */
function pruefePlyo(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const rahmen = ctx.plyo;
  if (!rahmen) return [];
  const befunde: Befund[] = [];
  for (const tag of plan) {
    if (!istPlyoEinheit(tag.title, tag.detail)) continue;
    const text = `${tag.title} ${tag.detail}`;
    const stufe = plyoStufeAus(text) ?? 1;
    const kontakte = kontakteAus(text);
    if (stufe > rahmen.maxStufe) {
      befunde.push({
        datum: tag.date,
        art: "kraft",
        stufe: "warnung",
        text: `${tag.title}: Plyometrie Stufe ${stufe}, erlaubt ist hoechstens Stufe ${rahmen.maxStufe} (R-67, 8.6${rahmen.hinweis ? " — " + rahmen.hinweis : ""}).`,
      });
      continue;
    }
    const max = PLYO_STUFEN[stufe].kontakteMax;
    if (kontakte != null && max != null && kontakte > max) {
      befunde.push({
        datum: tag.date,
        art: "kraft",
        stufe: "warnung",
        text: `${tag.title}: ${kontakte} Bodenkontakte auf Stufe ${stufe} — die Stufe traegt hoechstens ${max} (R-67, 8.6). Die Kontaktzahl ist die Dosierungsgroesse, nicht die Dauer.`,
      });
    }
    if (/am ende|zum schluss|nach (dem|der|den) (intervall|schwelle|hit|hauptteil)/i.test(text)) {
      befunde.push({
        datum: tag.date,
        art: "kraft",
        stufe: "hinweis",
        text: `${tag.title}: Plyometrie gehoert FRISCH an den Anfang der Einheit oder auf einen eigenen Tag, nie ans Ende einer harten Einheit (R-67).`,
      });
    }
  }
  return befunde;
}

/**
 * Check 5: Sprach-/Tonalitaetspruefung (Abschnitt 7, Checkliste Schritt 12).
 *
 * Der einzige Befund im Projekt, der nichts ueber das Training aussagt,
 * sondern ueber den Text darueber. Er steht trotzdem hier und nicht in einem
 * Analysewerkzeug, weil das Anforderungsdokument ihn ausdruecklich als
 * Pflichtschritt VOR der Ausgabe fuehrt — und weil er nur an dieser einen
 * Stelle sowohl den neuen Plan als auch die Vorwoche sieht.
 *
 * Bewusst OHNE Datum am Befund: gemeldet wird der Plan als Ganzes, nicht ein
 * Tag. Einen einzelnen Tag anzuhaengen wuerde nahelegen, dass es reicht, den
 * umzuschreiben.
 */
function pruefeSprache(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const vor = ctx.vorwoche;
  if (!vor || vor.length === 0) return [];

  // Deload, Taper, Testwoche, Lager: dort ist der Text sachlich enger
  // ("Umfang zuruecknehmen, Frische konservieren") und aehnelt sich
  // zwangslaeufig. Dieselbe Schranke wie bei Check 4 und Check 6.
  if (ctx.wechselGrund) return [];

  const urteil = pruefeTonalitaet(plan as TonTag[], vor as TonTag[]);
  if (urteil.wert === null || urteil.wert < SCHWELLE_HINWEIS) return [];

  const prozent = Math.round(urteil.wert * 100);
  return [
    {
      art: "tonalitaet",
      stufe: urteil.wert >= SCHWELLE_WARNUNG ? "warnung" : "hinweis",
      text:
        `Die Begründungen wiederholen sich: verglichen mit der Vorwoche sind sie zu ${prozent} % wortgleich, nachdem alle Zahlen entfernt wurden (${urteil.paare} verglichene Einheiten). ` +
        `Das deutet auf Textbausteine mit eingesetzten Zahlen statt auf eine Begründung, die diese Woche meint.`,
    },
  ];
}

/**
 * Gilt die Generierung als abgeschlossen?
 *
 * Woertlich aus dem Anforderungsdokument (§6, Check 3): bei einem fehlenden
 * bestaetigten Fixtermin "darf die Generierung nicht als abgeschlossen gelten".
 */
export function planUnvollstaendig(befunde: Befund[]): boolean {
  return befunde.some((b) => b.stufe === "fehler");
}

/**
 * Montag der Kalenderwoche, in der das Datum liegt. null bei unlesbarem Datum.
 *
 * Reine Datums-Arithmetik auf 12:00 UTC, damit die beiden Zeitumstellungen im
 * Jahr die Woche nicht verschieben — dieselbe Vorsichtsmassnahme wie in
 * lib/time.ts.
 */
function kalenderwoche(iso: string): string | null {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  // getUTCDay(): 0 = Sonntag. Der Montag liegt also (tag+6)%7 Tage zurueck.
  const zurueck = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - zurueck);
  return d.toISOString().slice(0, 10);
}

/**
 * Das Datum eines Wochentags innerhalb der Woche, die am `montag` beginnt.
 *
 * Reine Datums-Arithmetik ueber Date.UTC — die Zeitumstellungen duerfen hier
 * nicht durchschlagen (dieselbe Regel wie in lib/time.ts).
 */
function datumImWochentag(montagIso: string, tag: string): string | null {
  const i = WOCHENTAGE_KURZ.indexOf(tag);
  if (i < 0) return null;
  const [j, m, t] = montagIso.split("-").map(Number);
  if (!j || !m || !t) return null;
  return new Date(Date.UTC(j, m - 1, t + i)).toISOString().slice(0, 10);
}

/** Montag zuerst — passend zu `kalenderwoche`, das auf den Montag normiert. */
const WOCHENTAGE_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Eine Zeile fuers Log — genug, um einen Fehlschlag spaeter zuzuordnen. */
export function befundeZeile(befunde: Befund[]): string {
  if (befunde.length === 0) return "Sanity-Check: keine Auffaelligkeiten.";
  const warnungen = befunde.filter((b) => b.stufe === "warnung").length;
  return `Sanity-Check: ${befunde.length} Befunde (${warnungen} Warnungen) — ${befunde.map((b) => b.text).join(" | ")}`;
}
