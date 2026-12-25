// Was beide Garmin-Wege beim Bauen eines Uhr-Trainings gemeinsam haben: der
// Herkunfts-Marker, die Pruefung eines Schritts und die Umrechnung der Pace.
//
// Der alte Weg (Passwort-Login, SDK) baut in lib/garminWorkouts.ts, der
// offizielle (Training API) in lib/uhr/garminTraining.ts. Dieselbe unbrauchbare
// Struktur soll auf beiden dieselbe Meldung geben.
//
// REINE FUNKTIONEN: kein Netz, keine Datenbank.
import type { WatchPlan, WatchSingleStep, WatchStep, WatchStepTarget } from "@/db/schema";
import { ablaufText } from "../planRender";
import { offenerSchrittText, type Verlust } from "./abbildung";
import { baueAufbau } from "./aufbau";

/**
 * Steht in der Beschreibung jedes Workouts, das WIR anlegen.
 *
 * Wirkt nicht rueckwirkend: die bereits vorhandenen Leichen tragen ihn nicht,
 * die brauchen weiter den ID-Abgleich. Ab jetzt Angelegtes ist dagegen auch
 * dann noch als unseres erkennbar, wenn seine ID bei uns verlorengeht.
 */
export const WORKOUT_MARKER = "Von deinem AI-Coach geplant.";

/**
 * Der Marker mit RUECKBEZUG auf die Planzeile.
 *
 * Schliesst das einzige Fenster, in dem ein Duplikat physisch entsteht und
 * kein try/catch mehr hilft: zwischen dem Anlegen und dem Zurueckschreiben
 * der ID liegen ein zweiter Garmin-Request und ein DB-Schreibvorgang. Reisst
 * Vercel die Function genau dort ab, existiert das Workout in Garmin, und
 * unsere Zeile weiss nichts davon — nach der reinen ID-Regel eine Leiche, in
 * Wahrheit das Training von morgen.
 *
 * Mit dem Rueckbezug ist es weiter zuordenbar: zeigt die ref auf eine
 * EXISTIERENDE Planzeile, gehoert das Workout dorthin, auch wenn die Zeile
 * seine ID (noch) nicht kennt.
 */
export function workoutMarker(plannedWorkoutId: string): string {
  return `${WORKOUT_MARKER} [ref:${plannedWorkoutId}]`;
}

/** Unsere eigene Grenze: ein laengerer Text koennte unterwegs abgeschnitten werden, und mit ihm der Marker am Ende. */
const MAX_BESCHREIBUNG = 900;

/**
 * Die Beschreibung des Trainings: der Ablauf, wie er auf /plan steht, darunter der
 * Marker. Bis zum 24.12.2026 stand dort nur der Marker — und Garmin Connect zeigt
 * die Schritte eines Trainings aus einer anderen App nicht immer an.
 *
 * `ohneAblauf` ist der zweite Versuch nach einer Ablehnung: am Text zum Lesen
 * soll kein Training scheitern. Sind die Schritte nur der Rahmen (Motocross),
 * steht der Text der Einheit da: er sagt, was darin zu tun ist.
 */
export function trainingsBeschreibung(plan: WatchPlan, plannedWorkoutId?: string, opts: { ohneAblauf?: boolean; text?: string } = {}): string {
  const marker = plannedWorkoutId ? workoutMarker(plannedWorkoutId) : WORKOUT_MARKER;
  const max = MAX_BESCHREIBUNG - marker.length - 2;
  const aufbau = opts.ohneAblauf ? null : baueAufbau(plan);
  if (!aufbau) return marker;
  const text = plan.nurRahmen ? opts.text?.trim() : null;
  const ablauf = !text ? ablaufText(aufbau, max) : text.length <= max ? text : `${text.slice(0, max - 4).replace(/\s+\S*$/, "")} ...`;
  return `${ablauf}\n\n${marker}`;
}

/** Liest die Planzeilen-ID aus der Beschreibung zurueck. */
export function markerRef(beschreibung: string | null | undefined): string | null {
  const treffer = beschreibung?.match(/\[ref:([0-9a-f-]{36})\]/i);
  return treffer ? treffer[1] : null;
}

/**
 * Garmins Pace-Ziele sind Geschwindigkeit (m/s), unsere sind Min/km
 * (verstaendlicher fuer den Coach). Ein schnelleres Tempo, also der kleinere
 * Min/km-Wert, ist die hoehere Geschwindigkeit: min und max tauschen.
 */
export function paceMinPerKmToMps(minPerKm: number): number {
  return 1000 / (minPerKm * 60);
}

/**
 * Ein brauchbares Ziel — oder undefined. Netz unter der Bereinigung
 * (lib/uhr/zielPlausibilitaet.ts): ein Ziel mit 0 oder NaN liess am 08.09.2026
 * einen ganzen Push an einem Aufwaerm-Schritt scheitern. Ein Schritt ohne Ziel
 * ist auf der Uhr immer noch der Schritt; ein gescheiterter Push ist gar nichts.
 */
export function brauchbaresZiel(target: WatchStepTarget | undefined): WatchStepTarget | undefined {
  if (!target) return undefined;
  if (Number(target.min) > 0 && Number(target.max) > 0) return target;
  console.warn(`brauchbaresZiel: ungueltiges Ziel ${JSON.stringify(target)} — Schritt geht ohne Ziel auf die Uhr.`);
  return undefined;
}

/**
 * Eigene Fehlerklasse, damit eine unbrauchbare Schritt-Struktur als
 * verstaendliche deutsche Meldung beim Athleten landet. Garmin verlangt je
 * Schritt GENAU EINE Angabe (Dauer oder Distanz) mit positivem Wert. Das
 * JSON-Schema (lib/watchStepSchema.ts) erzwingt das strukturell; diese Pruefung
 * faengt Altbestand ab.
 */
export class WatchPlanValidationError extends Error {}

function stepLabel(step: WatchSingleStep, position: string): string {
  const name = step.description?.trim();
  return name ? `"${name}" (${position})` : `${position} (${step.stepType})`;
}

export type SchrittMass = { sekunden: number } | { meter: number };

/** Das Mass eines Schritts. Wirft, wenn keines oder ein ungueltiges dasteht. */
export function schrittMass(step: WatchSingleStep, position: string): SchrittMass {
  const hasDuration = step.durationMinutes != null;
  const hasDistance = step.distanceMeters != null;
  if (!hasDuration && !hasDistance) {
    // Derselbe Text wie in der Abbildung (lib/uhr/abbildung.ts `unmoeglich`) —
    // eine Stelle, damit Vorschau und Push nicht zwei Meldungen haben.
    throw new WatchPlanValidationError(offenerSchrittText(step, position));
  }
  if (hasDuration && (!Number.isFinite(step.durationMinutes) || step.durationMinutes! <= 0)) {
    throw new WatchPlanValidationError(`Schritt ${stepLabel(step, position)} hat eine ungültige Dauer (${step.durationMinutes}).`);
  }
  if (hasDistance && (!Number.isFinite(step.distanceMeters) || step.distanceMeters! <= 0)) {
    throw new WatchPlanValidationError(`Schritt ${stepLabel(step, position)} hat eine ungültige Distanz (${step.distanceMeters}).`);
  }
  // Dauer gewinnt, wenn wider Erwarten beides gesetzt ist — ein leicht anders
  // begrenzter Schritt ist besser als ein gescheiterter Push. Mindestens eine
  // Sekunde: 0.004 Min wuerden sonst auf 0 gerundet und abgelehnt.
  return hasDuration ? { sekunden: Math.max(1, Math.round(step.durationMinutes! * 60)) } : { meter: step.distanceMeters! };
}

/** Wirft, wenn ein Wiederholungsblock keine Runden oder keine Schritte hat. */
export function pruefeBlock(step: Extract<WatchStep, { kind: "repeat" }>, position: string): void {
  if (!Number.isInteger(step.iterations) || step.iterations <= 0) {
    throw new WatchPlanValidationError(`Wiederholungsblock ${position} hat eine ungültige Anzahl Wiederholungen (${step.iterations}).`);
  }
  if (!Array.isArray(step.steps) || step.steps.length === 0) {
    throw new WatchPlanValidationError(`Wiederholungsblock ${position} enthält keine Schritte.`);
  }
}

/**
 * Der Zugang zur Uhr, so wie lib/garminWorkouts.ts ihn braucht. Zwei
 * Umsetzungen: das SDK des alten Wegs und die Training API. Alles, was ein
 * doppeltes Training verhindert (Reservierung, erst raeumen dann anlegen,
 * Waisen), steht EINMAL in garminWorkouts.ts und gilt fuer beide.
 */
export type UhrZugang = {
  /**
   * Die Nutzlast bauen. Wirft WatchPlanValidationError, bevor etwas an Garmin geht.
   * `katalog: false` oder `ziele: false` ist der zweite Versuch nach einer Ablehnung;
   * auf beiden Wegen faellt dann auch der Ablauf in der Beschreibung weg.
   * `text` ist der Text der Einheit, fuer die Beschreibung (trainingsBeschreibung).
   */
  baue(title: string, plan: WatchPlan, plannedWorkoutId: string, opts?: { katalog?: boolean; ziele?: boolean; text?: string }): Promise<unknown>;
  /** Das Workout anlegen; gibt Garmins Kennung zurueck. */
  anlegen(nutzlast: unknown): Promise<string>;
  /** Auf einen Kalendertag legen; gibt die Termin-Kennung zurueck, soweit Garmin sie nennt. */
  einplanen(workoutId: string, datum: string): Promise<string | null>;
  ausplanen(scheduleId: string): Promise<void>;
  loeschen(workoutId: string): Promise<void>;
  /** Was auf diesem Weg beim Uebersetzen verlorengeht. */
  verluste(plan: WatchPlan): Verlust[];
  /**
   * Was fehlt der Einheit im zweiten Versuch? null heisst: nichts, was der
   * Athlet wissen muss (der Ablauf in der Beschreibung ist nur zum Lesen da).
   */
  einfacher(plan: WatchPlan): Verlust | null;
  /**
   * Nehmen die Uhren dieses Athleten ein Training mit zwei Sportarten an
   * (lib/uhr/garminGeraete.ts)? Fehlt die Funktion, dann nicht: der alte Weg
   * kennt keines.
   */
  mehrsport?(plan: WatchPlan): Promise<boolean>;
  /**
   * Was Garmin unter dieser Kennung gespeichert hat, fuer den Vergleich nach dem Senden
   * (lib/uhr/zuruecklesen.ts). Der alte Weg kennt es nicht: dort bleibt es bei «gesendet».
   */
  lesen?(workoutId: string): Promise<unknown>;
  /** Die Trainings eines Tages, um alte Fassungen derselben Einheit zu finden. */
  amTag?(datum: string): Promise<{ workoutId: string; scheduleId: string; beschreibung: string | null }[]>;
};
