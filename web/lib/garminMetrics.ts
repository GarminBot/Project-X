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

import { GarminRateLimitError } from "garmin-connect-sdk";
import { garminRawGetAny } from "./garminConnect";

/** Was Garmin an fertiger Trainingsanalyse liefert. Alles optional. */
export type GarminSnapshot = {
  date: string;
  /** VO2max Laufen / Radfahren, Fitnessalter. */
  vo2maxRunning: number | null;
  vo2maxCycling: number | null;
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
   * Bestleistungen: Rekord-Typ (z.B. "5 km") -> Zeit in Sekunden.
   *
   * NUR Eintraege mit einem echten Typ-Label. Frueher fiel die Extraktion auf
   * `activityName` zurueck, wenn `typeLabel` fehlte — und weil es bei beiden
   * Produktionskonten IMMER fehlt, standen dort ORTSNAMEN als Schluessel und
   * je nach Rekordart METER statt Sekunden als Wert: `{"Kuenten Radfahren":
   * 63873.69}` sind 63.9 km, wurden aber als "17:44:33" gerendert. Zusaetzlich
   * ueberschrieben sich mehrere Rekorde derselben Aktivitaet gegenseitig, weil
   * der Aktivitaetsname als Schluessel nicht eindeutig ist.
   *
   * Ohne Typ-Label ist die EINHEIT des Werts nicht bestimmbar (Sekunden bei
   * Zeitrekorden, Meter bei Distanzrekorden, Watt bei Leistungsrekorden).
   * Etwas zu zeigen, das wir nicht deuten koennen, ist schlechter als nichts
   * zu zeigen — deshalb bleibt die Liste dann leer, und die tatsaechlichen
   * Schluessel der Antwort landen in `ohneWert`. Damit ist der richtige
   * Feldname eine Zeile Arbeit statt eine Rateaufgabe.
   */
  personalRecords: Record<string, number>;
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
const SNAPSHOT_VERSION = 2;

function leererSnapshot(date: string): GarminSnapshot {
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
    personalRecords: {},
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

/** Die Schluessel einer Antwort, damit ein fehlender Feldname sichtbar wird statt geraten zu werden. */
function schluessel(daten: unknown): string {
  if (Array.isArray(daten)) {
    const erster = daten[0];
    return `Liste[${daten.length}]${istObj(erster) ? ` von {${Object.keys(erster).slice(0, 12).join(", ")}}` : ""}`;
  }
  if (istObj(daten)) return `{${Object.keys(daten).slice(0, 12).join(", ")}}`;
  return typeof daten;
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
    snap.ohneWert!.push(`${name}: Antwort da, kein Feld lesbar — ${schluessel(daten)}`);
  }

  try {
    // --- Trainingsstatus: VO2max, Garmins eigenes Urteil, akute Last ---
    const status = await hole("Trainingsstatus", `/metrics-service/metrics/trainingstatus/aggregated/${date}`);
    if (status) {
      snap.vo2maxRunning = findeZahl(status, ["vo2MaxPreciseValue", "vo2MaxValue"]);
      snap.trainingStatus = findeText(status, ["trainingStatusFeedbackPhrase", "trainingStatusKey"]);
      snap.trainingStatusText = findeText(status, ["trainingStatusFeedbackPhrase"]);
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
      pruefe("Trainingsstatus", status, [snap.trainingStatus, snap.acuteLoad, snap.loadRatio]);
    }

    // --- Training Readiness (Antwort ist eine LISTE) ---
    const readiness = await hole("Training Readiness", `/metrics-service/metrics/trainingreadiness/${date}`);
    const rEintrag = Array.isArray(readiness) ? readiness[0] : readiness;
    if (rEintrag) {
      snap.readinessScore = findeZahl(rEintrag, ["score"]);
      snap.readinessLevel = findeText(rEintrag, ["level"]);
      snap.readinessFeedback = findeText(rEintrag, ["feedbackLong", "feedbackShort"]);
      snap.recoveryTimeHours = findeZahl(rEintrag, ["recoveryTime"]);
      // recoveryTime kommt in Minuten — auf Stunden bringen, wenn es sonst absurd waere.
      if (snap.recoveryTimeHours != null && snap.recoveryTimeHours > 48) {
        snap.recoveryTimeHours = Math.round((snap.recoveryTimeHours / 60) * 10) / 10;
      }
      pruefe("Training Readiness", rEintrag, [snap.readinessScore, snap.readinessLevel, snap.recoveryTimeHours]);
    }

    // --- VO2max und Fitnessalter ---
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
    // chronologicalAge ist das KALENDERALTER und stand hier an erster Stelle —
    // findeZahl nimmt den ersten Treffer, also erschien im Kontext bei jedem
    // Athleten sein Geburtsjahr-Alter unter dem Etikett "Fitnessalter". Keine
    // Luecke, sondern eine falsche Tatsachenbehauptung an das Modell.
    if (fitness) {
      snap.fitnessAge = findeZahl(fitness, ["fitnessAge", "achievableFitnessAge"]);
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
      snap.lactateThresholdHr ??= findeZahl(lt, ["heartRate", "lactateThresholdHeartRate"]);
      // Garmin gibt die Schwellen-Geschwindigkeit in m/s; wir rechnen in min/km.
      const speed = findeZahl(lt, ["speed", "lactateThresholdSpeed"]);
      if (speed != null && speed > 0.5) snap.lactateThresholdPace = Math.round((1000 / speed / 60) * 100) / 100;
      pruefe("Laktatschwelle", lt, [snap.lactateThresholdHr, snap.lactateThresholdPace]);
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
        snap.averageStress = findeZahl(summary, ["averageStressLevel"]);
        const moderat = findeZahl(summary, ["moderateIntensityMinutes"]) ?? 0;
        const kraeftig = findeZahl(summary, ["vigorousIntensityMinutes"]) ?? 0;
        // Garmins eigene Zaehlweise: kraeftige Minuten zaehlen doppelt.
        if (moderat || kraeftig) snap.intensityMinutes = moderat + kraeftig * 2;
      }
    }

    // --- Atmung und Sauerstoffsaettigung ---
    const resp = await hole("Atemfrequenz", `/wellness-service/wellness/daily/respiration/${date}`);
    if (resp) snap.respirationAvg = findeZahl(resp, ["avgSleepRespirationValue", "avgWakingRespirationValue"]);
    const spo2 = await hole("Sauerstoffsaettigung", `/wellness-service/wellness/daily/spo2/${date}`);
    if (spo2) snap.spo2Avg = findeZahl(spo2, ["averageSpO2", "avgSleepSpO2"]);

    // --- Persoenliche Bestleistungen ---
    if (displayName) {
      const prs = await hole("Bestleistungen", `/personalrecord-service/personalrecord/prs/${displayName}`);
      if (Array.isArray(prs)) {
        for (const pr of prs) {
          // KEIN Rueckfall auf activityName: ohne echtes Typ-Label ist die
          // Einheit des Werts unbekannt (Sekunden / Meter / Watt), siehe
          // Kommentar am Feld personalRecords.
          const label = findeText(pr, ["typeLabel", "prTypeLabel", "recordTypeLabel"]);
          const wert = findeZahl(pr, ["value"]);
          if (label && wert != null && wert > 0 && wert < 100_000) snap.personalRecords[label] = wert;
        }
        pruefe("Bestleistungen", prs, [Object.keys(snap.personalRecords)[0] ?? null]);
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

/** Sekunden als "1:23:45" bzw. "23:45" — fuer Prognosen und Bestzeiten. */
export function formatDauer(sekunden: number | null): string | null {
  if (sekunden == null || !Number.isFinite(sekunden) || sekunden <= 0) return null;
  const s = Math.round(sekunden);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  const zwei = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${zwei(m)}:${zwei(rest)}` : `${m}:${zwei(rest)}`;
}

/**
 * Kompakte Textdarstellung fuer den Coach-Kontext. Bewusst knapp gehalten:
 * der Chat-Kontext wurde in Session 35 um 75 % gekuerzt, dieser Block darf das
 * nicht wieder aufblaehen. Es gehen nur Werte mit, die tatsaechlich vorliegen —
 * Zeilen wie "VO2max: nicht gesetzt" sagen dem Coach nichts.
 */
export function renderGarminSnapshot(
  snap: GarminSnapshot | null,
  opts: { ohneTageszaehler?: boolean; nurStabil?: boolean } = {},
): string {
  if (!snap) return "";
  const zeilen: string[] = [];

  const leistung: string[] = [];
  if (snap.vo2maxRunning != null) leistung.push(`VO2max Lauf ${snap.vo2maxRunning}`);
  if (snap.vo2maxCycling != null) leistung.push(`VO2max Rad ${snap.vo2maxCycling}`);
  if (snap.fitnessAge != null) leistung.push(`Fitnessalter ${snap.fitnessAge}`);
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
  if (prognose.length) zeilen.push(`- Garmin-Prognose: ${prognose.join(", ")}`);

  const schwellen: string[] = [];
  if (snap.lactateThresholdHr != null) schwellen.push(`Schwellenpuls ${snap.lactateThresholdHr} bpm`);
  if (snap.lactateThresholdPace != null) schwellen.push(`Schwellenpace ${snap.lactateThresholdPace.toFixed(2)} min/km`);
  if (snap.ftpWatts != null) schwellen.push(`FTP ${snap.ftpWatts} W`);
  if (schwellen.length) zeilen.push(`- ${schwellen.join(", ")}`);

  // Tageszaehler bewusst optional: Schritte und Body-Battery-nahe Werte
  // aendern sich im Minutentakt und wuerden im Chat-Kontext bei JEDER
  // Nachricht den kompletten Prompt-Cache entwerten (Byte-Prefix-Vergleich).
  const tag: string[] = [];
  if (snap.steps != null) tag.push(`${snap.steps} Schritte`);
  if (snap.intensityMinutes != null) tag.push(`${snap.intensityMinutes} Intensitaetsminuten`);
  if (snap.averageStress != null) tag.push(`Stress ${snap.averageStress}`);
  if (snap.respirationAvg != null) tag.push(`Atmung ${snap.respirationAvg}/min`);
  if (snap.spo2Avg != null) tag.push(`SpO2 ${snap.spo2Avg}%`);
  if (tag.length && !opts.ohneTageszaehler) zeilen.push(`- ${tag.join(", ")}`);

  if (!zeilen.length) return "";
  return `## Garmin-Kennzahlen (${snap.date})\n${zeilen.join("\n")}`;
}

// --- Sync-Anbindung -------------------------------------------------------

// Wie oft der volle Schnappschuss neu geholt wird. Bewusst NICHT bei jedem
// Sync-Tick: ein Durchlauf sind rund 14 Anfragen an Garmins inoffizielle API,
// deren Anti-Bot-Systeme in diesem Projekt schon zugeschlagen haben (Session
// 9). Die Werte dahinter (VO2max, Trainingsstatus, Readiness) rechnet Garmin
// ohnehin nur wenige Male pro Tag neu — 20 Minuten sind fuer den Coach so gut
// wie live, kosten aber einen Bruchteil der Anfragen.
const SNAPSHOT_MAX_ALTER_MS = 20 * 60 * 1000;

/**
 * Holt Garmins Trainingsanalyse fuer heute und legt sie ab. Laeuft bei jedem
 * Garmin-Sync mit (lib/garminConnect.ts), gedrosselt ueber das Alter des
 * letzten Eintrags. `force` umgeht die Drosselung — genutzt vom Live-Werkzeug
 * des Coachs, wenn der Athlet ausdruecklich nach dem aktuellen Stand fragt.
 */
export async function syncGarminSnapshot(userId: string, opts: { force?: boolean } = {}): Promise<GarminSnapshot | null> {
  const { getLatestGarminSnapshot, upsertGarminSnapshot, getAthleteProfile, updateAthleteProfile } = await import("./repo");
  const { todayIsoIn, zeitzoneOderZurich } = await import("./time");

  const profile = await getAthleteProfile(userId);
  const heute = todayIsoIn(zeitzoneOderZurich(profile.timezone));

  if (!opts.force) {
    const letzter = await getLatestGarminSnapshot(userId);
    if (letzter && letzter.date === heute && Date.now() - letzter.fetchedAt.getTime() < SNAPSHOT_MAX_ALTER_MS) {
      return letzter.payload as unknown as GarminSnapshot;
    }
  }

  const vorher = await getLatestGarminSnapshot(userId);
  const snap = await fetchGarminSnapshot(userId, heute);
  // Nur ablegen, wenn ueberhaupt etwas ankam — sonst ueberschriebe ein
  // gescheiterter Durchlauf einen guten Stand von vorhin mit lauter null.
  if (snap.erfolgreich.length === 0) return null;
  // Und auch ein TEILWEISE geglueckter Durchlauf darf nichts loeschen: die
  // Zeile wird pro Tag ersetzt, nicht ergaenzt. Liefert Garmin um 14 Uhr keine
  // Readiness mehr, die um 9 Uhr noch da war, stand danach null im Kontext —
  // und der Coach musste live nachfragen, obwohl der Wert am Morgen vorlag.
  const alt = vorher?.payload as unknown as GarminSnapshot | undefined;
  const zusammen = vorher?.date === heute && alt?.version === SNAPSHOT_VERSION
    ? verschmelze(alt, snap)
    : snap;
  await upsertGarminSnapshot(userId, heute, zusammen as unknown as Record<string, unknown>);

  await uebernehmeSchwellenwerte(userId, zusammen, profile.performanceSettings ?? {}, updateAthleteProfile);
  return zusammen;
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
    if (schluesselName === "date" || schluesselName === "version" || Array.isArray(altWert)) continue;
    if (schluesselName === "personalRecords") {
      const neuRec = neu.personalRecords ?? {};
      if (Object.keys(neuRec).length === 0 && altWert && Object.keys(altWert).length > 0) {
        ergebnis.personalRecords = altWert as Record<string, number>;
      }
      continue;
    }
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
async function uebernehmeSchwellenwerte(
  userId: string,
  snap: GarminSnapshot,
  aktuell: Record<string, unknown>,
  updateAthleteProfile: (userId: string, patch: Record<string, unknown>) => Promise<unknown>,
): Promise<void> {
  const neu: Record<string, unknown> = { ...aktuell };
  let geaendert = false;
  // Was Garmin bei der letzten Uebernahme geschrieben hat. Ohne diese Notiz
  // liesse sich "der Athlet hat den Wert selbst gesetzt" nicht von "wir haben
  // ihn irgendwann aus Garmin uebernommen" unterscheiden — und der Code
  // uebersprang deshalb JEDES belegte Feld. Folge: Garmin passt FTP und
  // Laktatschwelle laufend an, wir haben den erstbesten Wert eingefroren.
  const zuletztVonGarmin = (aktuell.__garmin as Record<string, number> | undefined) ?? {};
  const garminNeu: Record<string, number> = { ...zuletztVonGarmin };

  const setze = (feld: string, wert: number | null) => {
    if (wert == null || !Number.isFinite(wert) || wert <= 0) return;
    const jetzt = neu[feld];
    // Belegt UND nicht von uns aus Garmin uebernommen = der Athlet (oder der
    // Coach ueber update_performance_settings) hat ihn gesetzt. Der bleibt.
    if (jetzt != null && jetzt !== zuletztVonGarmin[feld]) {
      garminNeu[feld] = wert; // trotzdem mitschreiben, sonst waere der naechste Vergleich blind
      return;
    }
    garminNeu[feld] = wert;
    if (jetzt === wert) return;
    neu[feld] = wert;
    geaendert = true;
  };
  setze("ftpWatts", snap.ftpWatts);
  setze("lthrRun", snap.lactateThresholdHr);
  setze("thresholdPaceMinPerKm", snap.lactateThresholdPace);
  const merkeGeaendert = JSON.stringify(garminNeu) !== JSON.stringify(zuletztVonGarmin);
  if (geaendert || merkeGeaendert) {
    neu.__garmin = garminNeu;
    await updateAthleteProfile(userId, { performanceSettings: neu });
    if (geaendert) console.log(`syncGarminSnapshot: Schwellenwerte aus Garmin aktualisiert für User ${userId}.`);
  }
}

/**
 * Die Garmin-Werte, die sich im Lauf des Tages aendern — fuer den fluechtigen
 * <jetzt>-Block hinter allen Cache-Breakpoints. Bewusst einzeilig: er wird bei
 * JEDER Nachricht ungecacht abgerechnet.
 */
export function renderGarminAktuell(snap: GarminSnapshot | null): string {
  if (!snap) return "";
  const teile: string[] = [];
  if (snap.readinessScore != null) {
    teile.push(`Training Readiness ${snap.readinessScore}/100${snap.readinessLevel ? ` (${snap.readinessLevel})` : ""}`);
  }
  if (snap.recoveryTimeHours != null) teile.push(`Erholung noch ${snap.recoveryTimeHours} h`);
  if (snap.acuteLoad != null) teile.push(`akute Last ${Math.round(snap.acuteLoad)}`);
  if (snap.loadRatio != null) teile.push(`Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`);
  return teile.length ? `Laut Garmin gerade: ${teile.join(", ")}` : "";
}

