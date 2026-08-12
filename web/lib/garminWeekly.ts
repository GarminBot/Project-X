// Der Wochenblock — Stufe 3 der Katalog-Einbindung.
//
// WAS HIER DRINSTECKT und warum es genau EINMAL PRO TAG laeuft: Das sind
// Werte, die sich langsam bewegen (Schuh-Kilometer, Gewichtstrend,
// Stress-Wochen) oder die man einmal taeglich abgleichen muss, um nicht blind
// zu planen (was steht sonst noch im Garmin-Kalender, laeuft dort ein
// eigener Trainingsplan, welche Ziele hat der Athlet nur in Garmin
// eingetragen). Sie taeglich zu holen bringt alles, sie alle 20 Minuten zu
// holen bringt nichts — kostet aber gegen Garmins INOFFIZIELLE Schnittstelle
// das Vielfache an Anfragen, deren Anti-Bot-System in diesem Projekt schon
// nach zwei schnellen Versuchen zugeschlagen hat (Session 9).
//
// ANZAHL ANFRAGEN pro Lauf: 14, wenn der Aufrufer Profil-Nummer und
// Anzeigename mitgibt (das tut lib/garminMetrics.ts — er hat beide aus
// derselben Antwort ohnehin schon), sonst 15. Siehe Zaehlung am Ende der
// Datei. Und das eben nur einmal taeglich, nicht pro Sync.
//
// DER AUFRUFER ENTSCHEIDET, OB FAELLIG: diese Datei liefert `geholtAm` mit,
// geprueft wird der Zeitstempel in lib/garminMetrics.ts. So bleibt die
// Drosselung an EINER Stelle statt verteilt. Deshalb wirft diese Funktion
// NIE — ein geworfener Fehler haette den Zeitstempel verschluckt und den
// Block bei jedem Sync erneut ausgeloest.
//
// TOLERANT GELESEN, nie per Schema validiert — dieselbe Lehre wie bei Schlaf
// und HRV (Session 16). Ein unerwarteter Feldname fuehrt zu "kein Wert", nie
// zu einem Fehler, und die tatsaechlichen Schluessel landen in der Diagnose.

import { GarminRateLimitError } from "garmin-connect-sdk";
import { garminRawGetAny, restoreGarminSession } from "./garminConnect";
import { beschreibeForm, istObj, sammleListe } from "./garminAntwort";
import { shiftIsoDate, todayIsoZurich } from "./time";

// --- Formen der einzelnen Bausteine ---------------------------------------

/** Ein Schuh oder Rad samt Laufleistung. */
export type GarminSchuh = {
  uuid?: string;
  name: string;
  /** Garmins Gattung, z.B. "shoes" oder "bike". */
  typ?: string;
  km?: number;
  stunden?: number;
  ausgemustert?: boolean;
};

export type GarminGewichtsPunkt = { datum: string; kg: number };
/** Garmins EIGENER Ruhepuls je Tag — nicht unsere Tagesminimum-Naeherung. */
export type GarminRuhepulsTag = { datum: string; bpm: number };
export type GarminSchrittTag = { datum: string; schritte: number };
export type GarminStressWoche = { bis: string; schnitt: number };

/** Ein Eintrag aus Garmins eigenem Kalender (Workout, Wettkampf, Plan-Tag). */
/**
 * Ein Eintrag aus Garmins Kalender.
 *
 * Die beiden IDs sind der Unterschied zwischen "ich sehe, dass da vier
 * Trainings stehen" und "ich kann die drei falschen loeschen". Sie lagen in
 * Garmins Antwort immer schon drin (SDK: calendarItemSchema fuehrt workoutId
 * und workoutScheduleId), der Parser hat sie nur weggeworfen — und damit war
 * der Loeschpfad von der Anzeige abgeschnitten.
 */
export type GarminKalenderEintrag = {
  datum: string;
  titel: string;
  sportart?: string;
  art?: string;
  /** Das Workout selbst — das, was workouts.delete() braucht. */
  workoutId?: string;
  /** Der Termin, an dem es haengt — was workouts.unschedule() braucht. */
  scheduleId?: string;
};

export type GarminWorkoutBestand = { id?: string; name: string; sportart?: string; geaendert?: string };
export type GarminZiel = { beschreibung: string; typ?: string; bis?: string };
export type GarminPlanEintrag = { id?: string; name: string; start?: string; ende?: string };
export type GarminGeraet = { name: string; zuletztGenutzt?: string; primaer?: boolean };

/**
 * Alles, was der Wochenblock liefert. Wird als Ganzes in den Tages-
 * Schnappschuss gelegt (garmin_metrics.payload.wochenblock) — keine eigene
 * Tabelle, keine eigene Spalte, keine Migration.
 */
export type GarminWochenblock = {
  /** Wann dieser Block geholt wurde (ISO-Zeitstempel). Steuert die Drosselung. */
  geholtAm: string;
  schuhe: GarminSchuh[];
  /**
   * Garmins eigener Ruhepuls ueber RUHEPULS_TAGE Tage — EINE Anfrage.
   *
   * Der Aufrufer (lib/garminMetrics.ts) schreibt die Reihe nach
   * health_metrics und heilt damit die Baseline: bisher stand dort fuer
   * genau EINEN Tag Garmins Wert und fuer alle anderen unsere 4-6 bpm zu
   * tiefe Naeherung. Deshalb hier und nicht taeglich pro Tag einzeln —
   * eine Reihe, eine Methode, eine Anfrage.
   */
  ruhepuls: GarminRuhepulsTag[];
  gewichtsTrend: GarminGewichtsPunkt[];
  schritte: GarminSchrittTag[];
  stressWochen: GarminStressWoche[];
  /** Was in Garmins Kalender steht — der blinde Fleck unserer Planung. */
  geplanteWorkouts: GarminKalenderEintrag[];
  /** Unser eigener Push-Bestand in Garmin, um Altlasten zu erkennen. */
  workoutBestand: GarminWorkoutBestand[];
  ziele: GarminZiel[];
  plaene: GarminPlanEintrag[];
  geraete: GarminGeraet[];
  erfolgreich: string[];
  fehlgeschlagen: string[];
  leer: string[];
};

// --- Grenzen ---------------------------------------------------------------

/** Wie viele Ausruestungsteile einzeln nach ihrem Kilometerstand gefragt werden. */
const MAX_GEAR_STATS = 3;
/** Rueckblick fuer Gewicht (RED-S-Warnzeichen braucht einen Trend, keinen Punkt). */
const GEWICHT_TAGE = 30;
/**
 * Rueckblick fuer Garmins eigenen Ruhepuls.
 *
 * Genau 60 Tage — nicht mehr, nicht weniger: das ist das Baseline-Fenster
 * von lib/analyticsReadiness.ts UND lib/overload.ts. Kuerzer heilt die
 * Baseline nicht vollstaendig, laenger ist Datenverkehr ohne Nutzen.
 */
const RUHEPULS_TAGE = 60;
/** Rueckblick fuer Schritte (Alltagsbelastung neben dem Training). */
const SCHRITTE_TAGE = 14;
/** Wie viele Wochen Stress-Mittelwerte. */
const STRESS_WOCHEN = 4;


function zahl(quelle: unknown, keys: string[], tiefe = 2): number | null {
  if (!istObj(quelle) || tiefe < 0) return null;
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim()) {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  for (const v of Object.values(quelle)) {
    if (istObj(v)) {
      const treffer = zahl(v, keys, tiefe - 1);
      if (treffer != null) return treffer;
    }
  }
  return null;
}

function text(quelle: unknown, keys: string[], tiefe = 2): string | null {
  if (!istObj(quelle) || tiefe < 0) return null;
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  for (const v of Object.values(quelle)) {
    if (istObj(v)) {
      const treffer = text(v, keys, tiefe - 1);
      if (treffer != null) return treffer;
    }
  }
  return null;
}

/** Zeitstempel in Millisekunden oder ISO-Text zu einem ISO-Datum. */
/**
 * Eine Garmin-Kennung als Zeichenkette. Garmin liefert IDs mal als Zahl, mal
 * als Zeichenkette (siehe SDK: numberOrString) — und weil unsere Spalten
 * garminWorkoutId/garminScheduleId Text sind, muss der Vergleich auf einer
 * Form stattfinden. Bewusst OHNE rekursive Suche: eine ID aus einem
 * verschachtelten Objekt zu ziehen, das zufaellig denselben Feldnamen traegt,
 * waere hier ein Loeschbefehl auf das falsche Objekt.
 */
function kennung(quelle: unknown, keys: string[]): string | undefined {
  if (!istObj(quelle)) return undefined;
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return String(v);
    if (typeof v === "string" && v.trim() && v.trim() !== "0") return v.trim();
  }
  return undefined;
}

function isoDatum(wert: unknown): string | null {
  if (typeof wert === "number" && Number.isFinite(wert) && wert > 0) {
    const d = new Date(wert);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  if (typeof wert === "string" && wert.trim()) {
    const roh = wert.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(roh)) return roh.slice(0, 10);
    const d = new Date(roh);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Garmin speichert Gewichte in GRAMM (75 kg = 75000) und Distanzen in METERN.
 * Beides sind haeufige Einheiten-Fallen; die Faustregel hier ist bewusst
 * grosszuegig, damit ein plausibler Kilogramm-Wert nie faelschlich geteilt
 * wird.
 *
 * EINE Stelle fuer das ganze Projekt: lib/garminMetrics.ts hatte dieselbe
 * Umrechnung noch einmal inline stehen, mit einem anderen Plausibilitaetsband
 * (20-400 statt 30-250). Zwei Baender fuer dieselbe Groesse sind genau die
 * Sorte Inkonsistenz, an der hier schon mehrere Einheiten-Fehler entstanden
 * sind — deshalb exportiert und dort importiert.
 *
 * Band 30-250 kg: darunter liegt kein Athlet, darueber kein Mensch. Enger als
 * das frueher verwendete 20-400, weil ein Wert ausserhalb dieses Bands
 * garantiert eine andere Einheit oder ein Waagen-Fehlwert ist.
 */
export function gewichtKgAusGarmin(wert: number | null): number | null {
  if (wert == null || wert <= 0) return null;
  const k = wert > 500 ? wert / 1000 : wert;
  return k >= 30 && k <= 250 ? Math.round(k * 10) / 10 : null;
}

const kg = gewichtKgAusGarmin;

/**
 * Laufleistung eines Ausruestungsteils aus METERN in Kilometer.
 *
 * OHNE HEURISTIK, und das ist der Punkt: hier stand vorher "ueber 5000 ist es
 * sicher Meter, darunter schon Kilometer". Damit wurde ein frisch
 * registrierter Schuh mit 3000 m (3 km) als 3000 KM gefuehrt — und riss
 * prompt die Warnschwelle von 600 km, samt Zeile im Coach-Kontext. Das
 * Fehlerband lag bei 0 bis 5 km, also genau bei neuen Schuhen.
 *
 * `totalDistance` aus gear/stats ist belegbar in Metern (dieselbe Einheit wie
 * ueberall sonst in Garmins Antworten). Die Heuristik war unnoetig und hat nur
 * geschadet. Obergrenze als Plausibilitaetsschutz: ueber 100'000 km hat kein
 * Ausruestungsteil, das ist dann eine andere Einheit oder ein Fehlwert.
 */
function km(wert: number | null): number | null {
  if (wert == null || wert < 0) return null;
  const k = Math.round(wert / 1000);
  return k <= 100_000 ? k : null;
}

/**
 * Wochenblock holen. Jede Abfrage einzeln gekapselt: faellt eine aus, fehlt
 * genau dieser Baustein, nie der ganze Block. Ein Rate-Limit bricht sofort ab
 * — der Block ist dann unvollstaendig, kommt aber am naechsten Tag wieder.
 *
 * `profileId` und `displayName` kommen idealerweise vom Aufrufer (der
 * Tages-Schnappschuss hat sie ohnehin schon geladen) — das spart eine
 * Anfrage. Fehlen sie, holt diese Funktion sie selbst.
 */
export async function fetchGarminWeekly(
  userId: string,
  opts: { profileId?: string | number | null; displayName?: string | null; sessionBereit?: boolean } = {},
): Promise<GarminWochenblock> {
  const block: GarminWochenblock = {
    geholtAm: new Date().toISOString(),
    schuhe: [],
    ruhepuls: [],
    gewichtsTrend: [],
    schritte: [],
    stressWochen: [],
    geplanteWorkouts: [],
    workoutBestand: [],
    ziele: [],
    plaene: [],
    geraete: [],
    erfolgreich: [],
    fehlgeschlagen: [],
    leer: [],
  };

  if (!opts.sessionBereit) {
    const restored = await restoreGarminSession(userId);
    if ("error" in restored) {
      block.fehlgeschlagen.push(restored.error);
      return block;
    }
  }

  async function hole(name: string, pfad: string, query?: Record<string, string>): Promise<unknown> {
    try {
      const daten = await garminRawGetAny(userId, pfad, query);
      if (daten == null) return null;
      if (Array.isArray(daten) ? daten.length === 0 : istObj(daten) && Object.keys(daten).length === 0) {
        block.leer.push(name);
        return null;
      }
      block.erfolgreich.push(name);
      return daten;
    } catch (err) {
      if (err instanceof GarminRateLimitError) throw err;
      block.fehlgeschlagen.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  const heute = todayIsoZurich();

  try {
    // Profil-Nummer und Anzeigename nur holen, wenn der Aufrufer sie nicht
    // schon hat. Beide stehen in DERSELBEN Antwort — lib/garminMetrics.ts
    // liest sie ohnehin und gibt sie mit, dann entfaellt diese Anfrage.
    let profilNummer = opts.profileId != null ? String(opts.profileId) : null;
    let displayName = opts.displayName?.trim() || null;
    if (!profilNummer || !displayName) {
      const prof = await hole("Profil", "/userprofile-service/socialProfile");
      if (!profilNummer) {
        const gefunden = zahl(prof, ["profileId", "userProfileId", "id"], 1);
        profilNummer = gefunden != null ? String(gefunden) : null;
      }
      displayName ??= text(prof, ["displayName"], 1);
    }

    // --- Ausruestung: Schuh-Kilometer, die haeufigste vermeidbare Verletzungsursache ---
    if (profilNummer) {
      const gear = await hole("Ausruestung", "/gear-service/gear/filterGear", { userProfilePk: profilNummer });
      const liste = Array.isArray(gear) ? gear : [];
      for (const eintrag of liste as unknown[]) {
        if (!istObj(eintrag)) continue;
        const name = text(eintrag, ["displayName", "customMakeModel", "gearMakeName", "gearModelName"], 1);
        if (!name) continue;
        const ausgemustert = eintrag.gearStatusName === "retired" || eintrag.dateEnd != null;
        block.schuhe.push({
          uuid: text(eintrag, ["uuid", "gearPk"], 1) ?? undefined,
          name,
          typ: text(eintrag, ["gearTypeName"], 1) ?? undefined,
          ausgemustert: ausgemustert || undefined,
        });
      }
      // Kilometerstand nur fuer die AKTIVEN Teile und nur fuer die ersten
      // paar: jedes ist eine eigene Anfrage. Ein Schrank voller ausgemusterter
      // Schuhe darf das Kontingent nicht auffressen.
      const aktive = block.schuhe.filter((s) => !s.ausgemustert && s.uuid).slice(0, MAX_GEAR_STATS);
      for (const schuh of aktive) {
        const stats = await hole(`Kilometerstand ${schuh.name}`, `/gear-service/gear/stats/${schuh.uuid}`);
        const meter = zahl(stats, ["totalDistance", "totalDistanceInMeters"], 2);
        const gefahren = km(meter);
        if (gefahren != null) schuh.km = gefahren;
        const sek = zahl(stats, ["totalActivityTime", "totalDuration"], 2);
        if (sek != null && sek > 0) schuh.stunden = Math.round(sek / 3600);
      }
    }

    // --- Garmins EIGENER Ruhepuls ueber 60 Tage, in EINER Anfrage ---
    //
    // Das ist die Heilung des belegten Messreihen-Bruchs (siehe
    // db/schema.ts, health_metrics.resting_hr_method): bisher trug immer nur
    // der HEUTIGE Tag Garmins Wert, jeder andere unsere Tagesminimum-
    // Naeherung. Die Z-Wert-Formel verglich damit zwei Definitionen
    // miteinander und schlug dauerhaft am Anschlag aus.
    //
    // metricId=60 ist WELLNESS_RESTING_HEART_RATE. Der Endpunkt ist
    // derselbe, den das Live-Werkzeug (lib/liveGarminTool.ts, Kategorie
    // resting_heart_rate mit `days`) schon nutzt — die Feldnamen sind aber
    // NIE gegen ein echtes Konto geprueft worden. Deshalb: parst nichts,
    // bleibt die Reihe leer, es wird NICHTS ueberschrieben, und die
    // tatsaechlichen Antwort-Schluessel landen in `leer`/`fehlgeschlagen`.
    // Lieber die alte Reihe als eine leere.
    if (displayName) {
      const roh = await hole("Ruhepuls-Reihe", `/userstats-service/wellness/daily/${displayName}`, {
        fromDate: shiftIsoDate(heute, -RUHEPULS_TAGE),
        untilDate: heute,
        metricId: "60",
      });
      // Garmin verschachtelt die Reihe je nach Konto unterschiedlich —
      // tolerant gesucht, nie fest angenommen. sammleListe steigt seit dem
      // Fix auch durch Objekt-Zwischenebenen ab (allMetrics.metricsMap.…),
      // deshalb geht die Rohantwort direkt hinein statt vorher von Hand
      // ausgepackt zu werden.
      for (const punkt of sammleListe(roh, [
        "WELLNESS_RESTING_HEART_RATE",
        "allMetrics",
        "metricsMap",
        "metrics",
        "values",
      ])) {
        const datum = isoDatum(punkt.calendarDate ?? punkt.date ?? punkt.summaryDate);
        const bpm = zahl(punkt, ["value", "restingHeartRate", "wellnessRestingHeartRate"], 2);
        // Plausibilitaetsband: ein menschlicher Ruhepuls liegt zwischen 25
        // (Ausdauer-Extremfall) und 120. Alles ausserhalb ist eine andere
        // Groesse, die zufaellig unter demselben Schluessel steht.
        if (datum && bpm != null && bpm >= 25 && bpm <= 120) {
          block.ruhepuls.push({ datum, bpm: Math.round(bpm) });
        }
      }
      block.ruhepuls.sort((a, b) => a.datum.localeCompare(b.datum));
      if (roh != null && block.ruhepuls.length === 0) {
        // Antwort da, aber nichts lesbar: genau der Fall, den `pruefe()` in
        // lib/garminMetrics.ts abdeckt — hier von Hand, weil `hole` nur
        // "leer" von "Fehler" unterscheidet.
        block.fehlgeschlagen.push(
          `Ruhepuls-Reihe: Antwort ohne lesbares Feld — Schluessel: ${beschreibeForm(roh)}`,
        );
      }
    }

    // --- Gewichtstrend: ein stetiger Rueckgang in einer harten Phase ist ein
    // RED-S-Warnzeichen, kein Erfolg. Braucht deshalb einen Verlauf. ---
    const gewicht = await hole(
      "Gewichtstrend",
      `/weight-service/weight/range/${shiftIsoDate(heute, -GEWICHT_TAGE)}/${heute}`,
      { includeAll: "true" },
    );
    for (const eintrag of sammleListe(gewicht, ["dailyWeightSummaries", "dateWeightList", "allWeightMetrics"])) {
      const datum = isoDatum(eintrag.calendarDate ?? eintrag.date ?? eintrag.summaryDate);
      const wert = kg(zahl(eintrag, ["weight", "latestWeight", "averageWeight"], 2));
      if (datum && wert != null) block.gewichtsTrend.push({ datum, kg: wert });
    }
    block.gewichtsTrend.sort((a, b) => a.datum.localeCompare(b.datum));

    // --- Schritte: wer am Ruhetag 18'000 Schritte laeuft, ruht nicht wirklich ---
    const schritte = await hole(
      "Schritte",
      `/usersummary-service/stats/steps/daily/${shiftIsoDate(heute, -SCHRITTE_TAGE)}/${heute}`,
    );
    for (const eintrag of sammleListe(schritte, ["values", "statisticsValues"])) {
      const datum = isoDatum(eintrag.calendarDate ?? eintrag.date);
      const anzahl = zahl(eintrag, ["totalSteps", "steps"], 2);
      if (datum && anzahl != null && anzahl >= 0) block.schritte.push({ datum, schritte: Math.round(anzahl) });
    }
    block.schritte.sort((a, b) => a.datum.localeCompare(b.datum));

    // --- Stress ueber Wochen: zeigt Belastung, die NEBEN dem Sport liegt ---
    const stress = await hole("Stress-Wochen", `/usersummary-service/stats/stress/weekly/${heute}/${STRESS_WOCHEN}`);
    for (const eintrag of sammleListe(stress, ["values", "statisticsValues"])) {
      const bis = isoDatum(eintrag.calendarDate ?? eintrag.endDate ?? eintrag.date);
      const schnitt = zahl(eintrag, ["overallStressLevel", "averageStressLevel", "value"], 2);
      if (bis && schnitt != null && schnitt >= 0) block.stressWochen.push({ bis, schnitt: Math.round(schnitt) });
    }
    block.stressWochen.sort((a, b) => a.bis.localeCompare(b.bis));

    // --- Garmins Kalender: unser Coach plant bisher, ohne zu wissen, was auf
    // der Uhr sonst noch steht. ACHTUNG, der Monat ist NULLBASIERT (Januar = 0). ---
    const jetzt = new Date(`${heute}T12:00:00.000Z`);
    const kalender = await hole(
      "Garmin-Kalender",
      `/calendar-service/year/${jetzt.getUTCFullYear()}/month/${jetzt.getUTCMonth()}`,
    );
    for (const eintrag of sammleListe(kalender, ["calendarItems", "items"])) {
      const datum = isoDatum(eintrag.date ?? eintrag.calendarDate ?? eintrag.scheduledDate);
      const titel = text(eintrag, ["title", "workoutName", "trainingPlanName"], 1);
      if (!datum || !titel) continue;
      const art = text(eintrag, ["itemType"], 1) ?? undefined;
      // Die IDs NUR bei einem geplanten Workout lesen. Bei itemType
      // "activity" waere `id` die Aktivitaets-ID einer bereits gelaufenen
      // Einheit — sie als Workout-ID zu fuehren hiesse, dass ein Loeschversuch
      // auf eine AUFZEICHNUNG zielt statt auf einen Plan-Eintrag.
      const istWorkout = art === "workout";
      block.geplanteWorkouts.push({
        datum,
        titel,
        sportart: text(eintrag, ["sportTypeKey", "activityTypeKey", "sportType"], 1) ?? undefined,
        art,
        workoutId: istWorkout ? kennung(eintrag, ["workoutId"]) : undefined,
        // KEIN Rueckfall auf `id`: das ist die Kennung des Kalender-EINTRAGS
        // und nicht zwingend die Termin-ID. Ein unschedule auf die falsche
        // Zahl nimmt einen FREMDEN Termin aus dem Kalender. Fehlt das Feld,
        // bleibt der Eintrag sichtbar, aber unantastbar — der sichere Ausgang.
        scheduleId: istWorkout ? kennung(eintrag, ["workoutScheduleId"]) : undefined,
      });
    }
    block.geplanteWorkouts.sort((a, b) => a.datum.localeCompare(b.datum));

    // --- Unser eigener Push-Bestand: ohne Leseabgleich bleiben alte, von uns
    // erzeugte Workouts in Garmin liegen, ohne dass wir es merken. ---
    const workouts = await hole("Workout-Bestand", "/workout-service/workouts", { start: "0", limit: "40" });
    for (const eintrag of sammleListe(workouts, ["workouts", "workoutList"])) {
      const name = text(eintrag, ["workoutName", "name"], 1);
      if (!name) continue;
      const id = zahl(eintrag, ["workoutId"], 1);
      block.workoutBestand.push({
        id: id != null ? String(id) : undefined,
        name,
        sportart: text(eintrag, ["sportTypeKey"], 2) ?? undefined,
        geaendert: isoDatum(eintrag.updateDate ?? eintrag.updatedDate) ?? undefined,
      });
    }

    // --- Ziele, die nur in Garmin stehen: ohne sie kommt bei uns kein
    // Wettkampf an — und damit auch kein Tapering. ---
    const ziele = await hole("Garmin-Ziele", "/goal-service/goal/goals", {
      status: "active",
      start: "1",
      limit: "20",
      sortOrder: "asc",
    });
    for (const eintrag of sammleListe(ziele, ["goals", "goalList"])) {
      const beschreibung =
        text(eintrag, ["goalName", "description", "goalTypeKey"], 1) ?? text(eintrag, ["goalType"], 2);
      if (!beschreibung) continue;
      block.ziele.push({
        beschreibung,
        typ: text(eintrag, ["goalTypeKey", "goalType"], 2) ?? undefined,
        bis: isoDatum(eintrag.endDate ?? eintrag.targetDate) ?? undefined,
      });
    }

    // --- Ein parallel laufender Garmin-Plan gibt dem Athleten zwei Meinungen
    // zum selben Tag. Das muss der Coach wenigstens WISSEN. ---
    const plaene = await hole("Garmin-Trainingsplaene", "/trainingplan-service/trainingplan/plans");
    for (const eintrag of sammleListe(plaene, ["trainingPlanList", "plans"])) {
      const name = text(eintrag, ["trainingPlanName", "name", "planName"], 1);
      if (!name) continue;
      const id = zahl(eintrag, ["trainingPlanId", "planId"], 1);
      block.plaene.push({
        id: id != null ? String(id) : undefined,
        name,
        start: isoDatum(eintrag.startDate) ?? undefined,
        ende: isoDatum(eintrag.endDate) ?? undefined,
      });
    }

    // --- Geraete: loest ein echtes Diagnoseproblem. Heute laesst sich
    // "die Uhr misst das gar nicht" nicht von "der Abruf ist fehlgeschlagen"
    // unterscheiden — daran haben sich hier mehrere Fehlersuchen aufgehalten. ---
    const geraete = await hole("Geraete", "/device-service/deviceregistration/devices");
    const zuletzt = await hole("Zuletzt genutztes Geraet", "/device-service/deviceservice/mylastused");
    const zuletztId = zahl(zuletzt, ["userDeviceId", "deviceId"], 2);
    for (const eintrag of sammleListe(geraete, [])) {
      const name = text(eintrag, ["displayName", "productDisplayName", "deviceTypePk"], 1);
      if (!name) continue;
      const id = zahl(eintrag, ["userDeviceId", "deviceId"], 1);
      block.geraete.push({
        name,
        zuletztGenutzt: isoDatum(eintrag.lastUsedDeviceUploadTime ?? eintrag.lastUploadDate) ?? undefined,
        primaer: zuletztId != null && id === zuletztId ? true : undefined,
      });
    }
  } catch (err) {
    // ALLES fangen, nicht nur das Rate-Limit.
    //
    // Vorher wurde jeder andere Fehler (z.B. ein TypeError in einer der
    // Parse-Schleifen, die ausserhalb von `hole` laufen) weitergeworfen. Der
    // Aufrufer fing ihn zwar ab, aber `wochenblock` blieb dadurch leer — und
    // weil genau daran die Faelligkeit haengt, lief der Block danach bei JEDEM
    // 20-Minuten-Sync erneut. Also exakt der Zustand, den der Kommentar dort
    // ausschliessen wollte.
    //
    // Jetzt kommt der Block IMMER mit `geholtAm` zurueck, auch leer. Das ist
    // die bewusste Entscheidung fuer die sichere Richtung: ein Fehltag kostet
    // uns Anzeige (Schuh-Kilometer, Gewichtstrend), ein Dauerlauf gegen eine
    // inoffizielle Schnittstelle kostet das Konto.
    //
    // DAS GILT AUCH FUERS RATE-LIMIT — und das ist bewusst anders als in
    // lib/garminActivityDetail.ts, wo eine Einheit nach einem Rate-Limit
    // regulaer wieder drankommt. Der Unterschied: dort geht es um EINE Einheit
    // von vielen, hier um einen Block, der ohnehin nur einmal taeglich laeuft.
    // Nach einem Rate-Limit noch einmal nachzufassen waere genau das falsche
    // Signal an ein System, das gerade gebremst hat.
    const meldung = err instanceof GarminRateLimitError
      ? "Garmin-Rate-Limit erreicht — Wochenblock unvollstaendig, naechster Versuch morgen."
      : `Wochenblock abgebrochen: ${err instanceof Error ? err.message : String(err)}`;
    block.fehlgeschlagen.push(meldung);
  }

  return block;
}

/** Ab wann ein Laufschuh als abgelaufen gilt. Bewusst konservativ. */
export const SCHUH_WARNSCHWELLE_KM = 600;

/**
 * Ist dieses Ausruestungsteil ein SCHUH?
 *
 * `block.schuhe` enthaelt alles, was Garmin unter Ausruestung fuehrt — also
 * auch Raeder. Der Gerätetyp wurde zwar gelesen, aber nie benutzt: ein Rad mit
 * 8'000 km erzeugte damit die Meldung "Schuhwechsel faellig: Canyon 8000 km",
 * mit der Begruendung, ab 600 km steige das Verletzungsrisiko. Die 600-km-
 * Regel gilt fuer die Daempfung eines Laufschuhs und fuer sonst nichts.
 *
 * Fehlt der Typ ganz, gilt das Teil NICHT als Schuh — lieber eine Warnung zu
 * wenig als eine falsche.
 */
export function istSchuh(teil: GarminSchuh): boolean {
  const t = (teil.typ ?? "").toLowerCase();
  return t.includes("shoe") || t.includes("schuh");
}

/**
 * Die EINZIGE Zeile aus dem Wochenblock, die es in den Chat-Kontext schafft:
 * eine Warnung, wenn ein aktiver Schuh die Schwelle reisst. Eine Dauerzeile
 * mit allen Kilometerstaenden waere den Token-Preis nicht wert — sie ginge bei
 * jeder Nachricht mit und saegt am Ergebnis der Kontext-Kuerzung.
 */
export function renderSchuhWarnung(block: GarminWochenblock | null | undefined): string {
  const faellig = (block?.schuhe ?? []).filter(
    (s) => !s.ausgemustert && istSchuh(s) && s.km != null && s.km >= SCHUH_WARNSCHWELLE_KM,
  );
  if (!faellig.length) return "";
  const teile = faellig.slice(0, 3).map((s) => `${s.name} ${s.km} km`);
  return `- Schuhwechsel faellig: ${teile.join(", ")} (ab ${SCHUH_WARNSCHWELLE_KM} km steigt das Verletzungsrisiko)`;
}

// --- ANFRAGEN-BUDGET dieses Moduls, einmal pro Tag ------------------------
//  1  Profil — entfaellt in der Praxis: lib/garminMetrics.ts gibt profileId
//     UND displayName mit
//  1  Ausruestungsliste
//  3  Kilometerstand je aktivem Teil (MAX_GEAR_STATS)
//  1  Ruhepuls-Reihe (60 Tage in EINER Anfrage) — heilt die Baseline
//  1  Gewichtstrend (30 Tage in EINER Anfrage)
//  1  Schritte (14 Tage in EINER Anfrage)
//  1  Stress-Wochen
//  1  Garmin-Kalender (laufender Monat)
//  1  Workout-Bestand
//  1  Garmin-Ziele
//  1  Trainingsplaene
//  1  Geraete
//  1  Zuletzt genutztes Geraet
// ------------------------------------------------------------------------
//  14 im Regelfall (Profil-Nummer und Anzeigename kommen vom Aufrufer),
//  15 ohne sie.
