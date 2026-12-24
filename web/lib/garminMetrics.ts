// Garmins eigene Trainings-Kennzahlen abrufen — die Tiefe, die dem Sync bisher fehlte.
//
// HINTERGRUND: `garmin-connect-sdk` (npm) deckt nur Aktivitaeten, Schlaf,
// Herzfrequenz, Stress, Body Battery, HRV und Workouts ab. Alles, was Garmin
// SELBST an Trainingsanalyse rechnet — VO2max, Trainingsstatus, Training
// Readiness, Wettkampfprognosen, Laktatschwelle, FTP, Endurance/Hill Score —
// liegt hinter undokumentierten Endpunkten, die wir bisher haetten raten
// muessen. Deshalb war das bewusst nicht gebaut (siehe CLAUDE.md, Session 16).
//
// Die Pfade hier stammen aus der oeffentlichen Python-Bibliothek
// `garminconnect` (cyberjunky/python-garminconnect, MIT) — derselben, auf der
// der private MCP-Server des Nutzers mit seinen 124 Funktionen aufsetzt. Sie
// sind damit nicht geraten, sondern aus laufendem Code uebernommen.
//
// GRUNDREGEL, wie bei jeder inoffiziellen Anbindung in diesem Projekt: jede
// einzelne Abfrage ist gekapselt. Faellt eine aus (Metrik vom Geraet nicht
// unterstuetzt, Garmin aendert ein Feld, kein Wert an diesem Tag), fehlt genau
// dieser Wert — nie der ganze Sync. Gelesen wird tolerant ueber
// Feldnamen-Kandidaten statt ueber ein starres Schema; genau daran sind Schlaf
// und HRV monatelang gescheitert (Session 16).

import { paceIstPlausibel, type SchwellenFeld } from "./thresholds";
import { schwellenText, springtZuWeit } from "./schwellenPruefung";
import type { PerformanceSettings, SchwelleOffen } from "@/db/schema";
import { GarminRateLimitError } from "garmin-connect-sdk";
import { garminRawGetAny } from "./garminConnect";
import { fetchGarminWeekly, gewichtKgAusGarmin, renderSchuhWarnung, type GarminWochenblock } from "./garminWeekly";
import { uhrTagKurz, type GarminTag, type GarminTagVerlauf } from "./garminTag";
import { RHR_DEVICE } from "./restingHrMethod";
import { shiftIsoDate } from "./time";
import { disziplinReihenfolge, laufRadFolge, ordneNachDisziplin, type Disziplin } from "./sportreihe";
import { formatWert } from "./svgChart";
import { lesePrognoseVerlauf, lesePrognoseVerlaufStand, nachladeZeitraum, prognoseNachladenFaellig, type PrognoseVerlaufStand } from "./prognoseVerlauf";

/**
 * Ein einzelner Rekord aus Garmins Bestenliste.
 *
 * WARUM NICHT MEHR `Record<Label, Zahl>`: In genau dieser Form steckten drei
 * Fehler gleichzeitig, alle an echten Produktionsdaten belegt.
 *
 *  1. Die Liste blieb LEER. Gelesen wurde nur `typeLabel`, und das liefert
 *     Garmin bei beiden echten Konten nie (die /admin-Diagnose meldet fuer
 *     fynn `Liste[13]`, fuer erich `Liste[11]` — jeweils mit den Schluesseln
 *     `{id, typeId, status, activityId, activityName, activityType, ..., value,
 *     prStartTimeGmt}`). 24 echte Rekorde, davon 0 gespeichert.
 *  2. Der Aktivitaetsname als Ersatzschluessel war weder eindeutig (mehrere
 *     Rekorde derselben Einheit ueberschrieben sich) noch aussagekraeftig
 *     (Ortsnamen wie "Kuenten Radfahren" als Rekordart).
 *  3. Die EINHEIT haengt an der Rekordart und war damit unbekannt — Sekunden
 *     bei Zeitrekorden, Meter bei Distanzrekorden, Watt bei Leistungsrekorden.
 *     `formatDauer` machte daraus stumpf eine Uhrzeit: 63873.69 (63.9 km)
 *     erschien als "17:44:33".
 *
 * `typeId` ist der stabile, eindeutige Schluessel, den Garmin selbst mitgibt.
 * Die Einheit wird MITGEFUEHRT statt vom Renderer angenommen — solange sie
 * nicht belegt ist, steht dort "unbestaetigt" und der Rohwert wird als Rohwert
 * gezeigt. Das ist der ausdrueckliche Verzicht auf eine Vermutung: in diesem
 * Projekt sind aus genau solchen Vermutungen schon "Verhaeltnis 29.00" (ein
 * Prozentwert) und "Fitnessalter = Kalenderalter" entstanden.
 */
export type GarminBestleistung = {
  /** Garmins eigene Rekordart-Nummer — eindeutig und stabil, anders als der Name. */
  typeId: number | null;
  /** Garmins Klartext-Label, falls das Konto eines liefert (bei beiden echten Konten: nein). */
  label: string | null;
  /** "running", "cycling", ... — grenzt die moegliche Bedeutung ein. */
  aktivitaetsTyp: string | null;
  datum: string | null;
  wert: number;
  /**
   * Wofuer `wert` steht. "unbestaetigt" bleibt der Rueckfall fuer typeIds,
   * die REKORD_ARTEN nicht kennt — dort landet der Rohwert statt einer
   * geratenen Formatierung.
   */
  einheit: "sekunden" | "meter" | "hoehenmeter" | "watt" | "schritte" | "tage" | "unbestaetigt";
};

/**
 * Zuordnung typeId -> Rekordart, BELEGT an den Rohwerten eines echten Kontos
 * (bestleistungenRoh vom 30.08.2026) im Abgleich mit dessen Aktivitaeten —
 * nicht geraten (die "Verhaeltnis 29.00"-Lehre):
 *  - 8 (cycling) = 114'940.9, datiert 30.08. — die an DIESEM Tag gefahrene
 *    Runde hatte exakt 114.94 km: laengste Fahrt in METERN. Damit ist die
 *    Meter-Familie belegt (7 = laengster Lauf, 12.62 km, konsistent mit dem
 *    Konto, dessen laengster neuerer Lauf 11.64 km ist).
 *  - 3 (running) = 1'286.6, datiert auf den Tag des Testlaufs (17.08.):
 *    21:27 fuer 5 km passt zu dessen harten Abschnitten — Zeit in SEKUNDEN
 *    (1 = 1 km, 2 = 1 Meile, 4 = 10 km, 5/6 = HM/Marathon, 11 = 40 km Rad).
 *  - 9 (cycling) = 1'490, datiert auf die Livigno-Bergausfahrt: Hoehenmeter
 *    einer Fahrt.
 *  - 10 (cycling) = 201.3 bei FTP 200, Fahrt mit NP 174 / max 1'159 W:
 *    beste 20-Minuten-Leistung in WATT.
 *  - 12/13/14 (ohne Sportart) = 47'263 / 102'071 / 359'599: meiste Schritte
 *    Tag/Woche/Monat; 15 = 6: laengste Serie mit erreichtem Schrittziel.
 * Ein unbekannter typeId faellt weiter auf "unbestaetigt" — lieber der
 * Rohwert als eine falsche Einheit.
 *
 * ZUSAETZLICH BESTAETIGT: der Athlet hat die formatierte Liste am 30.08.2026
 * gegen die Bestleistungen-Ansicht seiner Garmin-App gehalten — "stimmen".
 * Damit ist die Zuordnung doppelt belegt (Daten-Abgleich + Sichtpruefung).
 */
const REKORD_ARTEN: Record<number, { label: string; einheit: GarminBestleistung["einheit"] }> = {
  1: { label: "Schnellster Kilometer", einheit: "sekunden" },
  2: { label: "Schnellste Meile", einheit: "sekunden" },
  3: { label: "Schnellste 5 km", einheit: "sekunden" },
  4: { label: "Schnellste 10 km", einheit: "sekunden" },
  5: { label: "Schnellster Halbmarathon", einheit: "sekunden" },
  6: { label: "Schnellster Marathon", einheit: "sekunden" },
  7: { label: "Laengster Lauf", einheit: "meter" },
  8: { label: "Laengste Fahrt", einheit: "meter" },
  9: { label: "Meiste Hoehenmeter in einer Fahrt", einheit: "hoehenmeter" },
  10: { label: "Beste 20-Minuten-Leistung", einheit: "watt" },
  11: { label: "Schnellste 40 km", einheit: "sekunden" },
  12: { label: "Meiste Schritte an einem Tag", einheit: "schritte" },
  13: { label: "Meiste Schritte in einer Woche", einheit: "schritte" },
  14: { label: "Meiste Schritte in einem Monat", einheit: "schritte" },
  15: { label: "Laengste Schrittziel-Serie", einheit: "tage" },
};

/** Fuer Tests und Katalog: die belegte Rekordart zu einer typeId. */
export function rekordArt(typeId: number | null | undefined): { label: string; einheit: GarminBestleistung["einheit"] } | null {
  return typeId != null ? (REKORD_ARTEN[typeId] ?? null) : null;
}

/** Was Garmin an fertiger Trainingsanalyse liefert. Alles optional. */
export type GarminSnapshot = {
  date: string;
  /** VO2max Laufen / Radfahren, Fitnessalter. */
  vo2maxRunning: number | null;
  vo2maxCycling: number | null;
  /**
   * NICHT von Garmin: das Datum des juengsten Laufs in UNSEREN Aktivitaeten
   * (repo.getLetzterLauf), beim Lesen dazugeschrieben (getLatestGarminSnapshot,
   * lib/repo.ts). Nur fuer den Hinweis neben der Lauf-VO2max (vo2maxLaufHinweis).
   * undefined = nicht ermittelt, null = es gibt keinen Lauf.
   */
  letzterLauf?: string | null;
  fitnessAge: number | null;
  /** Garmins eigenes Urteil: PRODUCTIVE, MAINTAINING, OVERREACHING, UNPRODUCTIVE, DETRAINING, RECOVERY, PEAKING. */
  trainingStatus: string | null;
  trainingStatusText: string | null;
  /** Akute Last (7 Tage) und Verhaeltnis zur chronischen — Garmins Pendant zu unserem ACWR. */
  acuteLoad: number | null;
  loadRatio: number | null;
  /** Training Readiness (0-100) inkl. Garmins Begruendung und Erholungszeit. */
  readinessScore: number | null;
  readinessLevel: string | null;
  readinessFeedback: string | null;
  recoveryTimeHours: number | null;
  /** Wettkampfprognosen in Sekunden. */
  race5kSec: number | null;
  race10kSec: number | null;
  raceHalfSec: number | null;
  raceMarathonSec: number | null;
  /** Schwellenwerte — bisher musste der Athlet die auf /analytics selbst eintippen. */
  lactateThresholdHr: number | null;
  /** Laktatschwellen-Pace in min/km (aus Garmins m/s umgerechnet). */
  lactateThresholdPace: number | null;
  ftpWatts: number | null;
  /** Weitere Garmin-Scores. */
  enduranceScore: number | null;
  hillScore: number | null;
  /** Tageswerte aus der Tagesuebersicht. */
  steps: number | null;
  intensityMinutes: number | null;
  floors: number | null;
  /** Garmins EIGENER Ruhepuls (nicht unsere Tagesminimum-Naeherung). */
  restingHr: number | null;
  averageStress: number | null;
  respirationAvg: number | null;
  spo2Avg: number | null;
  /**
   * Garmins Bestenliste, ein Eintrag je Rekordart. Siehe GarminBestleistung
   * fuer die drei Fehler, die das frueher `personalRecords`-Objekt hatte.
   *
   * Das Feld heisst BEWUSST anders als frueher: alte Schnappschuesse tragen
   * unter `personalRecords` ein Objekt, das mit dieser Liste nicht
   * typkompatibel ist. Ein neuer Name laesst sie sauber als "kein Wert"
   * durchfallen, statt einen Renderer auf einer fremden Form abstuerzen zu
   * lassen.
   */
  bestleistungen: GarminBestleistung[];
  /**
   * Die Rohwerte der Bestenliste (typeId, Sportart, Wert) — die Vorlage, mit
   * der sich die Zuordnung typeId -> Rekordart und damit die EINHEIT in einer
   * Zeile belegen laesst, statt sie zu raten.
   *
   * Bewusst IMMER gefuellt und nicht ueber `pruefe`: dessen Diagnose schlaegt
   * nur an, wenn GAR NICHTS gelesen wurde — sobald die Liste (mit
   * unbestaetigter Einheit) gefuellt ist, schwiege sie. Genau derselbe Grund
   * wie bei `runningToleranceRoh`. Sichtbar nur auf /admin.
   */
  bestleistungenRoh?: string | null;
  /**
   * Aktuelles Koerpergewicht in kg.
   *
   * DIE GROESSTE EINZELNE LUECKE, die dieser Schnappschuss schliesst: die
   * Spalte health_metrics.weight_kg existiert seit langem und wird im
   * Coach-Kontext gerendert (lib/coach.ts), wurde von Garmin aber NIE
   * befuellt. Deshalb behaupten alle Ernaehrungs-Prompts, das Gewicht sei
   * unbekannt — obwohl Garmin es hat. An ihm haengen Kalorienbedarf,
   * Kohlenhydratmenge pro Kilo und das RED-S-Screening.
   *
   * Der Sync (lib/sync.ts) liest das hier heraus und schreibt es nach
   * health_metrics.weight_kg — dieser Schnappschuss ist nur der Transportweg.
   */
  weightKg: number | null;
  /**
   * Belastungsvertraeglichkeit beim Laufen (Garmins eigene Grenze) und der
   * tatsaechlich gelaufene Umfang, beides als Wochenlast.
   *
   * ACHTUNG, NOCH NICHT BELEGT — deshalb steht das NICHT im Coach-Kontext,
   * sondern nur in der Diagnose auf /admin:
   *
   * Der Endpunkt ist undokumentiert, und die Python-Bibliothek reicht die
   * Antwort nur durch. Die Feldnamen sind damit geraten. Zwei Fehlerquellen
   * fallen zusammen: (1) `findeZahl` sucht rekursiv und nimmt den ersten
   * Treffer — ein falsch getroffenes Feld ist unsichtbar, weil `pruefe` nur
   * anschlaegt, wenn GAR NICHTS gelesen wurde. (2) Zuvor standen hier auch
   * last-benannte Kandidaten (`optimalLoad`, `maxLoad`, `currentLoad`) — eine
   * Trainingslast ist keine Distanz, waere aber als "km/Woche" gerendert
   * worden. Genau dieser Fehler ist in diesem Projekt schon einmal passiert
   * (`acwrPercent` als "Verhaeltnis 29.00", siehe unten).
   *
   * Deshalb jetzt: nur distanz-benannte Kandidaten, und `runningToleranceRoh`
   * haelt die tatsaechlichen Schluessel der Antwort fest. Sobald daraus der
   * richtige Feldname belegt ist, kann die Zeile in den Kontext zurueck.
   */
  runningToleranceKm: number | null;
  runningToleranceAktuellKm: number | null;
  /** Die tatsaechlichen Schluessel der Vertraeglichkeits-Antwort (Diagnose /admin). */
  runningToleranceRoh?: string | null;
  /**
   * Trinkmenge des Tages und das in Garmin hinterlegte Ziel, in ml.
   * Der Framework-Abschnitt zu Hydration steht laengst im Coach-Kontext —
   * es fehlte nur die Zahl dazu.
   */
  hydrationMl: number | null;
  hydrationZielMl: number | null;
  /** Aus der Waage neben dem Gewicht. Ausgeblendet wie das Gewicht (RF-12). */
  muskelKg?: number | null;
  knochenKg?: number | null;
  wasserPct?: number | null;
  /**
   * Was die Uhr ueber den Tag sonst noch schickt, und der Tag in
   * Viertelstunden (lib/garminTag.ts). Nur ueber die offizielle Verbindung.
   */
  tag?: GarminTag | null;
  verlauf?: GarminTagVerlauf | null;
  /**
   * Der Wochenblock (lib/garminWeekly.ts): Schuh-Kilometer, Gewichtstrend,
   * Schritte, Stress-Wochen, Garmins Kalender, Ziele, Plaene, Geraete.
   *
   * Liegt bewusst IM Schnappschuss statt in einer eigenen Tabelle — es ist
   * derselbe Tagesdatensatz, nur langsamer veraenderlich. Deshalb keine
   * Migration. Wird hoechstens einmal pro Tag geholt (siehe
   * WOCHENBLOCK_MIN_ABSTAND_MS), waehrend der Rest des Schnappschusses alle
   * 20 Minuten neu kommt.
   */
  wochenblock?: GarminWochenblock | null;
  /**
   * Garmins interne Profil-Nummer, hier nur als Durchreiche.
   *
   * Sie kommt aus derselben socialProfile-Antwort, die dieser Abruf ohnehin
   * macht — der Wochenblock braucht sie fuer die Ausruestungsliste und holte
   * sie sonst ein zweites Mal. Wird nirgends gerendert.
   */
  profileId?: string | null;
  /**
   * Garmins Anzeigename, ebenfalls nur als Durchreiche — steht in derselben
   * socialProfile-Antwort. Der Wochenblock braucht ihn fuer die
   * Ruhepuls-Reihe (der Endpunkt hat ihn im Pfad) und muesste ihn sonst
   * mit einer eigenen Anfrage nachholen.
   */
  displayName?: string | null;
  /**
   * Format-Stand dieses Schnappschusses. Steuert das Zusammenlegen zweier
   * Abrufe desselben Tages: bei unterschiedlichem Stand wird NICHT verschmolzen,
   * sonst wuerden nach einer Feld-Korrektur alte Fehlwerte ewig weitergereicht
   * (genau das waere hier passiert — `loadRatio: 29` haette jeden neuen,
   * korrekt leeren Abruf ueberlebt).
   */
  version?: number;
  /** Welche Abfragen geklappt haben und welche nicht — fuer /admin und die Fehlersuche. */
  erfolgreich: string[];
  fehlgeschlagen: string[];
  /**
   * Abfrage hat geantwortet, aber ohne Inhalt (leere Liste, leeres Objekt).
   * Das ist NORMAL — Garmin rechnet nicht jede Kennzahl fuer jedes Geraet und
   * jeden Tag. Frueher landete das in `erfolgreich`, weil `[]` und `{}` in JS
   * beide truthy sind: die Diagnose meldete dann "13 erfolgreich, 0
   * fehlgeschlagen", waehrend 20 von 26 Feldern null waren. Optional, weil
   * Zeilen aus der Zeit davor das Feld nicht haben.
   */
  leer?: string[];
  /**
   * Der interessante Fall: Abfrage hat MIT Inhalt geantwortet, aber wir konnten
   * kein einziges Feld daraus lesen. Das heisst, unsere Feldnamen-Kandidaten
   * treffen die Antwort nicht — ein Mapping-Problem auf unserer Seite, kein
   * fehlender Wert bei Garmin. Deshalb stehen hier die tatsaechlichen
   * Schluessel der Antwort: daraus laesst sich der richtige Feldname in einer
   * Zeile ergaenzen, statt ihn zu raten.
   */
  ohneWert?: string[];
};

/**
 * Hochzaehlen, sobald sich die BEDEUTUNG eines Felds aendert (anderer
 * Feldname, andere Einheit, strengere Pruefung). Zwei Schnappschuesse mit
 * unterschiedlichem Stand werden nicht mehr verschmolzen — sonst ueberlebt
 * ein alter Fehlwert jede Korrektur.
 */
// Stand 5 (17.10.2026): vo2maxRunning kommt nur noch aus
// mostRecentVO2Max.generic (vo2maxAusTrainingsstatus). In einer Stand-4-Zeile
// kann dort die Rad-VO2max stehen — verschmolzen, setzte `verschmelze` sie am
// Deploy-Tag ueber das jetzt richtige null wieder als Laufwert ein.
//
// Stand 4: Die Bestenliste hat eine andere FORM (`bestleistungen` als Liste
// mit mitgefuehrter Einheit statt `personalRecords` als Label->Zahl-Objekt),
// und das Gewicht wird aus `dateWeightList` gelesen statt aus einem Feld, das
// dort nie stand. Beides aendert die Bedeutung gespeicherter Werte, ein
// Stand-3-Schnappschuss darf also nicht mehr verschmolzen werden.
//
// Stand 3: Gewicht, Belastungsvertraeglichkeit, Trinkmenge und der
// Wochenblock sind dazugekommen.
const SNAPSHOT_VERSION = 5;

/**
 * Untergrenze zwischen zwei Wochenblock-Laeufen — die ZWEITE Sperre, nicht die
 * erste.
 *
 * Der eigentliche Anker ist der Kalendertag: die Schnappschuss-Zeile haengt an
 * (userId, Datum in der Zeitzone des Athleten), und `verschmelze` traegt einen
 * Block nur innerhalb DESSELBEN Tages weiter. Ein neuer Tag hat also
 * zwangslaeufig keinen Block — das allein garantiert "hoechstens einmal pro
 * Tag" schon.
 *
 * Was es nicht abfaengt, ist der Tageswechsel selbst: laeuft der Block um
 * 23:50 und der naechste Sync um 00:10, waeren das zwei volle Laeufe binnen 20
 * Minuten. Dagegen diese Untergrenze, die auch ueber den Tageswechsel hinweg
 * greift (sie liest den Zeitstempel des VORTAGS mit). 12 Stunden statt 24,
 * damit ein spaeter Lauf den naechsten nicht um einen ganzen Tag verschiebt.
 */
const WOCHENBLOCK_MIN_ABSTAND_MS = 12 * 60 * 60 * 1000;

/**
 * Mindestabstand auch dann, wenn der Aufrufer `force` setzt.
 *
 * `force` kommt aus dem Live-Werkzeug des Coachs (category "all"). Ohne diese
 * Grenze war die Drosselung dort vollstaendig aus: jeder Werkzeug-Aufruf
 * kostete den vollen Block an Anfragen, ohne Obergrenze — ruft das Modell in
 * einem Gespraech dreimal "all" auf, sind das dreimal 17 Anfragen an eine
 * inoffizielle Schnittstelle, hintereinander in einer Chat-Antwort.
 *
 * 5 Minuten sind fuer eine Live-Frage immer noch "gerade eben" und deckeln den
 * Schaden auf einen Durchlauf pro Gespraech.
 */
const SNAPSHOT_FORCE_MIN_ALTER_MS = 5 * 60 * 1000;

export function leererSnapshot(date: string): GarminSnapshot {
  return {
    date,
    vo2maxRunning: null,
    vo2maxCycling: null,
    fitnessAge: null,
    trainingStatus: null,
    trainingStatusText: null,
    acuteLoad: null,
    loadRatio: null,
    readinessScore: null,
    readinessLevel: null,
    readinessFeedback: null,
    recoveryTimeHours: null,
    race5kSec: null,
    race10kSec: null,
    raceHalfSec: null,
    raceMarathonSec: null,
    lactateThresholdHr: null,
    lactateThresholdPace: null,
    ftpWatts: null,
    enduranceScore: null,
    hillScore: null,
    steps: null,
    intensityMinutes: null,
    floors: null,
    restingHr: null,
    averageStress: null,
    respirationAvg: null,
    spo2Avg: null,
    bestleistungen: [],
    bestleistungenRoh: null,
    weightKg: null,
    runningToleranceKm: null,
    runningToleranceAktuellKm: null,
    runningToleranceRoh: null,
    hydrationMl: null,
    hydrationZielMl: null,
    wochenblock: null,
    profileId: null,
    displayName: null,
    version: SNAPSHOT_VERSION,
    erfolgreich: [],
    fehlgeschlagen: [],
    leer: [],
    ohneWert: [],
  };
}

/** `[]` und `{}` sind in JS truthy — genau daran hat die Diagnose vorbeigemessen. */
function istLeer(daten: unknown): boolean {
  if (daten == null) return true;
  if (Array.isArray(daten)) return daten.length === 0;
  if (typeof daten === "object") return Object.keys(daten as object).length === 0;
  return false;
}

/**
 * Die Schluessel einer Antwort — ZWEI Ebenen tief, mit Groesse leerer
 * Unterbaeume.
 *
 * WARUM ZWEI EBENEN, und warum das der wichtigste Teil dieser Datei ist:
 * Garmin verpackt praktisch jede Antwort in einen Rahmen (startDate/endDate/
 * userId), der auch dann dasteht, wenn INHALTLICH nichts drin ist. Eine
 * Diagnose, die nur die oberste Ebene zeigt, kann deshalb nicht unterscheiden
 * zwischen
 *
 *   (a) "Garmin hat fuer diesen Athleten nichts"   — richtiges Verhalten, und
 *   (b) "wir suchen am falschen Ort"               — ein Fehler bei uns.
 *
 * Genau daran haben sich hier vier vermeintliche Mapping-Fehler aufgehalten.
 * Beispiel Gewicht: `{startDate, endDate, dateWeightList, totalAverage}` sah
 * nach einem Feldnamen-Problem aus. Mit der zweiten Ebene stuende dort
 * `dateWeightList: Liste[0]` — also schlicht keine Waage-Eintraege. Beispiel
 * Trainingsstatus: `mostRecentTrainingStatus: {latestTrainingStatusData: {}}`
 * beweist einen leeren Unterbaum (Geraet unterstuetzt die Kennzahl nicht),
 * waehrend ein voller Unterbaum mit unbekannten Schluesseln das Gegenteil
 * bewiese.
 *
 * Kostet nichts im Coach-Kontext: der Text landet ausschliesslich im
 * Diagnose-Teil des Schnappschusses und auf /admin.
 */
function schluessel(daten: unknown, tiefe = 2): string {
  if (Array.isArray(daten)) {
    const erster = daten.find(istObj);
    if (!erster || tiefe <= 0) return `Liste[${daten.length}]`;
    return `Liste[${daten.length}] von ${schluessel(erster, tiefe - 1)}`;
  }
  if (istObj(daten)) {
    const teile = Object.entries(daten)
      .slice(0, 14)
      .map(([k, v]) => {
        // `null` ausdruecklich ausweisen: ein vorhandenes, aber leeres Feld ist
        // die haeufigste Ursache und sah bisher aus wie ein fehlender Name.
        if (v === null) return `${k}: null`;
        if (Array.isArray(v) || istObj(v)) return tiefe > 0 ? `${k}: ${schluessel(v, tiefe - 1)}` : k;
        return k;
      });
    return `{${teile.join(", ")}}`;
  }
  return typeof daten;
}

/** Diagnose-Texte bleiben lesbar — sie stehen als eine Zeile auf /admin. */
const DIAGNOSE_MAX_ZEICHEN = 600;

/** Zeitstempel eines Eintrags in Millisekunden, egal ob als Zahl oder ISO-Text. */
function zeitstempelMs(quelle: Obj, keys: string[]): number {
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
    if (typeof v === "string" && v.trim()) {
      const ms = Date.parse(v.length === 10 ? `${v}T12:00:00Z` : v);
      if (Number.isFinite(ms)) return ms;
    }
  }
  return 0;
}

/** Ein ISO-Datum aus einem Zeitstempel oder Datumstext, sonst null. */
function isoDatum(quelle: Obj, keys: string[]): string | null {
  const ms = zeitstempelMs(quelle, keys);
  if (!ms) return null;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

type Obj = Record<string, unknown>;
const istObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * Ersten lesbaren Zahlenwert unter mehreren moeglichen Feldnamen finden —
 * auch verschachtelt. Garmin benennt dasselbe je nach Endpunkt anders
 * (vo2MaxValue / vo2MaxPreciseValue / value), und die Antworten sind
 * nirgends verbindlich dokumentiert.
 */
// Tiefe 5, nicht 3: Garmins trainingstatus-Antwort verschachtelt die akute
// Last unter mostRecentTrainingStatus -> latestTrainingStatusData -> <GeraeteId>
// -> acuteTrainingLoadDTO -> acuteTrainingLoad. Das sind vier Ebenen, die
// Suche gab nach drei auf und lieferte still null — waehrend die Zeile
// trotzdem gerendert wurde, als laege ein Wert vor.
//
// WICHTIGE GRENZE, die man kennen muss, bevor man hier einen Feldnamen
// ergaenzt: die Suche steigt AUSSCHLIESSLICH in Objekte ab, nie in Listen
// (istObj schliesst Arrays aus). Steht der gesuchte Wert in einem
// Listen-Eintrag, ist er strukturell unerreichbar — egal welchen Namen man
// eintraegt. Genau daran ist das Koerpergewicht gescheitert (es liegt in
// `dateWeightList`), und genau deshalb wird es unten mit einer eigenen,
// listenfaehigen Funktion gelesen statt durch weitere Kandidaten hier.
//
// Bewusst NICHT verallgemeinert: eine Suche, die blind in jede Liste
// absteigt, wuerde irgendeinen Eintrag treffen — bei Zeitreihen also einen
// beliebigen Tag statt des gemeinten. Listen werden dort ausgewertet, wo ihre
// Bedeutung bekannt ist.
function findeZahl(quelle: unknown, keys: string[], tiefe = 5): number | null {
  if (!istObj(quelle) || tiefe < 0) return null;
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string") {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  for (const v of Object.values(quelle)) {
    if (istObj(v)) {
      const treffer = findeZahl(v, keys, tiefe - 1);
      if (treffer != null) return treffer;
    }
  }
  return null;
}

function findeText(quelle: unknown, keys: string[], tiefe = 5): string | null {
  if (!istObj(quelle) || tiefe < 0) return null;
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  for (const v of Object.values(quelle)) {
    if (istObj(v)) {
      const treffer = findeText(v, keys, tiefe - 1);
      if (treffer != null) return treffer;
    }
  }
  return null;
}

/**
 * Lauf- und Rad-VO2max aus Garmins Trainingsstatus — GETRENNT gelesen.
 *
 * Die Antwort legt beide nebeneinander ab: `mostRecentVO2Max.generic` ist
 * Laufen, `mostRecentVO2Max.cycling` das Rad (dieselbe Trennung wie beim
 * maxmet-Endpunkt weiter unten). Bis zum 17.10.2026 stand hier
 * `findeZahl(status, …)` ueber die GANZE Antwort. Die Suche nimmt den ersten
 * Treffer, und eine leere `generic` (kein Objekt) ueberspringt sie — dann
 * haette sie die Rad-VO2max als LAUFWERT abgelegt, und die Rad-VO2max selbst
 * blieb aus dieser Antwort ganz ungelesen.
 *
 * Was davon in Produktion belegt ist — und was NICHT (Stand 17.10.2026):
 *  - Belegt ist der Rad-Teil: die Rad-VO2max kam vorher nur ueber maxmet, also
 *    nur an Tagen mit einer Fahrt-Messung. Ein Rad-Athlet sah an den anderen
 *    Tagen nur "VO2max Laufen", und der Coach schrieb ihm, seine Uhr rechne
 *    fuers Rad keine.
 *  - NICHT belegt ist, dass die gleichen Zahlen fuer Lauf und Rad (55.4/55.4)
 *    von der Suche kamen. Mit dieser getrennten Lesung lieferte Garmin am
 *    17.10. fuer denselben Athleten (faehrt, laeuft praktisch nie) auch im
 *    Lauf-Teil 55.4: Garmin fuehrt `generic` dort offenbar mit der Rad-Zahl
 *    nach. Nur in den vier Wochen nach seinem einzigen Lauf (23.08.) stand
 *    generic eigenstaendig bei 55.3. Ein "VO2max Laufen" gleich der Rad-Zahl
 *    ist bei einem Nicht-Laeufer also Garmins Zahl, nicht unser Etikett.
 *  Beim Athleten, der beides macht, sind die Zahlen verschieden (50.9 / 49.6).
 *
 * Fehlt der Block ganz, gibt es KEINEN Wert statt einer Suche durch die ganze
 * Antwort: dann fuellt der maxmet-Endpunkt, was er hat. Lieber kein Wert als
 * einer unter dem falschen Etikett.
 */
export function vo2maxAusTrainingsstatus(status: unknown): { lauf: number | null; rad: number | null } {
  const block = istObj(status) ? status.mostRecentVO2Max : null;
  if (!istObj(block)) return { lauf: null, rad: null };
  const felder = ["vo2MaxPreciseValue", "vo2MaxValue"];
  // Tiefe 0: die Werte stehen direkt in generic/cycling, ohne Abstieg in
  // Unterobjekte — dort waere ein Treffer schon wieder geraten.
  return { lauf: findeZahl(block.generic, felder, 0), rad: findeZahl(block.cycling, felder, 0) };
}

/** "23.08." im selben Jahr wie der Bezug, sonst "23.08.2025". */
function tagKurz(iso: string, bezugIso: string): string {
  const [j, m, t] = iso.split("-");
  return j === bezugIso.slice(0, 4) ? `${t}.${m}.` : `${t}.${m}.${j}`;
}

/**
 * Der Hinweis neben Garmins Lauf-VO2max, wenn sie GENAU der Rad-Zahl
 * entspricht — "gleich wie Rad · letzter Lauf 23.08.".
 *
 * Garmin fuehrt die Lauf-VO2max (generic) bei einem Athleten, der nicht laeuft,
 * offenbar mit der Rad-Zahl nach (belegt am 17.10.2026, siehe
 * vo2maxAusTrainingsstatus). Entschieden (Fynn, 17.10.2026): Garmins Zahl
 * bleibt stehen, darunter zwei TATSACHEN statt einer Deutung — dass sie der
 * Rad-Zahl gleicht, und wann der letzte Lauf war. Gilt auf /analytics, dem
 * Dashboard und im Coach-Kontext; alle lesen ihn hier.
 *
 * `letzterLauf` setzt getLatestGarminSnapshot (lib/repo.ts) beim Lesen: undefined =
 * nicht ermittelt, dann nur der erste Teil; null = es gibt keinen Lauf.
 */
export function vo2maxLaufHinweis(s: Pick<GarminSnapshot, "vo2maxRunning" | "vo2maxCycling" | "date" | "letzterLauf"> | null | undefined): string | null {
  if (!s || s.vo2maxRunning == null || s.vo2maxCycling == null || s.vo2maxRunning !== s.vo2maxCycling) return null;
  if (s.letzterLauf === undefined) return "gleich wie Rad";
  return s.letzterLauf ? `gleich wie Rad · letzter Lauf ${tagKurz(s.letzterLauf, s.date)}` : "gleich wie Rad · kein Lauf aufgezeichnet";
}

export type Vo2maxZelle = {
  label: "VO2max Laufen" | "VO2max Rad";
  wert: number | null;
  leerGrund: string;
  /** Nur an der Lauf-Zelle: vo2maxLaufHinweis. */
  hinweis: string | null;
};

/**
 * Die VO2max-Zellen fuer Garmins Block auf /analytics: BEIDE, sobald Garmin
 * eine der zwei liefert (Wunsch vom 17.10.2026, "dass beides angezeigt
 * wird"). Bis dahin stand bei Rad-Athleten an den meisten Tagen nur "VO2max
 * Laufen" da, weil die Rad-VO2max nur an Messtagen ankam
 * (vo2maxAusTrainingsstatus). Steht nur EINE Zahl da, sieht man nicht, welche
 * es ist; erst die Nachbarzelle macht das sichtbar.
 *
 * Das Dashboard nimmt das bewusst NICHT: dort kostet ein Feld ohne Wert keinen
 * Platz (lib/belegAuswahl.ts, Regel 2). Dort sorgt garminVo2maxRaenge dafuer,
 * dass die vorhandene Zahl ihren Platz behaelt.
 *
 * `hauptSport` (hauptSportBucket, lib/sportreihe.ts): bei "ride" steht Rad
 * vor Laufen (25.10.2026) — vorher immer Laufen zuerst, auch fuer Radfahrer.
 */
export function garminVo2maxZellen(
  s: Pick<GarminSnapshot, "vo2maxRunning" | "vo2maxCycling" | "date" | "letzterLauf"> | null | undefined,
  hauptSport?: "run" | "ride",
): Vo2maxZelle[] {
  if (!s || (s.vo2maxRunning == null && s.vo2maxCycling == null)) return [];
  const zellen: Vo2maxZelle[] = [
    // Kurz, weil die Notiz in der Zelle einzeilig abgeschnitten wird. Garmin
    // rechnet die Lauf-VO2max aus Laeufen draussen mit Puls, die Rad-VO2max
    // nur aus Fahrten mit Leistungsmesser.
    { label: "VO2max Laufen", wert: s.vo2maxRunning, leerGrund: "braucht Läufe draussen", hinweis: vo2maxLaufHinweis(s) },
    { label: "VO2max Rad", wert: s.vo2maxCycling, leerGrund: "braucht Fahrten mit Watt", hinweis: null },
  ];
  return hauptSport === "ride" ? zellen.reverse() : zellen;
}

/** Rang der VO2max-Zellen in der Belegzeile (kleiner = wichtiger, lib/belegAuswahl.ts). */
const VO2_RANG_VORN = 7;
const VO2_RANG_HINTEN = 10;

/**
 * Die Raenge der zwei VO2max-Zellen auf dem Dashboard.
 *
 * Die Belegzeile hat acht Plaetze und streicht nach Rang (lib/belegAuswahl.ts).
 * Fest vergeben stand "VO2max Laufen" auf 7 und "VO2max Rad" auf 10 — dem
 * schlechtesten Rang aller Garmin-Zellen. Solange die Rad-Zahl faelschlich als
 * Laufwert ankam, fiel das nicht auf; nach der Korrektur haette ein
 * Rad-Athlet mit HRV, Schritten und Stress von heute (neun Kandidaten) seine
 * EINZIGE VO2max verloren. Deshalb: die vorhandene Zahl steht vorn; sind
 * beide da, die der Hauptsportart (hauptSportBucket, lib/sportreihe.ts).
 */
export function garminVo2maxRaenge(
  s: Pick<GarminSnapshot, "vo2maxRunning" | "vo2maxCycling"> | null | undefined,
  hauptSport: "run" | "ride" | undefined,
): { lauf: number; rad: number } {
  const lauf = s?.vo2maxRunning != null;
  const rad = s?.vo2maxCycling != null;
  const radVorn = rad && (!lauf || hauptSport === "ride");
  return radVorn ? { lauf: VO2_RANG_HINTEN, rad: VO2_RANG_VORN } : { lauf: VO2_RANG_VORN, rad: VO2_RANG_HINTEN };
}

/**
 * Eine Distanz als Kilometer lesen, egal ob Garmin sie in Metern oder in
 * Kilometern liefert. Der Endpunkt zur Belastungsvertraeglichkeit ist
 * undokumentiert und die Einheit deshalb nicht belegt; ein Wochenumfang ueber
 * 500 kann nur in Metern gemeint sein (500 km/Woche laeuft niemand).
 */
/**
 * Feldnamen fuer einen Gewichtswert. Dieselben wie in lib/garminWeekly.ts
 * beim Gewichtstrend — beide Endpunkte liefern dieselbe Art von Eintrag.
 */
const GEWICHT_FELDER = ["weight", "latestWeight", "averageWeight"];

/**
 * Koerpergewicht aus Garmins Tagesansicht lesen.
 *
 * WARUM EIGENE FUNKTION und nicht ein weiterer Feldname in `findeZahl`: die
 * Waage-Eintraege liegen in `dateWeightList`, einer LISTE — und `findeZahl`
 * steigt nur in Objekte ab. Der Inhalt war damit unerreichbar, unabhaengig
 * von jedem Feldnamen. Belegt durch die /admin-Diagnose, die fuer BEIDE
 * echten Konten dieselbe Antwortform meldete:
 * `{startDate, endDate, dateWeightList, totalAverage}` mit null gelesenen
 * Feldern.
 *
 * EHRLICHE EINORDNUNG: dass die Liste heute Werte enthaelt, ist damit NICHT
 * belegt — dieselbe Diagnose zeigt fuer den Gewichtstrend im Wochenblock
 * (anderer Endpunkt, gleiche Datenlage) ebenfalls eine leere Auswertung, was
 * ebenso gut heissen kann, dass schlicht keine Waage angebunden ist. Der
 * Lesepfad war aber objektiv nicht vorhanden; ob dahinter Daten stehen, zeigt
 * der naechste Sync. Ohne Eintraege bleibt es bei `null`, und das ist kein
 * Fehler.
 *
 * `totalAverage` (ein Objekt und damit fuer `findeZahl` immer erreichbar)
 * bleibt als zweiter Weg — es war nie das Problem, ist aber der richtige
 * Rueckfall, wenn Garmin die Einzelliste ausduennt.
 */
function lesGewichtKg(daten: unknown): number | null {
  const liste = istObj(daten) && Array.isArray(daten.dateWeightList) ? daten.dateWeightList.filter(istObj) : [];
  // Neuester Eintrag gewinnt. Garmin sichert keine Sortierung zu, und an einem
  // Tag koennen mehrere Messungen stehen (Morgen- und Abendwiegung).
  const sortiert = [...liste].sort(
    (a, b) =>
      zeitstempelMs(b, ["timestampGMT", "date", "calendarDate"]) -
      zeitstempelMs(a, ["timestampGMT", "date", "calendarDate"]),
  );
  for (const eintrag of sortiert) {
    const gefunden = gewichtKgAusGarmin(findeZahl(eintrag, GEWICHT_FELDER, 1));
    if (gefunden != null) return gefunden;
  }
  return gewichtKgAusGarmin(findeZahl(istObj(daten) ? daten.totalAverage : null, GEWICHT_FELDER, 1));
}

/**
 * Sportart eines Rekord-Eintrags. Garmin liefert `activityType` je nach
 * Endpunkt als Text ("running") ODER als Objekt ({typeId, typeKey}) — beides
 * ausdruecklich behandelt, statt `findeText` blind tiefer suchen zu lassen
 * (das wuerde bei einem Objekt irgendeinen anderen Text greifen).
 */
function lesAktivitaetsTyp(pr: Obj): string | null {
  const roh = pr.activityType;
  if (typeof roh === "string" && roh.trim()) return roh.trim();
  if (istObj(roh)) {
    const key = roh.typeKey;
    if (typeof key === "string" && key.trim()) return key.trim();
  }
  return null;
}

function meterOderKm(wert: number | null): number | null {
  if (wert == null || wert <= 0) return null;
  const k = wert > 500 ? wert / 1000 : wert;
  return Math.round(k * 10) / 10;
}

/**
 * Vollstaendiger Abruf aller Trainings-Kennzahlen fuer einen Tag.
 *
 * Laeuft SEQUENZIELL, nicht parallel: Garmins Anti-Bot-Systeme haben in diesem
 * Projekt schon nach zwei schnellen Versuchen zugeschlagen (Session 9). Ein
 * Rate-Limit bricht sofort ab — dann steht der Rest im naechsten Durchlauf zur
 * Verfuegung, statt das Konto weiter zu belasten.
 */
export async function fetchGarminSnapshot(userId: string, date: string): Promise<GarminSnapshot> {
  const snap = leererSnapshot(date);

  // displayName wird von mehreren Endpunkten im Pfad verlangt.
  let displayName: string | null = null;
  try {
    const prof = await garminRawGetAny(userId, "/userprofile-service/socialProfile");
    displayName = findeText(prof, ["displayName", "profileId"]);
    // Die numerische Profil-Nummer aus DERSELBEN Antwort mitnehmen: der
    // Wochenblock braucht sie und holte diesen Endpunkt sonst ein zweites Mal.
    const nummer = findeZahl(prof, ["profileId", "userProfileId", "id"], 1);
    if (nummer != null) snap.profileId = String(nummer);
    snap.displayName = displayName;
  } catch {
    // Ohne displayName entfallen nur die davon abhaengigen Abfragen.
  }

  async function hole(name: string, pfad: string, query?: Record<string, string>): Promise<unknown> {
    try {
      const daten = await garminRawGetAny(userId, pfad, query);
      // Leere Antwort ist NICHT dasselbe wie eine erfolgreiche: Garmin sagt
      // damit "fuer diesen Tag/dieses Geraet habe ich nichts". Frueher landete
      // das in `erfolgreich`, weil `[]` truthy ist — die Diagnose war dadurch
      // wertlos, und das nachfolgende `if (daten)` lief auf einem leeren Objekt.
      if (istLeer(daten)) {
        if (daten != null) snap.leer!.push(name);
        return null;
      }
      snap.erfolgreich.push(name);
      return daten;
    } catch (err) {
      if (err instanceof GarminRateLimitError) throw err;
      snap.fehlgeschlagen.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  /**
   * Hat eine Antwort mit Inhalt tatsaechlich einen Wert geliefert?
   *
   * Wenn nicht, treffen unsere Feldnamen-Kandidaten die Antwort nicht — und
   * genau das war bisher unsichtbar: die Abfrage galt als erfolgreich, das Feld
   * blieb null, und niemand konnte unterscheiden, ob Garmin nichts hat oder ob
   * wir am falschen Ort suchen. Die Schluessel der Antwort landen deshalb im
   * Protokoll, sichtbar auf /admin.
   */
  function pruefe(name: string, daten: unknown, werte: (number | string | null)[]): void {
    if (daten == null || werte.some((w) => w != null)) return;
    // Formulierung bewusst "diese Felder" statt "kein Feld": aus derselben
    // Antwort kann sehr wohl etwas gelesen worden sein (beim Trainingsstatus
    // z.B. der VO2max-Wert), waehrend genau die hier geprueften Felder fehlen.
    // "kein Feld lesbar" hat das als Totalausfall dargestellt.
    snap.ohneWert!.push(
      `${name}: Antwort da, diese Felder nicht lesbar — ${schluessel(daten).slice(0, DIAGNOSE_MAX_ZEICHEN)}`,
    );
  }

  try {
    // --- Trainingsstatus: VO2max, Garmins eigenes Urteil, akute Last ---
    //
    // FELDNAMEN UND SUCHTIEFE SIND HIER BELEGT RICHTIG, auch wenn die Werte bei
    // einem Konto fehlen: derselbe Code liefert beim zweiten echten Konto aus
    // derselben Antwortform Trainingsstatus (RECOVERY_2), akute Last (409) und
    // Last-Verhaeltnis (0.60). Beim ersten Konto bleibt alles null, waehrend
    // der VO2max-Wert AUS DERSELBEN ANTWORT gelesen wird.
    //
    // Das schliesst einen Feldnamen- oder Tiefenfehler aus und passt zum
    // Geraet: eine Forerunner 645 (2018) rechnet weder Trainingsstatus noch
    // Training Readiness. Garmin liefert dann den Rahmen
    // (`mostRecentTrainingStatus`) mit leerem Unterbaum — sichtbar erst, seit
    // die Diagnose zwei Ebenen tief geht. Deshalb wird hier NICHTS geraten.
    const status = await hole("Trainingsstatus", `/metrics-service/metrics/trainingstatus/aggregated/${date}`);
    if (status) {
      // Lauf und Rad je aus ihrem eigenen Teil — siehe vo2maxAusTrainingsstatus.
      const vo2 = vo2maxAusTrainingsstatus(status);
      snap.vo2maxRunning = vo2.lauf;
      snap.vo2maxCycling = vo2.rad;
      // trainingStatusKey ZUERST: die Feedback-Phrase ist eine Textbaustein-
      // Kennung mit angehaengter Variantennummer. In Produktion stand dadurch
      // "MAINTAINING_6" als Trainingsstatus im Coach-Kontext — der Status
      // heisst MAINTAINING, die 6 ist die Nummer des Begleittexts. Fehlt der
      // Schluessel, wird die Phrase genommen und die Variantennummer
      // abgeschnitten, damit der Coach nie eine Zahl mitliest, die keine
      // Bedeutung hat.
      const statusKey = findeText(status, ["trainingStatusKey"]);
      const phrase = findeText(status, ["trainingStatusFeedbackPhrase"]);
      snap.trainingStatus = statusKey ?? (phrase ? phrase.replace(/_\d+$/, "") : null);
      snap.trainingStatusText = phrase;
      snap.acuteLoad = findeZahl(status, ["acuteTrainingLoad", "dailyTrainingLoadAcute", "acwrAcute"]);
      // acwrPercent ist NICHT das Last-Verhaeltnis: bei einem Konto stand dort
      // 29, waehrend die akute Last 503 betrug — ein ACWR von 0.29 waere
      // schweres Untertraining, das passt zu nichts. Sehr wahrscheinlich meint
      // Garmin damit die Lage innerhalb des optimalen Lastbereichs in Prozent,
      // also eine voellig andere Groesse. Gerendert wurde sie trotzdem als
      // "Verhaeltnis 29.00" — im Coach-Kontext, auf /admin und im Dashboard.
      // Deshalb nur noch Felder, die ihrem Namen nach wirklich ein Verhaeltnis
      // sind, plus eine Plausibilitaetsgrenze: alles ausserhalb 0.2-3.0 ist
      // kein ACWR, sondern eine andere Einheit. Lieber kein Wert als ein
      // falscher (dieselbe Regel wie beim Fitnessalter).
      const verhaeltnis = findeZahl(status, ["dailyAcuteChronicWorkloadRatio", "acuteChronicWorkloadRatio", "acwr", "loadRatio"]);
      snap.loadRatio = verhaeltnis != null && verhaeltnis >= 0.2 && verhaeltnis <= 3 ? verhaeltnis : null;
      // Garmin liefert die Laktatschwelle im selben Block mit.
      snap.lactateThresholdHr ??= findeZahl(status, ["lactateThresholdHeartRate", "lactateThresholdHeartRateInBpm"]);
      // Fitnessalter aus DERSELBEN Antwort (mostRecentVO2Max.generic.fitnessAge):
      // der eigene /fitnessage-Endpunkt fuehrt bei aelteren Uhren NUR das
      // Kalenderalter und die Bausteine — belegt am echten Konto (30.08.), wo
      // hier die VO2max 52.2 gelesen wird, waehrend /fitnessage-service nur
      // chronologicalAge + components kennt und das Fitnessalter dauerhaft
      // null blieb. Dieselbe Plausibilitaetsgrenze wie unten.
      const alterAusStatus = findeZahl(status, ["fitnessAge"]);
      if (alterAusStatus != null && alterAusStatus >= 18 && alterAusStatus <= 95) snap.fitnessAge = Math.round(alterAusStatus);
      pruefe("Trainingsstatus", status, [snap.trainingStatus, snap.acuteLoad, snap.loadRatio]);
    }

    // --- Training Readiness (Antwort ist eine LISTE) ---
    const readiness = await hole("Training Readiness", `/metrics-service/metrics/trainingreadiness/${date}`);
    // ── DEN MORGEN-STAND NEHMEN, NICHT DEN ERSTBESTEN ────────────────────
    //
    // Garmin liefert fuer einen Tag MEHRERE Readiness-Eintraege; sie
    // unterscheiden sich im inputContext. Der Wert direkt nach dem Aufwachen
    // (AFTER_WAKEUP_RESET) ist der aussagekraeftige — danach schieben
    // Tagesstress und Bewegung ihn wieder. Fuer die Morgennachricht ist genau
    // dieser Zeitpunkt gemeint.
    //
    // Bisher wurde der erste Eintrag der Liste genommen, ohne hinzusehen.
    // Kommt kein Morgen-Eintrag, bleibt es dabei — das ist derselbe Rueckfall
    // wie vorher, nur eben als Rueckfall und nicht als Regel.
    const rListe = Array.isArray(readiness) ? readiness : readiness ? [readiness] : [];
    const rMorgen = rListe.find(
      (e) => typeof (e as Record<string, unknown>)?.inputContext === "string" &&
        /WAKEUP/i.test(String((e as Record<string, unknown>).inputContext)),
    );
    const rEintrag = rMorgen ?? rListe[0];
    if (rEintrag) {
      snap.readinessScore = findeZahl(rEintrag, ["score"]);
      snap.readinessLevel = findeText(rEintrag, ["level"]);
      snap.readinessFeedback = findeText(rEintrag, ["feedbackLong", "feedbackShort"]);
      // recoveryTime kommt IMMER in Minuten. Die fruehere Groessen-Heuristik
      // ("wenn > 48, dann sind es wohl Minuten") war nicht monoton und damit
      // an der Grenze schlicht falsch: roh 48 wurde zu "48 h", roh 49 zu
      // "0.8 h" — eine Aenderung um eine Minute kippte die Ausgabe um Faktor
      // 60. In Produktion belegt: am 08.08. stand "1" in der Datenbank und
      // der Coach schrieb dem Athleten "noch 1h offen", waehrend am 09.08.
      // korrekt 33.1 h aus 1986 Minuten wurde. Ein herunterzaehlender Timer
      // laeuft zwangslaeufig durch dieses Fenster.
      const erholungMin = findeZahl(rEintrag, ["recoveryTime"]);
      snap.recoveryTimeHours = erholungMin != null ? Math.round((erholungMin / 60) * 10) / 10 : null;
      pruefe("Training Readiness", rEintrag, [snap.readinessScore, snap.readinessLevel, snap.recoveryTimeHours]);
    }

    // --- VO2max und Fitnessalter ---
    // Der Trainingsstatus oben liefert den JUENGSTEN Stand je Sportart; maxmet
    // kennt nur Tage mit einer Messung und fuellt deshalb nur, was dort fehlt
    // (??=).
    const maxMet = await hole("VO2max", `/metrics-service/metrics/maxmet/daily/${date}/${date}`);
    const maxListe = Array.isArray(maxMet) ? maxMet : maxMet ? [maxMet] : [];
    for (const eintrag of maxListe) {
      // Garmin trennt Lauf und Rad NICHT ueber ein Textfeld "sport", sondern
      // ueber zwei Unterobjekte ("generic" fuer Laufen, "cycling" fuers Rad).
      // Die alte Suche nach einem sport-Feld fand nie etwas, schob damit jeden
      // Wert auf Laufen — und weil ??= nur den ersten Treffer nimmt, blieb
      // vo2maxCycling strukturell fuer immer leer. Fallback auf die alte
      // Variante fuer den Fall, dass Garmin die flache Form doch liefert.
      if (!istObj(eintrag)) continue;
      const rad = findeZahl(eintrag.cycling, ["vo2MaxPreciseValue", "vo2MaxValue"]);
      const lauf = findeZahl(eintrag.generic, ["vo2MaxPreciseValue", "vo2MaxValue"]);
      if (rad != null) snap.vo2maxCycling ??= rad;
      if (lauf != null) snap.vo2maxRunning ??= lauf;
      if (rad != null || lauf != null) continue;

      const sport = findeText(eintrag, ["sport"])?.toUpperCase() ?? "";
      const wert = findeZahl(eintrag, ["vo2MaxPreciseValue", "vo2MaxValue"]);
      if (wert == null) continue;
      if (sport.includes("CYCL")) snap.vo2maxCycling ??= wert;
      else snap.vo2maxRunning ??= wert;
    }
    const fitness = await hole("Fitnessalter", `/fitnessage-service/fitnessage/${date}`);
    // chronologicalAge ist das KALENDERALTER und stand hier frueher an erster
    // Stelle — findeZahl nimmt den ersten Treffer, also erschien im Kontext bei
    // jedem Athleten sein Geburtsjahr-Alter unter dem Etikett "Fitnessalter".
    // Keine Luecke, sondern eine falsche Tatsachenbehauptung an das Modell.
    //
    // BEWUSST NICHT ERGAENZT: `components`. Bei einem der beiden echten Konten
    // meldet die Diagnose `{chronologicalAge, components, lastUpdated}` ohne
    // lesbaren Wert, beim anderen liefert GENAU DIESER CODE ein Fitnessalter
    // (44.9). Der Feldname stimmt also — und `findeZahl` durchsucht
    // `components` bereits mit (Tiefe 5). Das eine Konto hat schlicht keines:
    // Garmin rechnet es nicht fuer jedes Geraet.
    //
    // Aus `components` blind eine Zahl zu nehmen, waere ein Griff ins Dunkle:
    // dort stehen die BEITRAEGE (Ruhepuls, Aktivitaet, Koerperfett, BMI), und
    // ein Treffer daraus stuende danach als "Fitnessalter" im Prompt. Genau
    // die Fehlerklasse, die dieses Feld schon einmal hatte. Solange die
    // Struktur nicht belegt ist, wird nichts gelesen — die zweistufige
    // Diagnose oben zeigt sie beim naechsten Sync.
    if (fitness) {
      // NUR das echte Feld, KEIN Rueckfall auf achievableFitnessAge: das ist
      // das ERREICHBARE Alter (Garmins Zielwert bei optimalem Verhalten),
      // nicht das aktuelle. In Produktion stand dadurch 44.99989117864718 als
      // "Fitnessalter" im Coach-Kontext — die vielen Nachkommastellen sind
      // schon der Hinweis, dass das ein gerechneter Zielwert ist und kein
      // Alter. Dieselbe Regel wie beim Last-Verhaeltnis: lieber kein Wert als
      // ein falscher.
      const alter = findeZahl(fitness, ["fitnessAge"]);
      // Plausibilitaetsgrenze plus Rundung — ein Fitnessalter ist eine ganze
      // Zahl zwischen 20 und 90, alles andere ist ein anderes Feld.
      // NICHT auf null zuruecksetzen: liefert dieser Endpunkt nichts (aeltere
      // Uhren fuehren hier nur chronologicalAge), bleibt der Wert aus der
      // Trainingsstatus-Antwort stehen — sonst wuerde die spaetere Abfrage
      // den frueheren Fund wieder loeschen.
      if (alter != null && alter >= 18 && alter <= 95) snap.fitnessAge = Math.round(alter);
      pruefe("Fitnessalter", fitness, [snap.fitnessAge]);
    }

    // --- Wettkampfprognosen ---
    if (displayName) {
      const race = await hole("Wettkampfprognosen", `/metrics-service/metrics/racepredictions/latest/${displayName}`);
      if (race) {
        snap.race5kSec = findeZahl(race, ["time5K"]);
        snap.race10kSec = findeZahl(race, ["time10K"]);
        snap.raceHalfSec = findeZahl(race, ["timeHalfMarathon"]);
        snap.raceMarathonSec = findeZahl(race, ["timeMarathon"]);
        pruefe("Wettkampfprognosen", race, [snap.race5kSec, snap.race10kSec, snap.raceHalfSec, snap.raceMarathonSec]);
      }
    }

    // --- Schwellenwerte: bisher musste der Athlet die selbst eintippen ---
    const lt = await hole("Laktatschwelle", "/biometric-service/biometric/latestLactateThreshold");
    if (lt) {
      // Der Endpunkt antwortet mit einer LISTE. findeZahl steigt aber nur in
      // Objekte ab (istObj schliesst Arrays aus) — der Wert war damit
      // strukturell unerreichbar, und in Produktion steht lactateThresholdPace
      // deshalb bei jedem Schnappschuss auf null. Deshalb hier zuerst das
      // erste Listenelement herausziehen.
      const ltEintrag = Array.isArray(lt) ? lt[0] : lt;
      snap.lactateThresholdHr ??= findeZahl(ltEintrag, ["heartRate", "lactateThresholdHeartRate"]);
      // Garmin gibt die Schwellen-Geschwindigkeit in m/s; wir rechnen in min/km.
      const speed = findeZahl(ltEintrag, ["speed", "lactateThresholdSpeed"]);
      if (speed != null) {
        const pace = 1000 / speed / 60;
        // OBER- UND Untergrenze: bisher gab es nur `speed > 0.5`. Kaeme der
        // Wert in km/h statt m/s (Garmin richtet sich nach der Konto-
        // Einstellung), waere er rund 3.6-mal zu gross und ergaebe eine
        // absurd schnelle Pace — die dann ungeprueft in die Trainingszonen
        // gewandert waere. Eine Laufschwelle liegt zwischen 2:30 und 12:00
        // pro Kilometer; alles ausserhalb ist eine andere Einheit.
        snap.lactateThresholdPace = paceIstPlausibel(pace) ? Math.round(pace * 100) / 100 : null;
        // WARUM verworfen wurde, gehoert ins Protokoll. In Produktion meldete
        // die Diagnose "Antwort da, Felder nicht lesbar", obwohl `speed` sehr
        // wohl einen Wert hatte — welchen, war von aussen nicht zu sehen, und
        // ohne ihn ist jede Korrektur der Grenzen geraten.
        if (snap.lactateThresholdPace == null) {
          console.warn(
            `Garmin Laktatschwelle: speed=${speed} ergibt ${Number.isFinite(pace) ? pace.toFixed(2) : String(pace)} min/km — ausserhalb 2.5-12, verworfen.`,
          );
        }
      }
      pruefe("Laktatschwelle", ltEintrag, [snap.lactateThresholdHr, snap.lactateThresholdPace]);
    }
    const ftp = await hole("FTP", "/biometric-service/biometric/latestFunctionalThresholdPower/CYCLING");
    if (ftp) {
      snap.ftpWatts = findeZahl(ftp, ["functionalThresholdPower", "ftpValue", "value"]);
      pruefe("FTP", ftp, [snap.ftpWatts]);
    }

    // --- Weitere Garmin-Scores ---
    const endurance = await hole("Endurance Score", "/metrics-service/metrics/endurancescore", { calendarDate: date });
    if (endurance) {
      snap.enduranceScore = findeZahl(endurance, ["overallScore", "enduranceScore", "score"]);
      pruefe("Endurance Score", endurance, [snap.enduranceScore]);
    }
    const hill = await hole("Hill Score", "/metrics-service/metrics/hillscore", { calendarDate: date });
    if (hill) {
      snap.hillScore = findeZahl(hill, ["overallScore", "hillScore", "strengthScore", "score"]);
      pruefe("Hill Score", hill, [snap.hillScore]);
    }

    // --- Tagesuebersicht: Schritte, Intensitaetsminuten, Stress ---
    if (displayName) {
      const summary = await hole("Tagesuebersicht", `/usersummary-service/usersummary/daily/${displayName}`, {
        calendarDate: date,
      });
      if (summary) {
        snap.steps = findeZahl(summary, ["totalSteps"]);
        snap.floors = findeZahl(summary, ["floorsAscended"]);
        // Garmins EIGENER Ruhepuls. Der Sync hat ihn bis jetzt selbst
        // geschaetzt (Tagesminimum der Herzfrequenz-Zeitreihe, siehe
        // lib/garminConnect.ts) — das ist etwas anderes: ein einzelner
        // Messausreisser nach unten drueckt das Minimum, waehrend Garmin aus
        // dem Schlaffenster rechnet und glaettet. Derselbe Endpunkt wurde
        // ohnehin schon abgerufen, das Feld nur nie gelesen.
        snap.restingHr = findeZahl(summary, ["restingHeartRate"]);
        // NEGATIVE WERTE SIND KEINE STRESSWERTE, sondern Garmins Statuscodes
        // (-1 = zu wenig Daten, -2 = zu viel Bewegung). Die Skala geht 0-100.
        // Ungefiltert stuende "Stress -1/100" im Coach-Kontext und der Coach
        // haette daraus einen aussergewoehnlich erholten Tag gelesen.
        const stress = findeZahl(summary, ["averageStressLevel"]);
        snap.averageStress = stress != null && stress >= 0 && stress <= 100 ? stress : null;
        const moderat = findeZahl(summary, ["moderateIntensityMinutes"]) ?? 0;
        const kraeftig = findeZahl(summary, ["vigorousIntensityMinutes"]) ?? 0;
        // Garmins eigene Zaehlweise: kraeftige Minuten zaehlen doppelt.
        if (moderat || kraeftig) snap.intensityMinutes = moderat + kraeftig * 2;
      }
    }

    // --- Atmung und Sauerstoffsaettigung: AUSSCHLIESSLICH die Nachtwerte ---
    //
    // Beide Zeilen standen mit einem Tageswert als Rueckfall da
    // (`avgWakingRespirationValue`, `averageSpO2`) — und bei SpO2 stand der
    // Tageswert sogar VORNE, `findeZahl` nimmt aber den ersten Treffer. Beide
    // wachsen ueber den Tag, waehrend sie im gecachten Prefix gerendert
    // werden: eine ueberschrittene Ganzzahlgrenze entwertet dort saemtliche
    // Tokens davor.
    //
    // Fachlich ist der Nachtwert ohnehin der gemeinte: eine erhoehte
    // Atemfrequenz IM SCHLAF ist die anerkannte Infekt-Fruehwarnung
    // (Abschnitt 5 des Referenzdokuments), ein Wach-Durchschnitt sagt vor
    // allem etwas ueber den Tagesablauf. Fehlt der Nachtwert, fehlt die
    // Zeile — das ist besser als eine Zahl mit anderer Bedeutung unter
    // demselben Etikett.
    const resp = await hole("Atemfrequenz", `/wellness-service/wellness/daily/respiration/${date}`);
    if (resp) snap.respirationAvg = findeZahl(resp, ["avgSleepRespirationValue"]);
    const spo2 = await hole("Sauerstoffsaettigung", `/wellness-service/wellness/daily/spo2/${date}`);
    if (spo2) snap.spo2Avg = findeZahl(spo2, ["avgSleepSpO2"]);

    // --- Koerpergewicht: schliesst die groesste Luecke im Koerperbereich ---
    // Gramm-zu-Kilogramm und Plausibilitaetsband stehen in EINER Funktion
    // (gewichtKgAusGarmin in lib/garminWeekly.ts), damit hier nicht ein
    // zweites, abweichendes Band entsteht — genau das war vorher der Fall
    // (20-400 hier, 20-400 dort, jeweils eigenstaendig gepflegt).
    const weigh = await hole("Gewicht", `/weight-service/weight/dayview/${date}`, { includeAll: "true" });
    if (weigh) {
      snap.weightKg = lesGewichtKg(weigh);
      pruefe("Gewicht", weigh, [snap.weightKg]);
    }

    // --- Belastungsvertraeglichkeit Laufen ---
    // NUR distanz-benannte Kandidaten: `optimalLoad`/`maxLoad`/`currentLoad`
    // waren frueher dabei, sind aber Lasten und keine Distanzen — getroffen
    // haetten sie eine Last-Zahl mit der Einheit Kilometer erzeugt.
    // Zusaetzlich werden die tatsaechlichen Schluessel IMMER festgehalten
    // (nicht nur bei null Treffern wie in `pruefe`), weil ein FALSCH
    // getroffenes Feld sonst unsichtbar bleibt. Bis der richtige Name daraus
    // belegt ist, gehen diese Werte NICHT in den Coach-Kontext.
    const tol = await hole("Belastungsvertraeglichkeit", "/metrics-service/metrics/runningtolerance/stats", {
      startDate: shiftIsoDate(date, -28),
      endDate: date,
      aggregation: "weekly",
    });
    if (tol) {
      const grenze = findeZahl(tol, ["runningTolerance", "toleranceDistance", "targetDistance"]);
      const tatsaechlich = findeZahl(tol, ["actualDistance", "weeklyDistance", "totalDistance"]);
      snap.runningToleranceKm = meterOderKm(grenze);
      snap.runningToleranceAktuellKm = meterOderKm(tatsaechlich);
      snap.runningToleranceRoh = schluessel(tol);
      pruefe("Belastungsvertraeglichkeit", tol, [snap.runningToleranceKm, snap.runningToleranceAktuellKm]);
    }

    // --- Trinkmenge: erklaert erhoehten Puls bei normalem Tempo ---
    const hydration = await hole("Trinkmenge", `/usersummary-service/usersummary/hydration/daily/${date}`);
    if (hydration) {
      snap.hydrationMl = findeZahl(hydration, ["valueInML", "value", "totalIntakeInML"]);
      snap.hydrationZielMl = findeZahl(hydration, ["goalInML", "baseGoalInML", "goal"]);
      pruefe("Trinkmenge", hydration, [snap.hydrationMl, snap.hydrationZielMl]);
    }

    // --- Persoenliche Bestleistungen ---
    if (displayName) {
      const prs = await hole("Bestleistungen", `/personalrecord-service/personalrecord/prs/${displayName}`);
      if (Array.isArray(prs)) {
        const roh: string[] = [];
        for (const pr of prs) {
          if (!istObj(pr)) continue;
          const wert = findeZahl(pr, ["value"], 0);
          if (wert == null || wert <= 0) continue;
          // typeId ist der stabile, eindeutige Schluessel — er ist bei beiden
          // echten Konten vorhanden, das frueher allein gelesene typeLabel bei
          // keinem. Deshalb war die Liste immer leer.
          const typeId = findeZahl(pr, ["typeId"], 0);
          const sportart = lesAktivitaetsTyp(pr);
          // Die Zuordnung ist seit dem 30.08. an echten Rohwerten belegt —
          // siehe REKORD_ARTEN. Unbekannte typeIds bleiben "unbestaetigt".
          const art = rekordArt(typeId);
          snap.bestleistungen.push({
            typeId,
            label: art?.label ?? findeText(pr, ["typeLabel", "prTypeLabel", "recordTypeLabel"], 1),
            aktivitaetsTyp: sportart,
            datum: isoDatum(pr, ["activityStartDateTimeLocal", "activityStartDateTimeInGMT", "prStartTimeGmt"]),
            wert,
            einheit: art?.einheit ?? "unbestaetigt",
          });
          roh.push(`${typeId ?? "?"}=${wert}${sportart ? ` (${sportart})` : ""}`);
        }
        // Stabile Reihenfolge: Garmin sortiert nicht zugesichert, und eine
        // wechselnde Reihenfolge im Coach-Kontext entwertet den Prompt-Cache.
        snap.bestleistungen.sort((a, b) => (a.typeId ?? 0) - (b.typeId ?? 0));
        snap.bestleistungenRoh = roh.length ? roh.join(", ").slice(0, DIAGNOSE_MAX_ZEICHEN) : null;
        pruefe("Bestleistungen", prs, [snap.bestleistungen.length || null]);
      }
    }
  } catch (err) {
    if (err instanceof GarminRateLimitError) {
      snap.fehlgeschlagen.push("Garmin-Rate-Limit erreicht — Rest folgt beim naechsten Durchlauf.");
    } else {
      throw err;
    }
  }

  return snap;
}

/**
 * Sekunden als "1:23:45" bzw. "23:45" — fuer Prognosen und Bestzeiten.
 * Die Schreibweise liegt in lib/svgChart.ts (Format "dauer"), damit die
 * Achsen der Analyse-Seite und dieser Text dieselbe Zahl gleich schreiben.
 */
export function formatDauer(sekunden: number | null): string | null {
  if (sekunden == null || !Number.isFinite(sekunden) || sekunden <= 0) return null;
  return formatWert(sekunden, "dauer");
}

/**
 * Zu welcher Disziplin eine Bestleistung gehoert (Garmins typeId 1-7 Lauf,
 * 8-11 Rad, der Rest Alltag) — fuer die Folge der Sportarten
 * (lib/sportreihe.ts) im Kontext, im Live-Werkzeug und auf /analytics.
 */
export function rekordDisziplin(pr: Pick<GarminBestleistung, "typeId">): "lauf" | "rad" | null {
  const t = pr.typeId ?? -1;
  if (t >= 1 && t <= 7) return "lauf";
  if (t >= 8 && t <= 11) return "rad";
  return null;
}

/**
 * Einen Rekord lesbar machen — OHNE seine Einheit anzunehmen.
 *
 * Genau hier steckte der Fehler: `formatDauer(wert)` hat jeden Rekordwert als
 * Sekunden behandelt, also aus 63873.69 (63.9 km) die "Zeit" 17:44:33 gemacht.
 * Solange `einheit` "unbestaetigt" ist, steht der Rohwert da und sagt das auch
 * — eine ehrliche Zahl schlaegt eine falsche Formatierung.
 *
 * Die Benennung faellt der Reihe nach zurueck: Garmins Label, sonst Sportart
 * plus Rekordnummer, sonst nur die Nummer. Die Nummer ist der einzige stabile
 * Schluessel; frueher stand dort der Aktivitaetsname, also ein ORTSNAME.
 */
export function formatBestleistung(pr: GarminBestleistung): string {
  const nummer = pr.typeId != null ? `Rekord ${pr.typeId}` : "Rekord";
  const name = pr.label ?? (pr.aktivitaetsTyp ? `${nummer} (${pr.aktivitaetsTyp})` : nummer);
  const datum = pr.datum ? ` (${pr.datum})` : "";
  if (pr.einheit === "sekunden") return `${name}: ${formatDauer(pr.wert) ?? pr.wert}${datum}`;
  if (pr.einheit === "meter") return `${name}: ${(pr.wert / 1000).toFixed(2)} km${datum}`;
  if (pr.einheit === "hoehenmeter") return `${name}: ${Math.round(pr.wert)} Hm${datum}`;
  if (pr.einheit === "watt") return `${name}: ${Math.round(pr.wert)} W${datum}`;
  if (pr.einheit === "schritte") return `${name}: ${Math.round(pr.wert)}${datum}`;
  if (pr.einheit === "tage") return `${name}: ${Math.round(pr.wert)} Tage${datum}`;
  return `${name}: ${pr.wert} (Einheit unbestaetigt)`;
}

/**
 * Kompakte Textdarstellung fuer den Coach-Kontext. Bewusst knapp gehalten:
 * der Chat-Kontext wurde in Session 35 um 75 % gekuerzt, dieser Block darf das
 * nicht wieder aufblaehen. Es gehen nur Werte mit, die tatsaechlich vorliegen —
 * Zeilen wie "VO2max: nicht gesetzt" sagen dem Coach nichts.
 */
/**
 * "getrunken 1200 von 3056 ml" — oder nichts, wenn Garmin 0 meldet.
 *
 * Garmin liefert 0 ml, wenn der Athlet in Garmin Connect nichts eintraegt —
 * und das tut fast niemand. Bis zum 30.10.2026 stand dann "getrunken 0 von
 * 3056 ml" im Kontext, und der Coach las es als Tatsache: Erich bekam ueber
 * 25 Nachrichten lang "0 von 3700 ml" vorgehalten, obwohl er trank und es
 * mehrfach richtigstellte; Oswald, Oscar und Alain ebenso. Eine 0 ist hier
 * "nicht erfasst", keine Trinkmenge.
 */
export function trinkmengeText(snap: Pick<GarminSnapshot, "hydrationMl" | "hydrationZielMl">): string | null {
  if (snap.hydrationMl == null || snap.hydrationMl <= 0) return null;
  const ziel = snap.hydrationZielMl != null ? ` von ${Math.round(snap.hydrationZielMl)}` : "";
  return `getrunken ${Math.round(snap.hydrationMl)}${ziel} ml`;
}

export function renderGarminSnapshot(
  snap: GarminSnapshot | null,
  opts: {
    ohneTageszaehler?: boolean;
    nurStabil?: boolean;
    /**
     * Die Folge der Sportarten des Athleten (lib/sportreihe.ts). Kommt Rad vor
     * Laufen, stehen VO2max Rad, die FTP und die Rad-Rekorde vorn und die
     * Laufprognose am Ende des Blocks — dieselbe Ordnung wie auf /analytics.
     * Das Modell nennt die erste Zahl erfahrungsgemaess zuerst.
     */
    reihenfolge?: readonly Disziplin[];
  } = {},
): string {
  if (!snap) return "";
  const zeilen: string[] = [];
  const reihenfolge = opts.reihenfolge ?? disziplinReihenfolge(null);
  const radZuerst = laufRadFolge(reihenfolge)[0] === "ride";

  const leistung: string[] = [];
  const vo2: string[] = [];
  if (snap.vo2maxRunning != null) {
    // Mit Hinweis, wenn Garmin die Rad-Zahl auch als Laufwert fuehrt — sonst
    // liest der Coach daraus eine Laufform, die nie gemessen wurde.
    const hinweis = vo2maxLaufHinweis(snap);
    vo2.push(`VO2max Lauf ${snap.vo2maxRunning}${hinweis ? ` (${hinweis})` : ""}`);
  }
  if (snap.vo2maxCycling != null) vo2.push(`VO2max Rad ${snap.vo2maxCycling}`);
  leistung.push(...(radZuerst ? vo2.reverse() : vo2));
  // Gerundet: Garmin liefert das Fitnessalter mit voller Gleitkomma-Genauigkeit,
  // im Kontext stand deshalb "Fitnessalter 44.85482415530478". Das ist eine
  // vorgetaeuschte Genauigkeit (und kostet bei jeder Nachricht Zeichen) —
  // dieselbe Rundung wie in components/GarminPanel.tsx.
  if (snap.fitnessAge != null) leistung.push(`Fitnessalter ${(Math.round(snap.fitnessAge * 10) / 10).toFixed(1)}`);
  if (snap.enduranceScore != null) leistung.push(`Endurance ${snap.enduranceScore}`);
  if (snap.hillScore != null) leistung.push(`Hill ${snap.hillScore}`);
  if (leistung.length) zeilen.push(`- ${leistung.join(", ")}`);

  const status: string[] = [];
  if (snap.trainingStatus) status.push(`Trainingsstatus laut Garmin: ${snap.trainingStatus}`);
  if (!opts.nurStabil) {
    if (snap.acuteLoad != null) status.push(`akute Last ${Math.round(snap.acuteLoad)}`);
    if (snap.loadRatio != null) status.push(`Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`);
  }
  if (status.length) zeilen.push(`- ${status.join(", ")}`);

  // Readiness und Erholungszeit sind die einzigen Garmin-Werte, die sich im
  // LAUF DES TAGES aendern — die Erholungszeit zaehlt sogar minuetlich herunter.
  // Im gecachten Prefix waeren sie deshalb ein stiller Cache-Killer: der
  // Schnappschuss wird alle 20 Minuten neu geholt, und schon "14.6 h" -> "14.3 h"
  // entwertet den gesamten Prefix davor. Deshalb rendert der Chat sie nicht
  // hier, sondern im fluechtigen <jetzt>-Block hinter allen Breakpoints
  // (lib/coach.ts jetztBlock) — derselbe Grund, aus dem dort die Uhrzeit steht.
  if (!opts.nurStabil) {
    const readiness: string[] = [];
    if (snap.readinessScore != null) {
      readiness.push(`Training Readiness ${snap.readinessScore}/100${snap.readinessLevel ? ` (${snap.readinessLevel})` : ""}`);
    }
    if (snap.recoveryTimeHours != null) readiness.push(`Erholung noch ${snap.recoveryTimeHours} h`);
    if (readiness.length) zeilen.push(`- ${readiness.join(", ")}`);
  }

  const prognose = [
    ["5 km", snap.race5kSec],
    ["10 km", snap.race10kSec],
    ["HM", snap.raceHalfSec],
    ["M", snap.raceMarathonSec],
  ]
    .map(([label, sek]) => {
      const t = formatDauer(sek as number | null);
      return t ? `${label} ${t}` : null;
    })
    .filter(Boolean);
  // Die Prognose gibt es nur fuers Laufen: wer Rad zuerst hat, liest sie am
  // Ende des Blocks (unten), sonst hier wie bisher.
  const prognoseZeile = prognose.length ? `- Garmin-Prognose (Laufen): ${prognose.join(", ")}` : null;
  if (prognoseZeile && !radZuerst) zeilen.push(prognoseZeile);

  // Belastungsvertraeglichkeit steht hier BEWUSST NICHT.
  //
  // Zwei Gruende, beide belegt: (1) Die Feldnamen des Endpunkts sind geraten
  // (siehe Kommentar am Feld runningToleranceKm) — eine Zahl, deren Bedeutung
  // wir nicht kennen, gehoert nicht als Tatsachenbehauptung in den Prompt.
  // (2) `runningToleranceAktuellKm` ist der laufende Wochenumfang und wird
  // alle 20 Minuten neu geholt. Im gecachten Prefix waere er derselbe stille
  // Cache-Killer wie die Erholungszeit: schon 42.3 -> 42.5 km entwertet
  // saemtliche Tokens davor.
  //
  // Sichtbar ist der Wert auf /admin (mit den Rohschluesseln daneben) und auf
  // /analytics. Sobald der richtige Feldname aus der Diagnose belegt ist, kann
  // er zurueck — dann aber in renderGarminAktuell, nicht hierher.

  // Schuhwechsel: nur als Warnung, nie als Dauerliste. Anders als die
  // Vertraeglichkeit ist das ein Wert aus dem Wochenblock: er aendert sich
  // hoechstens einmal taeglich und ist damit cache-vertraeglich.
  const schuhe = renderSchuhWarnung(snap.wochenblock);
  if (schuhe) zeilen.push(schuhe);

  // Bestleistungen — seit die typeId-Zuordnung an echten Daten belegt ist
  // (REKORD_ARTEN). Nur die TRAININGS-relevanten (Zeiten, Distanzen,
  // Hoehenmeter, Leistung): daran erkennt der Coach einen neuen Rekord und
  // kann Formfragen beantworten ("was ist meine 5k-Bestzeit?"), ohne das
  // Live-Werkzeug zu bemuehen. Schritte-Rekorde sind Motivation, keine
  // Trainingssteuerung — die bleiben im Live-Werkzeug. Cache-vertraeglich:
  // ein Rekord aendert sich selten, und wenn, ist die eine Neuschreibung
  // genau richtig (neuer Rekord = neuer Fakt).
  // `?? []` wie an allen anderen Lesestellen: der Schnappschuss ist jsonb,
  // ein aelterer Stand ohne dieses Feld liess hier den GANZEN Chat mit einem
  // 500er scheitern (und die Post-Workout-Nachricht gleich mit).
  // In der Folge der Sportarten (Garmins typeId 1-7 Lauf, 8-11 Rad), darin
  // wie geliefert — fuer einen Radfahrer zuerst die Rad-Rekorde.
  const rekorde = ordneNachDisziplin(
    (snap.bestleistungen ?? []).filter((b) => b.einheit === "sekunden" || b.einheit === "meter" || b.einheit === "hoehenmeter" || b.einheit === "watt"),
    rekordDisziplin,
    reihenfolge,
  ).map(formatBestleistung);
  if (rekorde.length) zeilen.push(`- Bestleistungen: ${rekorde.join(" | ")}`);

  // Atemfrequenz und SpO2 der NACHT — bewusst hier im stabilen Block und
  // nicht mehr unten bei den Tageszaehlern. Zwei Gruende:
  //
  //  1. Sie erreichten den Chat-Coach bisher NIE: die Tageszaehler-Gruppe
  //     faellt im Kompaktmodus komplett weg, also sah sie nur die seltene
  //     Plan-Erstellung. Eine erhoehte Atemfrequenz ist aber eine anerkannte
  //     Infekt-Fruehwarnung (Abschnitt 5 des Referenzdokuments) — genau der
  //     Wert, den der Coach im GESPRAECH braucht, nicht in einem Batch-Job.
  //  2. Anders als Schritte oder Trinkmenge sind es Nachtwerte: sie stehen
  //     morgens fest und aendern sich ueber den Tag nicht mehr, taugen also
  //     fuer den gecachten Prefix. Das gilt aber NUR, weil oben ausschliesslich
  //     die Schlaf-Felder gelesen werden — die frueher zusaetzlich erlaubten
  //     Wach-Durchschnitte waeren hier ein Cache-Killer gewesen.
  //
  // Zusaetzlich gerundet: eine Nachkommastelle mehr oder weniger darf den
  // Prefix nicht entwerten.
  const nacht: string[] = [];
  if (snap.respirationAvg != null) nacht.push(`Atmung ${Math.round(snap.respirationAvg)}/min`);
  if (snap.spo2Avg != null) nacht.push(`SpO2 ${Math.round(snap.spo2Avg)}%`);
  if (nacht.length) zeilen.push(`- ${nacht.join(", ")}`);

  // Garmins Laktatschwelle misst die Uhr beim Laufen — "Lauf" dabei, damit das
  // Modell sie nicht aufs Rad uebertraegt. Wer Rad zuerst hat, liest die FTP vorn.
  const laufSchwellen: string[] = [];
  if (snap.lactateThresholdHr != null) laufSchwellen.push(`Schwellenpuls Lauf ${snap.lactateThresholdHr} bpm`);
  if (snap.lactateThresholdPace != null) laufSchwellen.push(`Schwellenpace ${snap.lactateThresholdPace.toFixed(2)} min/km`);
  const radSchwellen = snap.ftpWatts != null ? [`FTP ${snap.ftpWatts} W`] : [];
  const schwellen = radZuerst ? [...radSchwellen, ...laufSchwellen] : [...laufSchwellen, ...radSchwellen];
  if (schwellen.length) zeilen.push(`- ${schwellen.join(", ")}`);
  if (prognoseZeile && radZuerst) zeilen.push(prognoseZeile);

  // Tageszaehler bewusst optional: Schritte und Body-Battery-nahe Werte
  // aendern sich im Minutentakt und wuerden im Chat-Kontext bei JEDER
  // Nachricht den kompletten Prompt-Cache entwerten (Byte-Prefix-Vergleich).
  const tag: string[] = [];
  if (snap.steps != null) tag.push(`${snap.steps} Schritte`);
  if (snap.intensityMinutes != null) tag.push(`${snap.intensityMinutes} Intensitaetsminuten (Garmin-Punkte, kraeftige zaehlen doppelt — nicht die reine Trainingsdauer)`);
  if (snap.averageStress != null) tag.push(`Stress ${snap.averageStress}`);
  // Atmung und SpO2 stehen jetzt weiter oben im stabilen Block — sie sind
  // Nachtwerte und gehoeren nicht zu den ueber den Tag wachsenden Zaehlern.
  // Trinkmenge gehoert hierher und nicht nach oben: sie waechst ueber den Tag
  // und wuerde im gecachten Chat-Prefix bei jedem Schluck den Cache entwerten.
  const trinken = trinkmengeText(snap);
  if (trinken) tag.push(trinken);
  // ZWISCHENSTAND, nicht Tageswert: diese Zaehler wachsen ueber den Tag. Ohne
  // die Kennzeichnung liest ein Modell "80 Schritte" als abgeschlossenen Tag
  // und schliesst auf einen Ruhetag, obwohl es 09:00 Uhr ist. Kostet den Chat
  // nichts — dort faellt die ganze Gruppe ohnehin weg (ohneTageszaehler).
  if (tag.length && !opts.ohneTageszaehler) zeilen.push(`- Bisher heute (Zwischenstand): ${tag.join(", ")}`);

  if (!zeilen.length) return "";
  // Datum absichern: fehlt es (alte Zeile, unvollstaendig zusammengefuehrter
  // Schnappschuss), stand hier woertlich "(undefined)" im Text, der ans Modell
  // geht — und damit ein undatierter Block, den es beliebig einordnen kann.
  // Lieber gar keine Klammer als eine mit Unsinn darin.
  const wann = typeof snap.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(snap.date) ? ` (${snap.date})` : "";
  return `## Kennzahlen deiner Uhr${wann}\n${zeilen.join("\n")}`;
}

// --- Sync-Anbindung -------------------------------------------------------

// Wie oft der volle Schnappschuss neu geholt wird. Bewusst NICHT bei jedem
// Sync-Tick: ein Durchlauf sind 17 Anfragen an Garmins inoffizielle API,
// deren Anti-Bot-Systeme in diesem Projekt schon zugeschlagen haben (Session
// 9). Die Werte dahinter (VO2max, Trainingsstatus, Readiness) rechnet Garmin
// ohnehin nur wenige Male pro Tag neu — 45 Minuten sind fuer den Coach so gut
// wie live, kosten aber einen Bruchteil der Anfragen.
//
// VON 20 AUF 45 MINUTEN, und das ist der groesste Einzelhebel gegen die
// Garmin-Last: nachgezaehlt macht der Schnappschuss bei einem 10-Minuten-Takt
// 3 x 17 = 51 der rund 94 Anfragen je Athlet und Stunde, also ueber die
// Haelfte. Mit 45 Minuten sind es 1-2 x 17 = ~25, die Gesamtlast faellt auf
// ~55. Das VERHINDERT ein Rate-Limit, statt darauf zu reagieren — und ist
// damit der Massnahme vorzuziehen, die erst nach dem ersten 429 greift.
// Preis, bewusst in Kauf genommen: die Tageszaehler (Schritte,
// Intensitaetsminuten, Stress, Trinkmenge) im fluechtigen Coach-Block sind bis
// zu 45 statt 20 Minuten alt. Fragt der Athlet ausdruecklich nach dem
// Tagesstand, deckt das Live-Werkzeug mit `force` (5 Minuten, unveraendert)
// den Fall ab.
const SNAPSHOT_MAX_ALTER_MS = 45 * 60 * 1000;

/**
 * Garmins Prognose-Verlauf EINMAL nachladen — der Rest steht in
 * lib/prognoseVerlauf.ts.
 *
 * EIN Abruf (`racepredictions/daily`, bis 365 Tage zurueck), tolerant
 * gelesen, per Merge in garmin_metrics abgelegt: bestehende Werte eines Tages
 * bleiben, nur Luecken werden gefuellt (repo.ergaenzeGarminPrognosen). Der
 * Stand des Versuchs liegt in connections.meta.prognoseVerlauf; ob ein
 * Versuch faellig ist, entscheidet prognoseNachladenFaellig — hier steht nur
 * der Ablauf.
 *
 * Wirft NUR bei einem Rate-Limit (die Sperre ist an der Netzgrenze gesetzt,
 * der Aufrufer soll den Sync beenden). Alles andere landet als "fehler" im
 * Stand und wird nach einer Woche erneut versucht.
 */
export async function ladePrognoseVerlaufNach(
  userId: string,
  opts: { displayName: string; heute: string; snapHatPrognose: boolean },
): Promise<PrognoseVerlaufStand | null> {
  const { getConnectionOhneToken, ergaenzeGarminPrognosen, merkePrognoseVerlaufStand } = await import("./repo");
  const conn = await getConnectionOhneToken(userId, "garmin");
  if (!conn) return null;
  const stand = lesePrognoseVerlaufStand((conn.meta as Record<string, unknown> | null) ?? null);
  if (!prognoseNachladenFaellig(stand, Date.now(), opts.snapHatPrognose)) return stand;

  const { von, bis } = nachladeZeitraum(opts.heute);
  const am = new Date().toISOString();
  let neu: PrognoseVerlaufStand;
  try {
    const daten = await garminRawGetAny(userId, `/metrics-service/metrics/racepredictions/daily/${opts.displayName}`, {
      fromCalendarDate: von,
      toCalendarDate: bis,
    });
    if (istLeer(daten)) {
      // 404 oder leere Liste: Garmin rechnet fuer dieses Konto keine Prognose
      // (aeltere Uhr) — kein Fehler, aber ein Grund fuer die leere Ansicht.
      neu = { am, ergebnis: "leer", von, bis, tage: 0, hattePrognose: opts.snapHatPrognose };
    } else {
      const { tage, form } = lesePrognoseVerlauf(daten, { bis });
      if (tage.length === 0) {
        // Antwort mit Inhalt, aber keine Zeile lesbar: die Form landet im
        // Stand, damit der Feldname belegt statt geraten wird — dieselbe
        // Regel wie `pruefe()` beim Schnappschuss.
        neu = { am, ergebnis: "unlesbar", von, bis, tage: 0, form: form.slice(0, DIAGNOSE_MAX_ZEICHEN), hattePrognose: opts.snapHatPrognose };
      } else {
        const geschrieben = await ergaenzeGarminPrognosen(userId, tage);
        neu = { am, ergebnis: "ok", von, bis, tage: geschrieben, hattePrognose: opts.snapHatPrognose };
      }
    }
  } catch (err) {
    if (err instanceof GarminRateLimitError) throw err;
    neu = { am, ergebnis: "fehler", von, bis, fehler: (err instanceof Error ? err.message : String(err)).slice(0, 200), hattePrognose: opts.snapHatPrognose };
  }
  await merkePrognoseVerlaufStand(userId, neu);
  console.log(
    `ladePrognoseVerlaufNach: User ${userId} → ${neu.ergebnis}${neu.tage != null ? ` (${neu.tage} Tage)` : ""}${neu.form ? ` — ${neu.form}` : ""}${neu.fehler ? ` — ${neu.fehler}` : ""}`,
  );
  return neu;
}

/**
 * Holt Garmins Trainingsanalyse fuer heute und legt sie ab. Laeuft bei jedem
 * Garmin-Sync mit (lib/garminConnect.ts), gedrosselt ueber das Alter des
 * letzten Eintrags.
 *
 * `force` VERKUERZT die Drosselung auf 5 Minuten, es schaltet sie nicht ab —
 * genutzt vom Live-Werkzeug des Coachs, wenn der Athlet ausdruecklich nach dem
 * aktuellen Stand fragt. Der Rueckgabewert ist praktisch immer ein
 * Schnappschuss; `null` bleibt in der Signatur nur fuer Aufrufer, die den
 * Fall bereits behandeln.
 */
export async function syncGarminSnapshot(userId: string, opts: { force?: boolean } = {}): Promise<GarminSnapshot | null> {
  const { getLatestGarminSnapshot, upsertGarminSnapshot, getAthleteProfile, upsertHealthMetrics, getLetzterLauf, aendereLeistungsschwellen } =
    await import("./repo");
  const { todayIsoIn, zeitzoneOderZurich } = await import("./time");

  const profile = await getAthleteProfile(userId);
  const heute = todayIsoIn(zeitzoneOderZurich(profile.timezone));

  const vorher = await getLatestGarminSnapshot(userId);
  // Die Drosselung gilt AUCH bei `force`, nur mit kuerzerem Fenster — siehe
  // SNAPSHOT_FORCE_MIN_ALTER_MS. Ohne das konnte ein einziges Gespraech
  // beliebig viele volle Durchlaeufe ausloesen.
  const grenze = opts.force ? SNAPSHOT_FORCE_MIN_ALTER_MS : SNAPSHOT_MAX_ALTER_MS;
  if (vorher && vorher.date === heute && Date.now() - vorher.fetchedAt.getTime() < grenze) {
    return vorher.payload as unknown as GarminSnapshot;
  }

  const snap = await fetchGarminSnapshot(userId, heute);
  // Fuer den Hinweis neben der Lauf-VO2max (vo2maxLaufHinweis): hier und nicht
  // auf jeder Seite, damit Dashboard, /analytics, Coach-Kontext und
  // Live-Werkzeug dasselbe Datum sehen. Scheitert die Abfrage, bleibt es offen.
  try {
    snap.letzterLauf = await getLetzterLauf(userId);
  } catch (err) {
    console.error(`syncGarminSnapshot: letzter Lauf nicht ermittelt für User ${userId}:`, err);
  }
  // Ein TEILWEISE geglueckter Durchlauf darf nichts loeschen: die Zeile wird
  // pro Tag ersetzt, nicht ergaenzt. Liefert Garmin um 14 Uhr keine Readiness
  // mehr, die um 9 Uhr noch da war, stand danach null im Kontext — und der
  // Coach musste live nachfragen, obwohl der Wert am Morgen vorlag.
  const alt = vorher?.payload as unknown as GarminSnapshot | undefined;
  const zusammen = vorher?.date === heute && alt?.version === SNAPSHOT_VERSION
    ? verschmelze(alt, snap)
    : snap;
  // letzterLauf: ein ERMITTELTES null ("kein Lauf") gilt auch gegen den
  // Morgenwert — verschmelze traegt sonst jedes null aus der alten Zeile auf.
  // Nur ein gescheiterter Abruf (undefined) behaelt den bisherigen Stand.
  if (snap.letzterLauf !== undefined) zusammen.letzterLauf = snap.letzterLauf;

  // SOFORT ablegen, VOR dem Wochenblock.
  //
  // Zwei Fehler auf einmal, beide teuer:
  //
  //  1. Frueher stand hier `if (snap.erfolgreich.length === 0) return null;`.
  //     Gut gemeint (ein gescheiterter Durchlauf soll keinen guten Stand
  //     ueberschreiben), aber damit wurde bei einem Konto, fuer das Garmin
  //     durchgehend nichts liefert (aelteres Geraet: kein Trainingsstatus,
  //     keine Readiness, kein VO2max — alles 404), NIE ein Zeitstempel
  //     geschrieben. Die Drosselung oben liest genau diesen Zeitstempel: sie
  //     griff also nie, und der volle Block lief bei JEDEM Sync. Das
  //     Ueberschreiben ist ohnehin ausgeschlossen, weil `verschmelze` alte
  //     Werte desselben Tages traegt.
  //  2. Danach lief bis zu eine Minute Wochenblock, BEVOR ueberhaupt etwas
  //     gespeichert war. Wird die Vercel-Function in dieser Zeit abgeschnitten
  //     (60 s, harter Kill, umgeht jedes try/catch), waren auch die bereits
  //     bezahlten Schnappschuss-Anfragen weg — und der naechste Tick begann
  //     wieder von vorn. Genau die Fehlerklasse, die dieses Projekt bei der
  //     Plan-Neuerstellung dreimal beschaeftigt hat.
  await upsertGarminSnapshot(userId, heute, zusammen as unknown as Record<string, unknown>);
  await uebernehmeSchwellenwerte(userId, zusammen, aendereLeistungsschwellen);

  // --- Wettkampfprognose: den Verlauf EINMAL nachladen, danach taeglich ---
  //
  // Der Schnappschuss traegt Garmins Prognose fuer HEUTE (racepredictions/
  // latest). Die Historie davor holt der Jahres-Endpunkt in einem einzigen
  // Abruf, bis 365 Tage zurueck — einmal je Athlet (Stand in
  // connections.meta), danach ist jeder weitere Tag ohnehin im Schnappschuss.
  // Nicht bei `force` (Live-Frage im Chat, soll nicht auf einen Jahresabruf
  // warten) und nicht, wenn keine Abfrage durchkam (dann ist die Sitzung das
  // Problem, nicht die Prognose). VOR dem Wochenblock: der kann eine Minute
  // dauern, und ein harter Abbruch dort soll diesen einen Abruf nicht kosten.
  //
  // EIN RATE-LIMIT HIER REISST DEN LAUF NICHT MIT, und das ist eine Korrektur:
  // die erste Fassung reichte es durch. Der Aufrufer (syncGarminForUser) faengt
  // alles und arbeitet dann mit `snapshot = null` weiter — womit GARMINS
  // EIGENER Ruhepuls fuer diesen Lauf fehlt und stattdessen unsere Naeherung
  // (Tagesminimum) in health_metrics landet. Genau dieser Methodenwechsel
  // mitten in der Reihe war die Ursache des "Readiness 7"-Vorfalls. Der
  // Wochenblock darueber schluckt ein Rate-Limit aus demselben Grund seit
  // jeher; diese eine Stelle war strenger als alles um sie herum.
  //
  // Das Rate-Limit geht dabei nicht verloren: die Sperre sitzt an der
  // Netzgrenze (merkeAnbieterSperre in garminRawGetAny), und restoreGarminSession
  // weist jeden weiteren Abruf ab. Der Wochenblock wird zusaetzlich
  // uebersprungen, damit er es gar nicht erst versucht.
  let prognoseRateLimit = false;
  if (!opts.force && snap.erfolgreich.length > 0 && zusammen.displayName) {
    try {
      await ladePrognoseVerlaufNach(userId, { displayName: zusammen.displayName, heute, snapHatPrognose: zusammen.race5kSec != null });
    } catch (err) {
      if (err instanceof GarminRateLimitError) prognoseRateLimit = true;
      console.warn(`syncGarminSnapshot: Prognose-Verlauf für User ${userId} nicht nachladbar:`, err);
    }
  }

  // --- Wochenblock: hoechstens einmal pro Tag, nicht bei jedem Schnappschuss ---
  //
  // Er kostet allein bis zu 13 weitere Anfragen (lib/garminWeekly.ts) — im
  // 20-Minuten-Takt waere das ein Vielfaches dessen, was Garmins inoffizielle
  // Schnittstelle vertraegt.
  //
  // Faellig ist er, wenn der heutige Schnappschuss noch keinen Block hat UND
  // der letzte bekannte Lauf (auch der von gestern) lange genug her ist. Der
  // Tagesanker allein wuerde am Tageswechsel zwei Laeufe binnen Minuten
  // erlauben, siehe WOCHENBLOCK_MIN_ABSTAND_MS.
  //
  // NICHT bei `force`: das kommt aus einer Live-Frage im Chat, und der
  // Wochenblock (Schuh-Kilometer, Gewichtstrend, Garmin-Kalender) ist darauf
  // nie die Antwort — er wuerde die Chat-Antwort nur um bis zu 13 sequenzielle
  // Anfragen verzoegern.
  //
  // Auch NICHT, wenn keine einzige Abfrage des Schnappschusses durchkam: dann
  // ist die Sitzung oder das Netz das Problem, und 13 weitere Anfragen wuerden
  // daran nichts aendern.
  const letzterLauf = zusammen.wochenblock?.geholtAm ?? alt?.wochenblock?.geholtAm ?? null;
  const abstandOk = !letzterLauf || Date.now() - Date.parse(letzterLauf) >= WOCHENBLOCK_MIN_ABSTAND_MS;
  const blockFaellig = !opts.force && !prognoseRateLimit && snap.erfolgreich.length > 0 && !zusammen.wochenblock && abstandOk;
  if (blockFaellig) {
    try {
      // profileId aus dem Schnappschuss durchreichen: das spart die zweite
      // socialProfile-Anfrage (dieselbe Antwort haben wir oben schon gelesen).
      //
      // `sessionBereit` wird bewusst NICHT gesetzt: diese Funktion wird auch
      // aus dem Live-Werkzeug heraus aufgerufen, wo keine Sitzung
      // wiederhergestellt wurde. Der Aufbau ist ohnehin billig (er liest das
      // gespeicherte Token, ohne Garmin zu fragen) — die falsche Zusage waere
      // teurer als der Aufruf.
      zusammen.wochenblock = await fetchGarminWeekly(userId, {
        profileId: zusammen.profileId ?? undefined,
        displayName: zusammen.displayName ?? undefined,
      });
      await upsertGarminSnapshot(userId, heute, zusammen as unknown as Record<string, unknown>);
      await schreibeRuhepulsReihe(userId, zusammen.wochenblock.ruhepuls, upsertHealthMetrics);
    } catch (err) {
      // Der Wochenblock ist eine Ergaenzung, kein Kernwert: er darf den
      // Tages-Schnappschuss nie mitreissen. Der bestehende Block (falls
      // vorhanden) bleibt stehen und wird beim naechsten Mal erneut versucht.
      console.warn(`syncGarminSnapshot: Wochenblock für User ${userId} nicht abrufbar:`, err);
    }
  }

  return zusammen;
}

/**
 * Garmins eigene Ruhepuls-Reihe nach health_metrics schreiben — die Heilung
 * des Messreihen-Bruchs.
 *
 * DAS PROBLEM, das hier geloest wird (an Produktionsdaten belegt): in
 * health_metrics.resting_hr stand fuer den HEUTIGEN Tag Garmins eigener Wert
 * (47 bpm) und fuer jeden anderen unsere Tagesminimum-Naeherung (39-45). Der
 * Z-Wert der Trainingsbereitschaft verglich also Garmins Wert gegen eine
 * Baseline aus Schaetzungen und lag strukturell dauerhaft am Anschlag —
 * Score 8/100 "REST" bei vier Naechten mit 9-10 h Schlaf. Und weil die
 * Naeherungs-Schleife bei JEDEM Sync ueber die letzten 7 Tage laeuft,
 * erzeugte sich der Bruch taeglich neu.
 *
 * Mit dieser Reihe traegt jeder Tag denselben Ursprung. Ein leeres Ergebnis
 * schreibt NICHTS: lieber die alte Reihe als eine leere.
 */
async function schreibeRuhepulsReihe(
  userId: string,
  reihe: { datum: string; bpm: number }[],
  upsertHealthMetrics: (
    userId: string,
    source: string,
    items: { date: string; restingHr?: number | null; restingHrMethod?: string | null }[],
    // Der Rueckgabewert (verworfene unplausible Felder) interessiert hier
    // nicht — geloggt wird er in upsertHealthMetrics selbst.
  ) => Promise<unknown>,
): Promise<void> {
  if (reihe.length === 0) {
    // NICHT lautlos: an dieser Reihe haengt die gesamte Heilung des
    // Messreihen-Bruchs. Bleibt sie leer, vergleicht die Trainingsbereitschaft
    // Garmins heutigen Wert weiter gegen eine Baseline aus Schaetzungen — und
    // ohne diese Zeile waere das von aussen nicht zu erkennen. Die
    // tatsaechlichen Antwort-Schluessel stehen in wochenblock.fehlgeschlagen.
    console.warn(
      `syncGarminSnapshot: Garmins Ruhepuls-Reihe war leer für User ${userId} — die Baseline bleibt gemischt.`,
    );
    return;
  }
  await upsertHealthMetrics(
    userId,
    "Garmin",
    reihe.map((p) => ({ date: p.datum, restingHr: p.bpm, restingHrMethod: RHR_DEVICE })),
  );
  console.log(`syncGarminSnapshot: Ruhepuls-Reihe aus Garmin uebernommen (${reihe.length} Tage) für User ${userId}.`);
}

/**
 * Zwei Schnappschuesse DESSELBEN Tages zusammenlegen: ein neuer Wert gewinnt
 * immer, aber wo der neue Durchlauf nichts geliefert hat, bleibt der letzte
 * bekannte Wert stehen.
 *
 * WARUM DAS RICHTIG IST: Alle Felder hier sind Tageskennzahlen, die Garmin im
 * Lauf des Tages fortschreibt. "Der letzte bekannte Stand von heute" ist immer
 * eine bessere Auskunft als "keine Daten" — und ueber den Tageswechsel hinaus
 * kann nichts veralten, weil die Zeile am Datum haengt.
 *
 * Die Protokoll-Listen (erfolgreich/leer/ohneWert/fehlgeschlagen) werden NICHT
 * verschmolzen: sie beschreiben genau diesen Durchlauf und waeren als Vereinigung
 * mehrerer Laeufe irrefuehrend.
 */
function verschmelze(alt: GarminSnapshot, neu: GarminSnapshot): GarminSnapshot {
  const ergebnis = { ...neu };
  for (const [schluesselName, altWert] of Object.entries(alt) as [keyof GarminSnapshot, unknown][]) {
    if (schluesselName === "date" || schluesselName === "version") continue;
    // Die Bestenliste ist eine LISTE und wuerde sonst von der Array-Regel
    // unten uebersprungen — dann haette ein Durchlauf, in dem Garmin nichts
    // liefert, den Stand von heute Morgen geloescht.
    if (schluesselName === "bestleistungen") {
      const alteListe = Array.isArray(altWert) ? (altWert as GarminBestleistung[]) : [];
      if ((neu.bestleistungen ?? []).length === 0 && alteListe.length > 0) {
        ergebnis.bestleistungen = alteListe;
      }
      continue;
    }
    if (Array.isArray(altWert)) continue;
    if (ergebnis[schluesselName] == null && altWert != null) {
      (ergebnis as Record<string, unknown>)[schluesselName] = altWert;
    }
  }
  return ergebnis;
}

/**
 * Schwellenwerte aus Garmin in die Leistungseinstellungen uebernehmen.
 *
 * Bisher musste der Athlet FTP, Schwellenpuls und Schwellenpace auf
 * /analytics von Hand eintippen — obwohl Garmin sie laufend selbst misst.
 * Ueberschrieben wird NICHTS: gesetzt wird nur, was noch leer ist. Wer seine
 * Werte bewusst selbst gepflegt oder vom Coach hat anpassen lassen, behaelt
 * sie (dieselbe Regel wie beim update_performance_settings-Werkzeug).
 */
export async function uebernehmeSchwellenwerte(
  userId: string,
  snap: Pick<GarminSnapshot, "ftpWatts" | "lactateThresholdHr" | "lactateThresholdPace">,
  aendereLeistungsschwellen: (userId: string, aendern: (alt: PerformanceSettings | null) => PerformanceSettings | null) => Promise<unknown>,
): Promise<void> {
  // ── UNTER DER SPERRE, AUS DEM STAND IM MOMENT DES SCHREIBENS ────────────
  //
  // Bis zum 17.10.2026 rechnete diese Funktion aus dem Profil, das
  // syncGarminSnapshot GANZ AM ANFANG gelesen hatte — vor rund 17
  // Garmin-Anfragen — und schrieb die ganzen performance_settings daraus
  // zurueck. Lief in derselben Antwort update_performance_settings (die
  // Chat-Schleifen fuehren Werkzeugaufrufe parallel aus, get_live_garmin_data
  // ruft diesen Sync), war dessen Wert danach wieder weg, obwohl der Coach ihn
  // bestaetigt hatte. Jetzt rechnet sie in aendereLeistungsschwellen aus dem
  // gesperrten, aktuellen Stand.
  let geaendert = false;
  await aendereLeistungsschwellen(userId, (bisher) => {
    const aktuell = (bisher ?? {}) as Record<string, unknown>;
    const neu: Record<string, unknown> = { ...aktuell };
    // Was Garmin bei der letzten Uebernahme geschrieben hat. Ohne diese Notiz
    // liesse sich "der Athlet hat den Wert selbst gesetzt" nicht von "wir haben
    // ihn irgendwann aus Garmin uebernommen" unterscheiden — und der Code
    // uebersprang deshalb JEDES belegte Feld. Folge: Garmin passt FTP und
    // Laktatschwelle laufend an, wir haben den erstbesten Wert eingefroren.
    const zuletztVonGarmin = (aktuell.__garmin as Record<string, number> | undefined) ?? {};
    const garminNeu: Record<string, number> = { ...zuletztVonGarmin };

    let merkeOffen = false;
    const setze = (feld: SchwellenFeld, wert: number | null) => {
      if (wert == null || !Number.isFinite(wert) || wert <= 0) return;
      const jetzt = neu[feld];
      // Belegt UND nicht von uns aus Garmin uebernommen = der Athlet (oder der
      // Coach ueber update_performance_settings) hat ihn gesetzt. Der bleibt.
      if (jetzt != null && jetzt !== zuletztVonGarmin[feld]) {
        garminNeu[feld] = wert; // trotzdem mitschreiben, sonst waere der naechste Vergleich blind
        return;
      }
      // Ein Sprung wird nicht still uebernommen (lib/schwellenPruefung.ts, 23.12.2026): der bisherige
      // Wert gilt weiter, und der Coach fragt einmal nach. `garminNeu` bleibt dabei auf dem alten
      // Stand — sonst gaelte der gespeicherte Wert beim naechsten Mal als von Hand gesetzt.
      const offen = { ...((neu.__offen as Record<string, SchwelleOffen> | undefined) ?? {}) };
      if (jetzt != null && springtZuWeit(feld, jetzt as number, wert)) {
        const schon = offen[feld];
        // Hat er den alten Wert bestaetigt oder ist die Frage schon gestellt, nicht noch einmal.
        if (schon || (aktuell.__bestaetigt as Record<string, number> | undefined)?.[feld] === jetzt) return;
        offen[feld] = { wert, vorwert: jetzt as number, seit: new Date().toISOString(), quelle: "garmin", grund: `Garmin meldet ${schwellenText(feld, wert)} statt ${schwellenText(feld, jetzt as number)}` };
        neu.__offen = offen;
        merkeOffen = true;
        return;
      }
      garminNeu[feld] = wert;
      // Garmin liegt wieder nahe am geltenden Wert: seine eigene Frage hat sich erledigt.
      if (offen[feld]?.quelle === "garmin") {
        delete offen[feld];
        if (Object.keys(offen).length > 0) neu.__offen = offen;
        else delete neu.__offen;
        merkeOffen = true;
      }
      if (jetzt === wert) return;
      neu[feld] = wert;
      geaendert = true;
    };
    setze("ftpWatts", snap.ftpWatts);
    setze("lthrRun", snap.lactateThresholdHr);
    setze("thresholdPaceMinPerKm", snap.lactateThresholdPace);
    const merkeGeaendert = JSON.stringify(garminNeu) !== JSON.stringify(zuletztVonGarmin);
    if (!geaendert && !merkeGeaendert && !merkeOffen) return null; // nichts zu schreiben
    neu.__garmin = garminNeu;
    return neu as PerformanceSettings;
  });
  if (geaendert) console.log(`syncGarminSnapshot: Schwellenwerte aus Garmin aktualisiert für User ${userId}.`);
}

/**
 * Die Garmin-Werte, die sich im Lauf des Tages aendern — fuer den fluechtigen
 * <jetzt>-Block hinter allen Cache-Breakpoints. Bewusst einzeilig: er wird bei
 * JEDER Nachricht ungecacht abgerechnet.
 */
export function renderGarminAktuell(snap: GarminSnapshot | null, opts: { heute?: string } = {}): string {
  if (!snap) return "";
  // ── IST DER STAND UEBERHAUPT VON HEUTE? ──────────────────────────────────
  //
  // Diese Funktion schrieb bedingungslos "Laut Garmin gerade:" — ohne jede
  // Altersangabe. Die Schwesterfunktion renderGarminSnapshot hat die
  // Datumsklammer seit jeher, die Oberflaeche auch; nur der Coach-Pfad hatte
  // beides nicht. Und `getLatestGarminSnapshot` hat KEINE Untergrenze: bricht
  // die Garmin-Sitzung oder greift ein Rate-Limit, bleibt die letzte Zeile
  // stehen und wird weiterhin als "gerade" ausgegeben — der Fehler ist dann
  // unbegrenzt gross UND unsichtbar.
  //
  // Ohne `opts.heute` verhaelt sich die Funktion wie bisher, damit kein
  // Aufrufer still kippt.
  const vonHeute = !opts.heute || snap.date === opts.heute;

  const teile: string[] = [];
  if (snap.readinessScore != null) {
    teile.push(`Training Readiness ${snap.readinessScore}/100${snap.readinessLevel ? ` (${snap.readinessLevel})` : ""}`);
  }
  // Ein Countdown von gestern ist abgelaufen — weglassen ist hier besser als
  // datieren, ein datierter Countdown verfuehrt trotzdem zum Rechnen.
  if (vonHeute && snap.recoveryTimeHours != null) teile.push(`Erholung noch ${snap.recoveryTimeHours} h`);
  if (snap.acuteLoad != null) teile.push(`akute Last ${Math.round(snap.acuteLoad)}`);
  if (snap.loadRatio != null) teile.push(`Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`);
  // Garmins EIGENE Begruendung zur Trainingsbereitschaft ("Dein Schlaf war
  // kuerzer als ueblich..."). Sie stand bisher nur im Live-Werkzeug und auf
  // /analytics — im Gespraech konnte der Coach den Readiness-Wert also nennen,
  // aber nicht sagen, WORAN er liegt. Gehoert in den fluechtigen Teil: sie
  // wechselt mit dem Score, also mehrmals taeglich. Gedeckelt, weil Garmin
  // gelegentlich mehrere Saetze zurueckgibt und diese Zeile bei JEDER
  // Nachricht ungecacht abgerechnet wird.
  if (snap.readinessFeedback) {
    const kurz = snap.readinessFeedback.trim().slice(0, 160);
    teile.push(`Garmin dazu: ${kurz}`);
  }

  // TAGESZAEHLER — gehoeren hierher und nicht in den gecachten Block.
  //
  // Sie wuchsen ueber den Tag und haetten im Prompt-Prefix bei jeder Nachricht
  // den Cache entwertet. Die Loesung war bis hierher, sie im Chat GANZ
  // wegzulassen (ohneTageszaehler) — damit konnte der Coach eine einfache
  // Frage nicht beantworten, die auf dem Dashboard danebenstand:
  // "wieviele Schritte habe ich heute gemacht?" (real gemeldet, 20'613
  // Schritte standen im Schnappschuss). Ein Coach, der die Alltagsbelastung
  // nicht kennt, kann eine Trainingsempfehlung auch nicht begruenden.
  //
  // Im fluechtigen Block kosten sie ein paar Tokens pro Nachricht und
  // entwerten nichts.
  //
  // Von einem ALTEN Stand gehoeren sie gar nicht erst in den Text: ein
  // Schrittzaehler von gestern beantwortet keine Frage ueber heute.
  const zaehler: string[] = [];
  if (snap.steps != null && vonHeute) zaehler.push(`${snap.steps} Schritte`);
  if (snap.intensityMinutes != null && vonHeute) zaehler.push(`${snap.intensityMinutes} Intensitaetsminuten (Garmin-Punkte, kraeftige zaehlen doppelt — nicht die reine Trainingsdauer)`);
  if (snap.averageStress != null && vonHeute) zaehler.push(`Stress ${snap.averageStress}`);
  const trinken = trinkmengeText(snap);
  if (trinken && vonHeute) zaehler.push(trinken);
  if (vonHeute) zaehler.push(...uhrTagKurz(snap.tag));
  // ZWISCHENSTAND ausdruecklich benannt: ohne das liest ein Modell "80
  // Schritte" als abgeschlossenen Tag und schliesst auf einen Ruhetag,
  // obwohl es 09:00 Uhr ist.
  if (zaehler.length) teile.push(`bisher heute (Zwischenstand) ${zaehler.join(", ")}`);

  if (!teile.length) return "";
  // Die Beschriftung sagt die Wahrheit, statt "gerade" zu behaupten.
  return vonHeute
    ? `Laut Garmin gerade: ${teile.join(", ")}`
    : `Letzter Stand deiner Uhr (${snap.date}, NICHT von heute): ${teile.join(", ")}`;
}

