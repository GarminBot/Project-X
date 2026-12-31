// Das Garmin-Werkzeug des Coachs (get_live_garmin_data): Schema, Auswahl und
// die Kennzahlen der Uhr. Bewusst EIN Tool mit einer category statt vieler
// Einzel-Tools, wie auch die anderen Coach-Tools (siehe lib/coachTools.ts).
// Rein lesend, schreibt nichts — im Unterschied zu push_workout_to_watch und
// edit_planned_workouts.
//
// Garmin wird dabei nicht abgefragt. Es schickt neue Werte von selbst, deshalb
// ist das Gespeicherte der neueste Stand; alles ausser den Kennzahlen
// beantwortet lib/garminLesen.ts.

import type Anthropic from "@anthropic-ai/sdk";
import { mergeDuplicateActivities } from "./analyticsShaping";
import { formatBestleistung, formatDauer, rekordDisziplin, vo2maxLaufHinweis } from "./garminMetrics";
import { uhrTagKurz } from "./garminTag";
import { GARMIN_NEU_VERBINDEN, istOffiziell } from "./garminWeg";
import { todayIsoZurich } from "./time";
import { disziplinReihenfolge, hauptSportBucket, laufRadFolge, ordneNachDisziplin, type Disziplin } from "./sportreihe";
import { NUR_AUF_FRAGE } from "./uhrwerte";

export const LIVE_GARMIN_TOOL: Anthropic.Tool = {
  name: "get_live_garmin_data",
  // KURZ HALTEN. Diese Beschreibung geht bei jeder Nachricht mit, in der das
  // Werkzeug geladen ist — und seit dem 26.08. sind das ALLE Nachrichten,
  // samt dem vollen Schema. Sie ist Etikett fuer die Werkzeug-Auswahl, kein
  // Handbuch: was die einzelnen Kategorien liefern, steht im enum-Feld
  // darunter, und wann man sie nimmt, im Katalog (lib/werkzeugKatalog.ts).
  description:
    "Werte von Garmin lesen (nichts schreiben): VO2max, Schwellen, Schlaf, HRV, Ruhepuls, Stress, Blutdruck, Essen aus Garmin Connect, alle Messwerte einer Einheit (Schrittfrequenz, Bodenkontakt, Atmung, Leistung, Runden, Zonen, Verlauf), ältere Einheiten, was an einem Tag auf der Uhr liegt. Body Battery nur, wenn er danach fragt. Trainingsstatus, Readiness, Erholungszeit, Prognosen und Rekorde gibt Garmin nicht weiter.",
  input_schema: {
    type: "object",
    properties: {
      category: {
        type: "string",
        enum: [
          "training_status",
          "thresholds",
          "sleep",
          "hrv",
          "resting_heart_rate",
          "stress",
          "body_battery",
          "activity_zones",
          "activity_splits",
          "activity_stream",
          "activity_extra",
          "recent_activities",
          "day_detail",
          "progress",
          "history",
          "nutrition_log",
          "blood_pressure",
          "garmin_plan",
          "all",
        ],
        // Nur die Kategorien erklaeren, deren Name es NICHT schon sagt. Der
        // Rest (sleep, hrv, stress, ...) ist selbsterklaerend, und jede Zeile
        // hier geht bei jeder Nachricht mit.
        description:
          "training_status: VO2max und Fitnessalter. all: dazu Schwellen und Tageswerte. activity_zones: Minuten je Pulszone. activity_extra: ALLE Messwerte einer Einheit samt Vergleich mit ähnlich schnellen. activity_splits: jede Runde mit Tempo, Puls, Frequenz und Laufdynamik — Intervall-Soll-Ist. activity_stream: dieselben Werte im Verlauf der Einheit. progress: Umfang und Entwicklung dieser Werte über Wochen. day_detail: Tageswerte und Verlauf Stunde für Stunde. history: ältere Einheiten, blätternd. garmin_plan MIT date: was an dem Tag auf der Uhr steht, je Eintrag mit id und der Angabe, ob er zum Plan gehört oder eine Altlast ist — das ist die Kategorie für 'was liegt am Freitag' und fürs Aufräumen.",
      },
      date: { type: "string", description: "YYYY-MM-DD. Tageswert-Kategorien (Default heute), activity_* (die Einheit dieses Tages) und garmin_plan (dort Pflicht: welcher Tag im Uhr-Kalender)." },
      days: { type: "number", description: "Zeitraum: recent_activities (3, max 14), progress/blood_pressure (28, max 365). Bei resting_heart_rate den Verlauf statt eines Tageswerts." },
      activityId: { type: "number", description: "Aktivitäts-ID für activity_*. Ohne Angabe die letzte." },
      start: { type: "number", description: "Nur history: Blätter-Position, Schritte von 20 (Default 0 = neueste)." },
    },
    required: ["category"],
  },
};

export type LiveGarminToolInput = {
  category:
    | "training_status"
    | "thresholds"
    | "all"
    | "sleep"
    | "hrv"
    | "resting_heart_rate"
    | "stress"
    | "body_battery"
    | "activity_zones"
    | "activity_splits"
    | "activity_stream"
    | "activity_extra"
    | "recent_activities"
    | "day_detail"
    | "progress"
    | "history"
    | "nutrition_log"
    | "blood_pressure"
    | "garmin_plan";
  date?: string;
  days?: number;
  activityId?: number;
  start?: number;
};

const KENNZAHLEN: readonly LiveGarminToolInput["category"][] = ["training_status", "thresholds", "all"];

// Alle Datenbank-Zugriffe hier per `await import()`: das Repo darf nicht in den
// Importkreis der Werkzeuge (tests/werkzeugImportKreis.test.mjs).

/**
 * `urteil`: darf die Antwort enthalten, was Garmin selbst ueber seine Erholung und Form urteilt? Nur, wenn er
 * danach gefragt hat (R-142). Sonst zaehlt seine eigene Erholung, und die steht im Kontext.
 */
export async function executeLiveGarminTool(userId: string, input: LiveGarminToolInput, urteil = true): Promise<string> {
  if (!urteil && input.category === "body_battery") return NUR_AUF_FRAGE;
  const { getConnectionOhneToken } = await import("./repo");
  const conn = await getConnectionOhneToken(userId, "garmin");
  if (!conn) return "Garmin ist nicht verbunden. Verbinden geht unter Verbindungen.";
  // Eine Zeile aus der Zeit des Passwort-Logins: es kommt nichts Neues mehr an.
  // Ohne diesen Satz hiesse es "kommt von selbst", und er wartete vergebens.
  if (!istOffiziell(conn)) return `${GARMIN_NEU_VERBINDEN} Bis dahin kommt nichts Neues; was früher kam, steht im Kontext.`;
  try {
    if (KENNZAHLEN.includes(input.category)) return await kennzahlen(userId, input, urteil);
    return await (await import("./garminLesen")).liesGarmin(userId, input, urteil);
  } catch (err) {
    console.error(`executeLiveGarminTool: fehlgeschlagen für User ${userId} (${input.category}):`, err);
    return "Die Werte von Garmin lassen sich gerade nicht lesen. Versuch es später nochmal.";
  }
}

/**
 * Die Folge der Sportarten des Athleten (lib/sportreihe.ts) — dieselbe wie im
 * Kontext, damit das Werkzeug einem Radfahrer nicht wieder "VO2max Lauf"
 * zuerst nennt. Die Einheiten braucht es nur, wo die Stunden entscheiden
 * (Fitness ohne Zweitsportart); sonst reicht das Profil. Scheitert das Laden,
 * gilt die Vorgabe (Laufen zuerst) — das Werkzeug soll an einer Reihenfolge
 * nie scheitern.
 */
async function reihenfolgeFuer(userId: string): Promise<readonly Disziplin[]> {
  try {
    const repo = await import("./repo");
    const profil = await repo.getAthleteProfile(userId);
    const einheiten =
      hauptSportBucket(profil.sport, profil.secondarySports) === undefined
        ? mergeDuplicateActivities(await repo.getActivities(userId, 200), profil.sourcePriority)
        : undefined;
    return disziplinReihenfolge(profil.sport, { zweitsportarten: profil.secondarySports, einheiten, heute: todayIsoZurich() });
  } catch {
    return disziplinReihenfolge(null);
  }
}

/**
 * Die Kennzahlen der Uhr aus dem gespeicherten Schnappschuss: der neueste, oder
 * mit `date` der eines Tages.
 *
 * Trainingsstatus, Readiness, Prognosen und Rekorde stehen nur in Zeilen aus
 * der Zeit vor 2027, als sie noch abgefragt wurden. Wer nach einem
 * solchen Tag fragt, soll sie lesen koennen; neue kommen keine dazu.
 */
async function kennzahlen(userId: string, input: LiveGarminToolInput, urteil: boolean): Promise<string> {
  const nochNichts = "Dazu hat Garmin noch nichts geschickt. Neue Werte kommen von selbst, kurz nachdem die Uhr synchronisiert hat.";
  const snap = await (await import("./garminLesen")).gespeicherterSchnappschuss(userId, input.date);
  if (!snap) return nochNichts;

  const teile: string[] = [];
  const nimm = (bedingung: boolean, text: string | null) => {
    if (bedingung && text) teile.push(text);
  };
  const c = input.category;
  const alles = c === "all";
  // Dieselbe Folge wie im Kontext und auf /analytics (lib/sportreihe.ts).
  const reihenfolge = await reihenfolgeFuer(userId);
  const radZuerst = laufRadFolge(reihenfolge)[0] === "ride";
  const vo2 = [
    snap.vo2maxRunning != null && `VO2max Lauf ${snap.vo2maxRunning}${vo2maxLaufHinweis(snap) ? ` (${vo2maxLaufHinweis(snap)})` : ""}`,
    snap.vo2maxCycling != null && `VO2max Rad ${snap.vo2maxCycling}`,
  ];

  nimm(
    alles || c === "training_status",
    [
      urteil && snap.trainingStatus && `Trainingsstatus: ${snap.trainingStatus}`,
      ...(radZuerst ? vo2.reverse() : vo2),
      snap.fitnessAge != null && `Fitnessalter ${snap.fitnessAge}`,
      urteil && snap.acuteLoad != null && `akute Last ${Math.round(snap.acuteLoad)}`,
      urteil && snap.loadRatio != null && `Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`,
      snap.enduranceScore != null && `Endurance Score ${snap.enduranceScore}`,
      snap.hillScore != null && `Hill Score ${snap.hillScore}`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  nimm(
    urteil && alles,
    [
      snap.readinessScore != null && `Training Readiness ${snap.readinessScore}/100`,
      snap.readinessLevel && `Stufe ${snap.readinessLevel}`,
      snap.readinessFeedback && `Garmin sagt: ${snap.readinessFeedback}`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  const prognosen = ([
    ["5 km", snap.race5kSec],
    ["10 km", snap.race10kSec],
    ["Halbmarathon", snap.raceHalfSec],
    ["Marathon", snap.raceMarathonSec],
  ] as [string, number | null][])
    .map(([label, sek]) => {
      const t = formatDauer(sek);
      return t ? `${label} ${t}` : null;
    })
    .filter(Boolean);
  // Die Prognose gibt es nur fuers Laufen: wer Rad zuerst hat, liest sie nach
  // den Schwellen, sonst davor.
  const prognoseText = prognosen.length ? `Garmin-Prognose (Laufen): ${prognosen.join(", ")}` : null;
  if (!radZuerst) nimm(alles, prognoseText);

  // Garmins Laktatschwelle misst die Uhr beim Laufen — "Lauf" dabei, damit
  // das Modell sie nicht aufs Rad uebertraegt; wer Rad zuerst hat, liest die FTP vorn.
  const laufSchwellen = [
    snap.lactateThresholdHr != null && `Schwellenpuls Lauf ${snap.lactateThresholdHr} bpm`,
    snap.lactateThresholdPace != null && `Schwellenpace ${snap.lactateThresholdPace.toFixed(2)} min/km`,
  ];
  const radSchwellen = [snap.ftpWatts != null && `FTP ${snap.ftpWatts} W`];
  nimm(
    alles || c === "thresholds",
    (radZuerst ? [...radSchwellen, ...laufSchwellen] : [...laufSchwellen, ...radSchwellen]).filter(Boolean).join(", ") || null,
  );
  if (radZuerst) nimm(alles, prognoseText);

  // In der Folge der Sportarten (typeId 1-7 Lauf, 8-11 Rad), darin wie
  // geliefert. `?? []` faengt Schnappschuesse ab, die das Feld nicht haben.
  const prs = ordneNachDisziplin(snap.bestleistungen ?? [], rekordDisziplin, reihenfolge);
  nimm(alles && prs.length > 0, `Bestleistungen: ${prs.map(formatBestleistung).join(", ")}`);

  nimm(
    alles,
    [
      snap.steps != null && `${snap.steps} Schritte`,
      snap.intensityMinutes != null && `${snap.intensityMinutes} Intensitaetsminuten`,
      snap.averageStress != null && `Stress ${snap.averageStress}`,
      snap.respirationAvg != null && `Atmung ${snap.respirationAvg}/min`,
      snap.spo2Avg != null && `SpO2 ${snap.spo2Avg}%`,
      ...uhrTagKurz(snap.tag),
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  if (teile.length === 0) return nochNichts;
  // Sonst haelt der Coach das Fehlen fuer eine Luecke von heute.
  const alt = snap.trainingStatus != null || snap.readinessScore != null || prognosen.length > 0 || prs.length > 0;
  const ohne = !alt && c !== "thresholds" ? " | Trainingsstatus, Readiness, Prognosen und Bestleistungen gibt Garmin nicht weiter." : "";
  return `Garmin (${snap.date}): ${teile.join(" | ")}${ohne}`;
}
