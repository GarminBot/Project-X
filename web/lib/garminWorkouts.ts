// Pusht einzelne Plan-Tage als strukturierte Workouts auf die Garmin-Uhr.
//
// ZWEI WEGE, EIN ABLAUF (22.12.2026). Welcher gilt, sagt lib/garminWeg.ts:
//   offiziell  die Training API des Developer Program (lib/garminTraining.ts)
//   passwort   der alte Login ueber garmin-connect-sdk (lib/garminConnect.ts,
//              dort auch der Sicherheits-Trade-off)
// Beide stecken hinter `UhrZugang` (lib/uhr/garminGemeinsam.ts). Alles, was ein
// doppeltes oder verlorenes Training verhindert — Reservierung, erst raeumen
// dann anlegen, Waisen —, steht hier und gilt fuer beide.
//
// Jeder Fehler landet als Klartext an der Einheit statt still zu verschwinden.
// Die Zielwerte (Puls, Watt, Pace) kommen aus den Leistungsschwellen, die der
// Coach bereits kennt (siehe lib/coach.ts "## Aktuelle Leistungsschwellen").

import {
  GarminRateLimitError,
  GarminRequestError,
  buildWorkoutPayload,
  type CreateWorkoutInput,
  type WorkoutCreateRequest,
  type WorkoutExecutableStepInput,
  type WorkoutStepInput,
  type WorkoutStepTarget,
} from "garmin-connect-sdk";
import type { GarminConnectSDK } from "garmin-connect-sdk";
import type { WatchPlan, WatchSingleStep, WatchSport, WatchStep, WatchStepTarget } from "@/db/schema";
import { isSdkNativeSport, resolveGarminSportType } from "./garminSportTypes";
import { bereichereKraftPayload, istKraftFamilie, kraftVerluste } from "./uhr/garminKraft";
import { GarminApiFehler } from "./garmin";
import { restoreGarminSession } from "./garminConnect";
import { garminFehlerText, oeffneTrainingApi } from "./garminTraining";
import { istOffiziell } from "./garminWeg";
import {
  beanspruchePush,
  entferneWatchWaisen,
  ergaenzeWatchWaisen,
  getAthleteProfile,
  getConnectionOhneToken,
  getGepushteUhrZeilen,
  getPlannedWorkouts,
  gibPushFrei,
  haltUhrStandFest,
  hatGarminVerbindung,
  saveWatchPlan,
  setzeUhrFehlschlaegeZurueck,
  type UhrReservierung,
  merkeUhrAbweichung,
  uhrWirdErsetzt,
  updateWatchPushResult,
  vergissUhrTraining,
  WATCH_PUSH_MAX_VERSUCHE,
} from "./repo";
import { shiftIsoDate, todayIsoIn, todayIsoZurich, zeitzoneOderZurich } from "./time";
import { genauBisAm } from "./planFenster";
import { bildeAb, type Schwellen, type Verlust } from "./uhr/abbildung";
import { GARMIN } from "./uhr/faehigkeiten";
import { istKoppel } from "./uhr/koppel";
import {
  brauchbaresZiel,
  gehoertZurZeile,
  paceMinPerKmToMps,
  pruefeBlock,
  schrittMass,
  trainingsBeschreibung,
  type UhrZugang,
} from "./uhr/garminGemeinsam";
import { blockNotiz, schrittNotiz } from "./uhr/schrittText";
import { beschaffeStruktur, gleicherPlan, renntagStruktur, schwellenLage, vorgabeFuer, type SchwellenLage } from "./uhr/struktur";
import { abweichungsText, vergleicheUhr } from "./uhr/zuruecklesen";
import { uhrNachbesserungNoetig } from "./uhr/strukturPruefung";
import { merkeUhrFehlschlag } from "./uhr/pushAufgegeben";
import { ensureWatchPlan, neuerAblauf } from "./watchStepGen";

// Die Tests lesen den Marker von hier.
export { gehoertZurZeile, istVonUns, workoutMarker } from "./uhr/garminGemeinsam";

function buildWorkoutTarget(roh: WatchStepTarget | undefined): WorkoutStepTarget {
  const target = brauchbaresZiel(roh);
  if (!target) return { type: "no_target" };
  if (target.type === "power") return { type: "power", min: target.min, max: target.max };
  if (target.type === "heart_rate") return { type: "heart_rate", min: target.min, max: target.max };
  return {
    type: "pace",
    minMetersPerSecond: paceMinPerKmToMps(target.max),
    maxMetersPerSecond: paceMinPerKmToMps(target.min),
  };
}

function buildExecutableStep(step: WatchSingleStep, position: string, sport: WatchSport, imBlock: boolean): WorkoutExecutableStepInput {
  const mass = schrittMass(step, position);
  const notiz = schrittNotiz(step, sport, imBlock);
  return {
    type: step.stepType,
    // Auf der Uhr sichtbarer Schritt-Name — bei Kraft-Schritten die Übung
    // ("Plank"), bei Laufschritten optionale Anweisung. Nativ vom SDK
    // unterstützt (WorkoutExecutableStepInput.description).
    ...(notiz ? { description: notiz } : {}),
    ...("sekunden" in mass ? { durationSeconds: mass.sekunden } : { distanceMeters: mass.meter }),
    target: buildWorkoutTarget(step.target),
  };
}

function buildWorkoutStep(step: WatchStep, position: string, sport: WatchSport): WorkoutStepInput {
  if (step.kind === "repeat") {
    pruefeBlock(step, position);
    const notiz = blockNotiz(step.description);
    return {
      type: "repeat",
      ...(notiz ? { description: notiz } : {}),
      iterations: step.iterations,
      steps: step.steps.map((child, i) => buildExecutableStep(child, `${position}.${i + 1}`, sport, true)),
    };
  }
  return buildExecutableStep(step, position, sport, false);
}

// Best-effort Gesamtdauer für estimatedDurationSeconds — nur zeitbasierte
// Schritte fliessen ein (distanzbasierte Schritte wie "100m Steigerungen"
// haben keine feste Dauer), Garmin zeigt trotzdem die exakte Struktur an.
function estimateDurationSeconds(steps: WatchStep[]): number {
  let total = 0;
  for (const step of steps) {
    if (step.kind === "repeat") {
      const perIteration = step.steps.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);
      total += perIteration * step.iterations;
    } else {
      total += step.durationMinutes ?? 0;
    }
  }
  return Math.round(total * 60);
}

// Alles ausser running/cycling/swimming läuft NICHT über die typisierte
// SDK-Sportarten-Liste (SPORT_TYPES in dist/index.js kennt nur diese drei).
// Garmins Workout-API kennt aber deutlich mehr Sportarten, und
// workouts.create() akzeptiert laut SDK-Typen explizit auch ein rohes
// Garmin-Payload (WorkoutCreateRequest = CreateWorkoutInput |
// GarminWorkoutPayload). Also: die exportierte buildWorkoutPayload()-Hilfe
// baut die komplette Schritt-Struktur (mit einem Platzhalter-Sport), danach
// tauschen wir nur den sportType gegen den echten aus — aufgelöst über
// Garmins EIGENE Sportartenliste, siehe lib/garminSportTypes.ts.

// Exportiert (statt modulprivat), damit das erzeugte Payload — v.a. der
// Roh-Payload-Pfad — ohne echtes Garmin-Konto unit-prüfbar ist.
export async function buildCreateWorkoutInput(
  sdk: GarminConnectSDK,
  title: string,
  plan: WatchPlan,
  /** Planzeile, zu der das Workout gehoert — landet als Rueckbezug im Marker. */
  plannedWorkoutId: string,
  opts?: {
    /**
     * Kraft: Garmins Uebungskatalog anwenden (Vorgabe) — Uebung je Schritt,
     * Wiederholungen statt Zeit, Pausen als "rest" (lib/uhr/garminKraft.ts).
     * false ist der Rueckfall, wenn Garmin die angereicherte Nutzlast
     * abgelehnt hat: dann gehen die Schritte wie bis zum 23.09.2026 als
     * Zeitschritte mit Notiz.
     */
    katalog?: boolean;
    /** Ebenfalls nur im zweiten Versuch false. Die Ziele bleiben auf diesem Weg, der Ablauf in der Beschreibung faellt weg. */
    ziele?: boolean;
    /** Der Text der Einheit, fuer die Beschreibung (trainingsBeschreibung). */
    text?: string;
  },
): Promise<WorkoutCreateRequest> {
  const estimatedDurationSeconds = estimateDurationSeconds(plan.steps);
  const typedInput: CreateWorkoutInput = {
    name: title.slice(0, 80),
    // Herkunfts-Marker. Garmin hat kein Feld, das verraet, wer ein Workout
    // erzeugt hat — aus seiner Sicht ist unser Push nicht von einem
    // unterscheidbar, das der Athlet selbst in der App angelegt hat
    // (ownerId ist in beiden Faellen er). Ohne Marker bleibt beim Aufraeumen
    // nur der Abgleich ueber die IDs, und der versagt genau bei den Leichen,
    // deren ID wir verloren haben. Die Beschreibung kommt bei jeder
    // Kalender-Abfrage kostenlos mit (SDK: workoutSummarySchema.description).
    // Davor steht der Ablauf zum Lesen.
    description: trainingsBeschreibung(plan, plannedWorkoutId, { ohneAblauf: opts?.katalog === false || opts?.ziele === false, text: opts?.text }),
    // Für Nicht-SDK-Sportarten ist "running" nur ein Platzhalter, damit
    // buildWorkoutPayload die Schritt-Struktur baut — der sportType wird
    // direkt danach ersetzt, bevor irgendetwas an Garmin geht.
    sport: isSdkNativeSport(plan.sport) ? plan.sport : "running",
    steps: plan.steps.map((step, i) => buildWorkoutStep(step, `Schritt ${i + 1}`, plan.sport)),
    ...(estimatedDurationSeconds > 0 ? { estimatedDurationSeconds } : {}),
  };
  if (isSdkNativeSport(plan.sport)) return typedInput;

  const sportType = await resolveGarminSportType(sdk, plan.sport);
  const payload = buildWorkoutPayload(typedInput);
  const segments = payload.workoutSegments as { sportType: unknown }[] | undefined;
  const roh = {
    ...payload,
    sportType,
    ...(Array.isArray(segments) ? { workoutSegments: segments.map((seg) => ({ ...seg, sportType })) } : {}),
  };
  // Kraft (auch HIIT und Cardio): so, wie Garmin selbst ein Kraft-Workout
  // beschreibt — Uebung aus dem Katalog, Wiederholungen statt Countdown,
  // Satzpause als "rest". Bis zum 23.09.2026 stand auf der Uhr "Interval 2:00"
  // fuer "Kniebeuge 4 Wdh.".
  return istKraftFamilie(plan.sport) && opts?.katalog !== false ? bereichereKraftPayload(roh, plan) : roh;
}

/**
 * Lehnt Garmin die NUTZLAST ab (400/422)? Kein Rate-Limit, keine abgelaufene
 * Sitzung, kein Serverfehler — die haben eigene Klassen bzw. Statuscodes und
 * werden nicht durch ein anderes Payload besser.
 */
function istAblehnung(err: unknown): boolean {
  if (err instanceof GarminApiFehler) return err.status === 400 || err.status === 422;
  return err instanceof GarminRequestError && !(err instanceof GarminRateLimitError) && (err.statusCode === 400 || err.statusCode === 422);
}

/** Bittet Garmin um eine Pause? Dann hilft kein weiterer Versuch in diesem Lauf. */
function istRatenlimit(err: unknown): boolean {
  return err instanceof GarminRateLimitError || (err instanceof GarminApiFehler && err.status === 429);
}

function watchErrorMessage(err: unknown): string {
  if (err instanceof GarminApiFehler) return garminFehlerText(err);
  if (err instanceof GarminRateLimitError) {
    return "Garmin hat zu viele Anfragen kurz hintereinander blockiert — bitte später erneut versuchen.";
  }
  return err instanceof Error ? err.message : "Unbekannter Fehler beim Watch-Push.";
}

/** Der alte Weg: das SDK hinter derselben Schnittstelle wie die Training API. */
function sdkZugang(sdk: GarminConnectSDK): UhrZugang {
  return {
    baue: (title, plan, id, opts) => buildCreateWorkoutInput(sdk, title, plan, id, opts),
    anlegen: async (nutzlast) => String((await sdk.workouts.create(nutzlast as WorkoutCreateRequest)).workoutId),
    einplanen: async (workoutId, datum) => {
      const termin = await sdk.workouts.schedule({ workoutId, date: datum });
      return termin.workoutScheduleId != null ? String(termin.workoutScheduleId) : null;
    },
    ausplanen: async (id) => void (await sdk.workouts.unschedule(id)),
    loeschen: async (id) => void (await sdk.workouts.delete(id)),
    // Kraft: welche Uebungen keinen Eintrag in Garmins Katalog haben, erfaehrt
    // der Athlet — sie laufen als Zeitschritt mit Notiz, wie frueher alle.
    verluste: (plan) => (istKraftFamilie(plan.sport) ? kraftVerluste(plan) : []),
    einfacher: (plan) =>
      istKraftFamilie(plan.sport)
        ? {
            art: "uebung",
            text: "Garmin hat den Übungskatalog abgelehnt — die Einheit liegt als Zeitschritte mit Notizen auf der Uhr, ohne Wiederholungszähler.",
          }
        : null,
  };
}

/** Den Zugang zur Uhr oeffnen, auf dem Weg, ueber den dieses Konto verbunden ist. */
async function oeffneUhr(userId: string): Promise<{ uhr: UhrZugang } | { error: string }> {
  const conn = await getConnectionOhneToken(userId, "garmin");
  if (istOffiziell(conn)) return oeffneTrainingApi(userId);
  const restored = await restoreGarminSession(userId);
  return "error" in restored ? restored : { uhr: sdkZugang(restored.sdk) };
}

/**
 * `verluste` steht nur, wenn etwas verloren ging (lib/uhr/abbildung.ts) — bei
 * Garmin die Startzeit, die Garmin nicht kennt, ein als unplausibel
 * entfallenes Zielband (lib/uhr/zielPlausibilitaet.ts) oder eine
 * unvollstaendige Struktur. Ohne Verlust bleibt das Ergebnis exakt
 * `{ ok: true }`, wie vor dem Umbau.
 */
export type WatchPushResult =
  | {
      ok: true;
      verluste?: Verlust[];
      /** Zurueckgelesen und gleich (lib/uhr/zuruecklesen.ts): nur dann heisst es «liegt auf der Uhr». */
      geprueft?: true;
      /** Garmin hat etwas anderes gespeichert, als wir geschickt haben. */
      abweichung?: string[];
      /** So viele alte Fassungen derselben Einheit lagen noch auf dem Tag und sind weg. */
      alteEntfernt?: number;
    }
  | {
      ok: false;
      error: string;
      rateLimited?: boolean;
      /** Die Einheit wurde waehrend des Pushs geaendert: kein Fehlschlag, der naechste Lauf nimmt den neuen Stand. */
      veraltet?: boolean;
    };

type PushZeile = {
  id: string;
  title: string;
  date: string;
  watchPlan: WatchPlan;
  garminWorkoutId?: string | null;
  garminScheduleId?: string | null;
  /** Fuer die Verlustmeldung — Garmin kennt nur den Tag, keine Uhrzeit. */
  startTime?: string | null;
  /** Fuer die Umrechnung von Zielen; bei Garmin nie noetig (nimmt alle drei). */
  schwellen?: Schwellen | null;
  /** Der Text, aus dem die Schrittfolge entstand. */
  detail?: string;
  /** Die Schrittfolge, die dabei in der Zeile stand (nur der Sammel-Push kennt sie sicher). */
  planInDerZeile?: WatchPlan | null;
  /** Der Athlet oder der Coach schickt genau diese Einheit: danach auch nach alten Fassungen sehen. */
  einzeln?: boolean;
};

const GEAENDERT = "Diese Einheit wurde gerade geändert. Sie kommt mit dem neuen Stand auf die Uhr, sobald du sie noch einmal schickst oder der nächste automatische Lauf dran ist.";
const NICHT_MEHR_IM_PLAN = "Diese Einheit steht nicht mehr im Plan.";

/**
 * Ist die Zeile noch die Einheit, die der Aufrufer gelesen hat?
 *
 * Der Sammel-Push liest den Plan EINMAL und arbeitet dann minutenlang. Legt der
 * Athlet in dieser Zeit den Donnerstag auf den Freitag, ging die Einheit bis
 * zum 22.12.2026 trotzdem auf den Donnerstag der Uhr, die Zeile wurde "pushed",
 * und niemand fasste sie danach noch an.
 */
function istNochDieselbe(workout: PushZeile, jetzt: UhrReservierung): boolean {
  return (
    jetzt.watchEligible &&
    jetzt.date === workout.date &&
    jetzt.title === workout.title &&
    (workout.detail === undefined || jetzt.detail === workout.detail) &&
    (workout.planInDerZeile === undefined || gleicherPlan(jetzt.watchPlan, workout.planInDerZeile))
  );
}

/**
 * Sieht ein Fehler danach aus, dass der Eintrag auf Garmins Seite ohnehin
 * schon weg ist?
 *
 * Wichtig fuer die Idempotenz unten: hat der Athlet das Workout in der
 * Garmin-App selbst geloescht, scheitert unser Loeschversuch mit 404. Das als
 * echten Fehler zu werten hiesse, dass wir DANACH nie wieder etwas fuer diesen
 * Tag pushen — die Zeile waere dauerhaft blockiert.
 */
function schonWeg(err: unknown): boolean {
  // Beim offiziellen Weg zaehlt der Statuscode: der Text nennt den Pfad samt
  // Kennung, und eine Kennung kann "404" enthalten.
  if (err instanceof GarminApiFehler) return err.status === 404;
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /\b404\b|not ?found|does ?not ?exist|nicht gefunden/i.test(text);
}

/**
 * Loescht, was WIR fuer diese Zeile zuletzt auf die Uhr geschrieben haben.
 *
 * DER KERN DES DOPPELT-FEHLERS: Garmins Anlegen legt IMMER ein neues
 * Workout an. Wurde dieselbe Zeile ein zweites Mal gepusht ("Erneut pushen"
 * auf /plan, das Werkzeug push_workout_to_watch, oder ein Auto-Push nach einem
 * vermeintlich fehlgeschlagenen Versuch), stand danach ein ZWEITES Workout am
 * selben Tag in Garmin — und weil die Zeile nur die neue ID behaelt, war das
 * alte fuer uns danach unauffindbar und nie mehr loeschbar.
 *
 * Deshalb ist Pushen jetzt idempotent: erst raeumen, dann anlegen.
 */
async function entferneVorherigen(
  uhr: UhrZugang,
  workout: { garminWorkoutId: string | null; garminScheduleId: string | null },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!workout.garminWorkoutId && !workout.garminScheduleId) return { ok: true };
  try {
    if (workout.garminScheduleId) await uhr.ausplanen(workout.garminScheduleId);
  } catch (err) {
    if (!schonWeg(err)) return { ok: false, error: watchErrorMessage(err) };
  }
  try {
    if (workout.garminWorkoutId) await uhr.loeschen(workout.garminWorkoutId);
  } catch (err) {
    if (!schonWeg(err)) return { ok: false, error: watchErrorMessage(err) };
  }
  return { ok: true };
}

async function pushWorkoutMitSperre(uhr: UhrZugang, workout: PushZeile): Promise<WatchPushResult> {
  // ZUERST RESERVIEREN. Ohne diesen Riegel legen zwei gleichzeitige Laeufe
  // (Cron, App-Besuch, Chat-Aenderung koennen sich sekundengenau ueberholen)
  // beide ein Workout an — jeder sieht die Zeile als "noch nicht gepusht",
  // weil der Status erst nach dem Garmin-Aufruf geschrieben wird.
  const reserviert = await beanspruchePush(workout.id);
  if (!reserviert.ok) {
    return { ok: false, error: "Diese Einheit wird gerade schon auf die Uhr geschrieben." };
  }
  // Steht die Zeile im Moment der Reservierung schon auf "pushed" mit einer
  // ID, hat ein anderer Lauf sie inzwischen erledigt — dann waere ein zweiter
  // Push genau das Doppel, das hier verhindert werden soll.
  if (reserviert.watchStatus === "pushed" && reserviert.garminWorkoutId && !workout.garminWorkoutId) {
    await gibPushFrei(workout.id).catch(() => {});
    return { ok: true };
  }
  try {
    if (!istNochDieselbe(workout, reserviert)) {
      console.log(`Uhr-Push: Einheit ${workout.id} wurde inzwischen geaendert, der naechste Lauf nimmt den neuen Stand.`);
      return { ok: false, error: GEAENDERT, veraltet: true };
    }
    // Die frisch gelesenen IDs schlagen den mitgereichten Stand.
    return await pushWorkoutOhneSperre(uhr, {
      ...workout,
      garminWorkoutId: reserviert.garminWorkoutId,
      garminScheduleId: reserviert.garminScheduleId,
    }, reserviert);
  } finally {
    // Auch nach einem Wurf freigeben. Ein harter Vercel-Kill kommt hier nicht
    // durch — dagegen hilft nur der Verfall der Reservierung.
    await gibPushFrei(workout.id).catch(() => {});
  }
}

/**
 * Was gerade angelegt wurde, gehoert zu einer Fassung der Einheit, die nicht
 * mehr gilt: wieder von der Uhr nehmen. Gelingt das nicht, bleibt die Kennung
 * bekannt — an der Zeile (der naechste Push raeumt sie weg) oder, wenn es die
 * Zeile nicht mehr gibt, in der Warteschlange der Waisen.
 */
async function nimmZurueck(
  uhr: UhrZugang,
  id: string,
  userId: string,
  was: "geaendert" | "weg",
  bei: { garminWorkoutId: string; garminScheduleId: string | null },
): Promise<WatchPushResult> {
  const weg = await entferneVorherigen(uhr, bei);
  if (was === "weg") {
    if (!weg.ok) await merkeWatchWaisen(userId, [bei]);
    return { ok: false, error: NICHT_MEHR_IM_PLAN, veraltet: true };
  }
  if (weg.ok) await vergissUhrTraining(id, bei.garminWorkoutId);
  return { ok: false, error: GEAENDERT, veraltet: true };
}

/**
 * Steht bei Garmin, was wir geschickt haben? (R-135)
 *
 * Eine Abweichung ist kein gescheiterter Push: das Training liegt dort, und niemand hat bisher
 * gesehen, wie oft Garmin etwas umschreibt. Bestaetigt wird sie aber nicht, und sie steht als
 * Fehler im Protokoll, damit sie jemand sieht.
 */
async function liesZurueck(uhr: UhrZugang, id: string, gesendet: unknown, titel: string): Promise<{ geprueft?: true; abweichung?: string[] }> {
  if (!uhr.lesen) return {};
  try {
    const a = vergleicheUhr(gesendet, await uhr.lesen(id));
    if (a.stimmt) return { geprueft: true };
    if (a.stimmt === null) {
      console.warn(`Uhr-Push: Garmins Antwort zu "${titel}" (${id}) hat eine unbekannte Form, nichts bestätigt.`);
      return {};
    }
    console.error(`Uhr-Push: Garmin hat "${titel}" (${id}) anders gespeichert als geschickt: ${a.unterschiede.join("; ")}`);
    return { abweichung: a.unterschiede };
  } catch (err) {
    console.warn(`Uhr-Push: "${titel}" (${id}) nicht zurücklesbar: ${watchErrorMessage(err)}`);
    return {};
  }
}

/**
 * Nimmt aeltere Fassungen DERSELBEN Einheit vom Tag (F-15): der Athlet sieht sonst zwei Trainings und
 * liest den alten Wert. Dass ein Eintrag zu dieser Zeile gehoert, belegt der Rueckbezug, den nur wir
 * schreiben (workoutMarker). Solange die Zeile reserviert ist, entsteht daneben kein neuer.
 */
async function raeumeAlteFassungen(uhr: UhrZugang, zeileId: string, datum: string, jetzige: string): Promise<number> {
  if (!uhr.amTag) return 0;
  let weg = 0;
  try {
    for (const t of await uhr.amTag(datum)) {
      if (t.workoutId === jetzige || !gehoertZurZeile(t.beschreibung, zeileId)) continue;
      const r = await entferneVorherigen(uhr, { garminWorkoutId: t.workoutId, garminScheduleId: t.scheduleId });
      if (!r.ok) throw new Error(r.error);
      weg++;
    }
  } catch (err) {
    console.warn(`Uhr-Push: alte Fassungen von ${zeileId} am ${datum} nicht alle entfernt:`, err instanceof Error ? err.message : err);
  }
  return weg;
}

async function pushWorkoutOhneSperre(
  uhr: UhrZugang,
  workout: PushZeile,
  reserviert: UhrReservierung,
  opts: { ohneMehrsport?: boolean } = {},
): Promise<WatchPushResult> {
  // Eine gekoppelte Einheit (lib/uhr/koppel.ts) geht mit beiden Sportarten nur
  // auf Uhren, die das kennen; sonst faltet bildeAb sie zu einer zusammen.
  const mehrsport = !opts.ohneMehrsport && istKoppel(workout.watchPlan) && ((await uhr.mehrsport?.(workout.watchPlan)) ?? false);
  const mitEinerSportart = (fuer: PushZeile) => pushWorkoutOhneSperre(uhr, fuer, reserviert, { ohneMehrsport: true });
  // Abbildung auf Garmins Faehigkeiten. Fuer Garmin ist der Plan danach
  // deep-equal zum Eingang (Nullprobe, tests/uhrAbbildung.test.mjs) — die
  // Funktion liefert hier nur die Verlustmeldung (Startzeit). Ein offener
  // Schritt wird NICHT vorab abgefangen: buildExecutableStep wirft weiter
  // denselben Text, im selben Moment wie vor dem Umbau.
  const kann = { ...GARMIN, ...(mehrsport ? { mehrsport } : {}), ...(uhr.offeneSchritte ? { offeneSchritte: true } : {}) };
  const abbildung = bildeAb(workout.watchPlan, kann, workout.schwellen ?? null, { startTime: workout.startTime ?? null });
  // Am Renntag ist auf der Uhr nur ein Teil des Tages, und er heisst auch so: «Einlaufen: …» (lib/renntag.ts).
  const titel = abbildung.plan.titel ?? workout.title;
  const zusatz: Verlust[] = uhr.verluste(abbildung.plan);
  const kraft = istKraftFamilie(abbildung.plan.sport);
  // BAUEN, BEVOR ETWAS GELOESCHT WIRD (22.12.2026). Vorher fiel eine
  // unbrauchbare Struktur erst nach dem Raeumen auf: das bisherige Training war
  // weg, das neue kam nie, und die Uhr war fuer den Tag leer.
  //
  // workout.id MUSS mit: aus ihr entsteht der Rueckbezug im Marker, und an ihm
  // haengt der Schutz in lib/garminKalender.ts (`gehoertZuZeile`), dass ein
  // gerade entstandenes Training kein Loeschkandidat ist.
  let nutzlast: unknown;
  try {
    nutzlast = await uhr.baue(titel, abbildung.plan, workout.id, { text: workout.detail });
  } catch (err) {
    if (mehrsport) return mitEinerSportart(workout);
    const error = watchErrorMessage(err);
    await merkeUhrFehlschlag(workout.id, error);
    return { ok: false, error, rateLimited: istRatenlimit(err) };
  }
  // ERST RAEUMEN, DANN ANLEGEN. Scheitert das Raeumen aus einem anderen Grund
  // als "gibt es nicht mehr", wird bewusst NICHTS angelegt: eine ausgebliebene
  // Aktualisierung ist aergerlich, zwei Trainings am selben Tag auf der Uhr
  // sind schlimmer — der Athlet weiss dann nicht, welches gilt.
  //
  // Vor dem Raeumen faellt der Status: bricht der Lauf danach hart ab, ist die
  // Uhr leer, und die Einheit darf nicht weiter "Auf der Uhr" heissen.
  if (workout.garminWorkoutId || workout.garminScheduleId) await uhrWirdErsetzt(workout.id);
  const geraeumt = await entferneVorherigen(uhr, {
    garminWorkoutId: workout.garminWorkoutId ?? null,
    garminScheduleId: workout.garminScheduleId ?? null,
  });
  if (!geraeumt.ok) {
    const error = `Der bisherige Uhr-Eintrag liess sich nicht entfernen (${geraeumt.error}) — es wurde bewusst kein zweiter angelegt, sonst stuenden zwei Trainings am selben Tag auf der Uhr.`;
    await merkeUhrFehlschlag(workout.id, error);
    return { ok: false, error };
  }

  // Ausserhalb des try, damit die ID auch dann bekannt ist, wenn der ZWEITE
  // Schritt scheitert: create legt das Workout an, schedule haengt es an ein
  // Datum. Wirft schedule (Rate-Limit ist hier der Regelfall — es ist der
  // zweite Garmin-Request in Folge), existiert das Workout bereits, und ohne
  // diese Zwischenablage kennt danach niemand mehr seine ID. Genau so
  // entstehen Leichen, die weder wir noch der Athlet je wieder loeschen kann.
  let angelegt: string | null = null;
  try {
    try {
      angelegt = await uhr.anlegen(nutzlast);
    } catch (err) {
      // Lehnt Garmin zwei Sportarten ab, geht dieselbe Einheit mit einer — samt
      // Zielen und mit ihrem eigenen zweiten Versuch. Der bisherige Eintrag ist
      // schon geraeumt, der neue nie entstanden.
      if (mehrsport && istAblehnung(err)) {
        console.warn(`pushWorkoutOhneSperre: Garmin lehnt "${workout.title}" mit zwei Sportarten ab (${err instanceof Error ? err.message : err}).`);
        return await mitEinerSportart({ ...workout, garminWorkoutId: null, garminScheduleId: null });
      }
      // ZWEITER VERSUCH, EINFACHER. Lehnt Garmin die Nutzlast ab, geht dieselbe
      // Einheit einmal ohne das, woran es am ehesten liegt: beim alten Weg der
      // Uebungskatalog (dessen Form ist inoffiziell belegt), beim offiziellen
      // auch die Zielbereiche, auf beiden der Ablauf in der Beschreibung.
      // Lieber das auf der Uhr als gar nichts, und der Athlet erfaehrt, was
      // fehlt. Bei einer Ablehnung ist nichts angelegt worden — kein Doppel
      // moeglich.
      const ohne = kraft && istAblehnung(err) ? { katalog: false } : istAblehnung(err) ? { ziele: false } : null;
      if (!ohne) throw err;
      console.warn(`pushWorkoutOhneSperre: Garmin lehnt "${workout.title}" ab (${err instanceof Error ? err.message : err}) — zweiter Versuch einfacher.`);
      nutzlast = await uhr.baue(titel, abbildung.plan, workout.id, ohne);
      angelegt = await uhr.anlegen(nutzlast);
      const verlust = uhr.einfacher(abbildung.plan);
      if (verlust) zusatz.push(verlust);
    }
    // DIE KENNUNG SPEICHERN, BEVOR DAS TRAINING AUF DEN TAG KOMMT (22.12.2026).
    // Bricht der Lauf zwischen Einplanen und Speichern hart ab, laege sonst ein
    // Training auf der Uhr, dessen Kennung niemand kennt, und der naechste Lauf
    // legte ein zweites daneben. So findet und ersetzt er es.
    const vorher = await haltUhrStandFest(workout.id, reserviert.stand, { garminWorkoutId: angelegt, garminScheduleId: null, fertig: false });
    if (vorher !== "gleich") {
      return await nimmZurueck(uhr, workout.id, reserviert.userId, vorher, { garminWorkoutId: angelegt, garminScheduleId: null });
    }
    const termin = await uhr.einplanen(angelegt, workout.date);
    const danach = await haltUhrStandFest(workout.id, reserviert.stand, { garminWorkoutId: angelegt, garminScheduleId: termin, fertig: true });
    if (danach !== "gleich") {
      return await nimmZurueck(uhr, workout.id, reserviert.userId, danach, { garminWorkoutId: angelegt, garminScheduleId: termin });
    }
    const verluste = [...abbildung.verluste, ...zusatz];
    const stand = await liesZurueck(uhr, angelegt, nutzlast, workout.title);
    if (stand.abweichung) await merkeUhrAbweichung(workout.id, angelegt, abweichungsText(stand.abweichung));
    const alteEntfernt = workout.einzeln ? await raeumeAlteFassungen(uhr, workout.id, workout.date, angelegt) : 0;
    return { ok: true, ...(verluste.length > 0 ? { verluste } : {}), ...stand, ...(alteEntfernt > 0 ? { alteEntfernt } : {}) };
  } catch (err) {
    const rateLimited = istRatenlimit(err);
    const error = watchErrorMessage(err);
    // Die halb angelegte Einheit bleibt an der Zeile haengen: der naechste
    // Versuch raeumt sie ueber entferneVorherigen weg, statt ein zweites
    // Workout danebenzulegen.
    await merkeUhrFehlschlag(workout.id, error, angelegt ? { garminWorkoutId: angelegt, garminScheduleId: null } : {});
    return { ok: false, error, rateLimited };
  }
}

// Beschafft die Schrittfolge einer Zeile: entweder die gespeicherte, oder eine
// frisch erzeugte (lib/watchStepGen.ts). Erzeugte wird sofort zurueck in die
// Zeile geschrieben, damit ein zweiter Push nichts mehr kostet.
//
// Seit die Plan-Erstellung die Schritte nicht mehr im Voraus fuer alle 14 Tage
// mitliefert (sie waren gemessen rund die Haelfte des erzeugten JSON und
// haben den Aufruf ueber Vercels 60-Sekunden-Deckel getrieben), ist das der
// Ort, an dem sie entstehen. Vorteil nebenbei: auch eine Einheit aus der
// zweiten Woche laesst sich pushen, sobald der Athlet will.
//
// Seit dem Umbau hinter die Geraete-Abstraktion holt lib/uhr/struktur.ts die
// Struktur fuer JEDES Ziel (auch den .fit-Download). Hier bleibt nur, was
// Garmin-spezifisch ist: bei einem Fehlschlag die Zeile auf push_failed setzen.
async function resolveWatchPlan(
  userId: string,
  row: Parameters<typeof beschaffeStruktur>[1],
): Promise<
  | { ok: true; watchPlan: WatchPlan; schwellen: Schwellen | null; strukturHinweis?: string; verluste?: Verlust[] }
  | { ok: false; error: string }
> {
  const resolved = await beschaffeStruktur(userId, row);
  if (!resolved.ok) {
    if (!resolved.nichtsFuerDieUhr) await merkeUhrFehlschlag(row.id, resolved.error);
    return resolved;
  }
  return {
    ok: true,
    watchPlan: resolved.watchPlan,
    schwellen: resolved.schwellen,
    strukturHinweis: resolved.strukturHinweis,
    verluste: resolved.verluste,
  };
}

/** Was ein Einzel-Push ohne Garmin-Verbindung sagt — statt "Sitzung abgelaufen". */
export const OHNE_GARMIN =
  "Es ist keine Garmin-Uhr verbunden. Auf eine andere Uhr kommt die Einheit als .fit-Datei (auf /plan: «.fit laden»).";

/**
 * Hat der Athlet Garmin nicht verbunden, gibt es nichts zu pushen — und eine
 * Einheit auf "push_failed" ist dann immer falsch. Setzt solche zurueck und
 * sagt, ob die Verbindung fehlt (hatGarminVerbindung in lib/repo.ts: eine
 * abgelaufene Sitzung bleibt eine Verbindung).
 *
 * Am 29.10.2026 gefunden: Sabrina hat nur Apple Health verbunden, trotzdem
 * lief der Sammel-Push. restoreGarminSession fand kein Token und meldete
 * "Garmin-Sitzung abgelaufen — bitte auf /verbindungen neu mit
 * Benutzername/Passwort verbinden". Sieben Einheiten trugen das, /plan zeigte
 * es rot mit "Erneut versuchen", und der Morgengruss bat sie, die Verbindung
 * neu anzumelden — die es nie gab. Nach dem fuenften Versuch haette sie dazu
 * noch "Uhr-Push aufgegeben" bekommen (lib/uhr/pushAufgegeben.ts).
 */
export async function ohneGarminVerbindung(userId: string): Promise<boolean> {
  if (await hatGarminVerbindung(userId)) return false;
  const zurueck = await setzeUhrFehlschlaegeZurueck(userId);
  if (zurueck > 0) console.log(`Uhr ohne Garmin fuer ${userId}: ${zurueck} Fehlschlaege zurueck auf "bereit".`);
  return true;
}

// Manueller Einzel-Push — von /plan (Button je Zeile) und vom Coach-Tool
// (lib/watchPushTool.ts) genutzt.
export async function pushWorkoutToWatch(
  userId: string,
  workout: {
    id: string;
    title: string;
    detail: string;
    date: string;
    watchEligible: boolean;
    watchPlan: WatchPlan | null;
    /** Was WIR zuletzt fuer diese Zeile auf die Uhr geschrieben haben — wird
     *  vor dem neuen Anlegen entfernt, sonst entsteht ein Duplikat. */
    garminWorkoutId?: string | null;
    garminScheduleId?: string | null;
    /** Nur fuer die Verlustmeldung (Garmin kennt keine Uhrzeit). */
    startTime?: string | null;
    /** Geplante Dauer — damit die Struktur die ganze Einheit ist (lib/uhr/strukturPruefung.ts). */
    durationMin?: number | null;
    arbeitMin?: number | null;
    /** Art der Einheit: daran haengt, wonach er steuert (lib/uhr/struktur.ts vorgabeFuer). */
    sessionTyp?: string | null;
  },
): Promise<WatchPushResult> {
  // Ohne Garmin-Verbindung weder Struktur (ein Modellaufruf) noch Sitzung,
  // und die Zeile bleibt, wie sie ist: das ist kein Fehlschlag der Uhr.
  if (!(await hatGarminVerbindung(userId))) return { ok: false, error: OHNE_GARMIN };
  // Struktur ZUERST beschaffen: schlaegt das fehl, brauchen wir gar keine
  // Garmin-Sitzung aufzubauen.
  const resolved = await resolveWatchPlan(userId, workout);
  if (!resolved.ok) return { ok: false, error: resolved.error };

  const zugang = await oeffneUhr(userId);
  if ("error" in zugang) {
    await merkeUhrFehlschlag(workout.id, zugang.error);
    return { ok: false, error: zugang.error };
  }
  const ergebnis = await pushWorkoutMitSperre(zugang.uhr, { ...workout, watchPlan: resolved.watchPlan, schwellen: resolved.schwellen, einzeln: true });
  // Eine unvollstaendige Struktur und ein entfallenes Ziel sind VERLUSTE bei
  // der Abbildung, kein Fehlschlag: das Workout liegt auf der Uhr, nur ohne
  // die Intervalle bzw. ohne das Zielband. Der vorhandene Verlust-Kanal
  // traegt das bis zum Athleten (/plan zeigt die Zeile, das Coach-Werkzeug
  // nennt sie in seiner Antwort).
  if (ergebnis.ok) {
    const extra: Verlust[] = [
      ...(resolved.verluste ?? []),
      ...(resolved.strukturHinweis ? [{ art: "struktur" as const, text: resolved.strukturHinweis }] : []),
    ];
    if (extra.length > 0) return { ...ergebnis, verluste: [...(ergebnis.verluste ?? []), ...extra] };
  }
  return ergebnis;
}

// Entfernt ein Workout wieder von der Uhr (unschedule + delete) und setzt den
// Zeilen-Status zurück auf "pending_approval" — die Zeile bleibt im Plan
// bestehen, nur die Uhr-Kopie verschwindet.
/**
 * Loescht EIN Workout direkt in Garmin, ueber seine Garmin-ID.
 *
 * Fuer alles, was wir NICHT (mehr) in planned_workouts fuehren: Doppel aus der
 * Zeit vor dem Idempotenz-Fix, deren ID beim Ueberschreiben verlorenging, oder
 * ein Workout, das der Athlet selbst in Garmin angelegt hat. Der Coach kommt
 * ueber get_live_garmin_data (garmin_plan) an Name und ID.
 *
 * Bewusst OHNE Bezug zu planned_workouts: genau die Faelle, um die es geht,
 * haben dort keine Entsprechung. Das Aufraeumen einer eigenen Zeile macht der
 * Aufrufer (lib/watchPushTool.ts), falls es doch eine gibt.
 *
 * 404 zaehlt als Erfolg — "gibt es nicht mehr" ist der gewuenschte Zustand.
 */
/**
 * Nimmt einen Eintrag NUR aus dem Kalender — die Vorlage bleibt in Garmins
 * Workout-Bibliothek.
 *
 * Bewusst schwaecher als deleteGarminWorkoutById, und das ist der Punkt: beim
 * Sammel-Aufraeumen entscheidet eine REGEL, was weg soll, und der Athlet
 * stimmt einer Zahl zu ("die falschen drei"), nicht jedem einzelnen Eintrag.
 * Bei einer Fehleinschaetzung ist ein aus dem Kalender genommenes Workout
 * wiederherstellbar, ein geloeschtes nicht. Nebeneffekt: halb so viele
 * Requests gegen Garmins inoffizielle Schnittstelle.
 */
export async function entferneAusKalender(
  userId: string,
  garminScheduleId: string,
): Promise<WatchPushResult> {
  const zugang = await oeffneUhr(userId).catch((err) => ({ error: watchErrorMessage(err) }));
  if ("error" in zugang) return { ok: false, error: zugang.error };
  try {
    await zugang.uhr.ausplanen(garminScheduleId);
    return { ok: true };
  } catch (err) {
    if (schonWeg(err)) return { ok: true };
    return { ok: false, error: watchErrorMessage(err), rateLimited: istRatenlimit(err) };
  }
}

export async function deleteGarminWorkoutById(
  userId: string,
  garminWorkoutId: string,
  garminScheduleId: string | null,
): Promise<WatchPushResult> {
  const zugang = await oeffneUhr(userId).catch((err) => ({ error: watchErrorMessage(err) }));
  if ("error" in zugang) return { ok: false, error: zugang.error };

  try {
    // Erst aus dem Kalender nehmen, dann loeschen — sonst bleibt bei manchen
    // Konten ein Termin ohne Workout stehen.
    if (garminScheduleId) {
      try {
        await zugang.uhr.ausplanen(garminScheduleId);
      } catch (err) {
        if (!schonWeg(err)) throw err;
      }
    }
    await zugang.uhr.loeschen(garminWorkoutId);
    return { ok: true };
  } catch (err) {
    if (schonWeg(err)) return { ok: true };
    return { ok: false, error: watchErrorMessage(err) };
  }
}

export async function removeWorkoutFromWatch(
  userId: string,
  workout: { id: string; garminWorkoutId: string | null; garminScheduleId: string | null },
): Promise<WatchPushResult> {
  if (!workout.garminWorkoutId && !workout.garminScheduleId) {
    await updateWatchPushResult(workout.id, {
      watchStatus: "pending_approval",
      garminWorkoutId: null,
      garminScheduleId: null,
      watchPushError: null,
    });
    return { ok: true };
  }

  const zugang = await oeffneUhr(userId);
  if ("error" in zugang) {
    // Status bleibt "pushed" (Uhr-Eintrag existiert vermutlich noch) — der
    // Fehler wird trotzdem gespeichert, damit die Zeile ihn anzeigen kann.
    await updateWatchPushResult(workout.id, { watchStatus: "pushed", watchPushError: zugang.error });
    return { ok: false, error: zugang.error };
  }

  try {
    if (workout.garminScheduleId) await zugang.uhr.ausplanen(workout.garminScheduleId);
    if (workout.garminWorkoutId) await zugang.uhr.loeschen(workout.garminWorkoutId);
    await vergissUhrTraining(workout.id, workout.garminWorkoutId);
    return { ok: true };
  } catch (err) {
    // "Gibt es nicht mehr" ist der gewuenschte Zustand, kein Fehler.
    //
    // Ohne diesen Zweig blieb eine Zeile, deren Garmin-Eintrag anderweitig
    // verschwunden war (von Hand geloescht, oder von einem frueheren
    // Aufraeumen erwischt), DAUERHAFT auf "pushed" mit toten IDs stehen —
    // "Von der Uhr entfernen" scheiterte dann bei jedem Klick aufs Neue, und
    // die Einheit war weder auf der Uhr noch wieder pushbar. Dieselbe Regel
    // gilt in entferneVorherigen und deleteGarminWorkoutById laengst; hier
    // fehlte sie.
    if (schonWeg(err)) {
      await vergissUhrTraining(workout.id, workout.garminWorkoutId);
      return { ok: true };
    }
    const error = watchErrorMessage(err);
    await updateWatchPushResult(workout.id, { watchStatus: "pushed", watchPushError: error });
    return { ok: false, error, rateLimited: istRatenlimit(err) };
  }
}

/**
 * Welche Zeilen eine Neuplanung WIRKLICH loescht — und nur die gehoeren vor
 * dem Loeschen von der Uhr geraeumt.
 *
 * DER FEHLER, DEN DAS BEHEBT: wendePlanAn gab removeStaleWatchEntries bisher
 * ALLE Zeilen (getPlannedWorkouts liefert auch vergangene und gepinnte).
 * replacePlannedWorkouts loescht aber nur ab heute und nur nicht gepinnte.
 * Die ueberlebenden Zeilen verloren so ihren Garmin-Eintrag, behielten aber
 * Status "pushed" und die toten IDs — und der Bulk-Push ueberspringt
 * "pushed". Eine im Chat vereinbarte, bereits gepushte Einheit verschwand
 * damit bei jeder Neuplanung von der Uhr und zeigte auf /plan weiter
 * "Auf der Uhr".
 *
 * Dieselbe Bedingung wie in replacePlannedWorkouts (date >= heute, nicht
 * gepinnt), plus: nur Zeilen, die ueberhaupt etwas auf der Uhr haben.
 */
export function zuRaeumendeUhrZeilen<T extends { date: string; pinned?: boolean | null; garminWorkoutId: string | null; garminScheduleId: string | null }>(
  rows: T[],
  heute: string,
): T[] {
  return rows.filter((r) => r.date >= heute && !r.pinned && (r.garminWorkoutId || r.garminScheduleId));
}

// Vor einer Plan-Regenerierung aufgerufen (siehe lib/plan.ts), BEVOR die
// alten planned_workouts-Zeilen gelöscht werden — sonst wären die darauf
// abgelegten garminWorkoutId/garminScheduleId verloren, bevor die
// zugehörigen Uhr-Einträge entfernt werden konnten. Best effort: eine
// liegen gebliebene Uhr-Kopie ist ein kleines Ärgernis, kein Grund, die
// ganze Regenerierung scheitern zu lassen.
export async function removeStaleWatchEntries(
  userId: string,
  oldWorkouts: { garminWorkoutId: string | null; garminScheduleId: string | null }[],
  /** Nach diesem Zeitpunkt keinen weiteren Eintrag beginnen; der Rest gilt als offen. */
  opts: { bisMs?: number } = {},
): Promise<void> {
  const withSchedule = oldWorkouts.filter((w) => w.garminWorkoutId || w.garminScheduleId);
  if (withSchedule.length === 0) return;

  // WAS NICHT BESTAETIGT GELOESCHT WURDE, WIRD GEMERKT — nicht vergessen.
  //
  // Vorher endete diese Funktion bei einer kaputten Sitzung einfach still, und
  // der Aufrufer loeschte danach die Zeilen. Die Garmin-Workouts blieben auf
  // der Uhr, ohne dass irgendetwas ihre IDs noch kannte: unloeschbar, und der
  // neue Plan legte sein Training daneben. Genau die gemeldeten Duplikate.
  const zugang = await oeffneUhr(userId).catch(() => ({ error: "Sitzung nicht wiederherstellbar" }));
  if ("error" in zugang) {
    await merkeWatchWaisen(userId, withSchedule);
    return;
  }

  const offen: typeof withSchedule = [];
  for (const [i, w] of withSchedule.entries()) {
    if (opts.bisMs != null && Date.now() > opts.bisMs) {
      offen.push(...withSchedule.slice(i));
      break;
    }
    try {
      if (w.garminScheduleId) await zugang.uhr.ausplanen(w.garminScheduleId);
      if (w.garminWorkoutId) await zugang.uhr.loeschen(w.garminWorkoutId);
    } catch (err) {
      if (schonWeg(err)) continue; // in Garmin bereits weg — nichts zu merken
      // Beim Rate-Limit aufhoeren, aber ALLE noch offenen merken: sie sind
      // nicht geloescht, und niemand sonst kennt sie danach.
      if (istRatenlimit(err)) {
        offen.push(...withSchedule.slice(i));
        break;
      }
      console.error(`removeStaleWatchEntries: Löschen fehlgeschlagen für User ${userId}:`, err);
      offen.push(w);
    }
  }
  if (offen.length > 0) await merkeWatchWaisen(userId, offen);
}

/** Hoechstens so viele Waisen werden vorgehalten — eine Warteschlange, kein Verlauf. */
const MAX_WAISEN = 50;

export async function merkeWatchWaisen(
  userId: string,
  eintraege: { garminWorkoutId: string | null; garminScheduleId: string | null }[],
): Promise<void> {
  try {
    // ATOMAR ANHAENGEN statt lesen-aendern-schreiben.
    //
    // Vorher wurde die Liste gelesen, in JavaScript zusammengefuehrt und
    // komplett zurueckgeschrieben. Diese Funktion haengt an einer Planaenderung,
    // raeumeWatchWaisen laeuft in JEDEM proaktiven Lauf — die beiden treffen
    // sich also regelmaessig. Der letzte Schreiber gewann, der Eintrag des
    // anderen war weg, und der zugehoerige Trainingseintrag blieb fuer immer
    // auf der Uhr des Athleten liegen, ohne dass ihn noch jemand kannte.
    //
    // Entdoppelt und gedeckelt wird beim Abarbeiten — dort wird die Liste
    // ohnehin durchgegangen.
    const neu = eintraege
      .map((e) => ({ workoutId: e.garminWorkoutId, scheduleId: e.garminScheduleId }))
      .filter((e) => e.workoutId != null || e.scheduleId != null);
    await ergaenzeWatchWaisen(userId, neu);
  } catch (err) {
    console.error(`merkeWatchWaisen fehlgeschlagen für ${userId}:`, err);
  }
}

/**
 * Holt nach, was beim Aufraeumen liegengeblieben ist.
 *
 * Laeuft im proaktiven Lauf und ist bewusst genuegsam: ohne Waisen kostet er
 * eine Profilabfrage, mit Waisen einen Sitzungsaufbau. Was nicht klappt,
 * bleibt in der Liste und wird beim naechsten Mal erneut versucht.
 */
export async function raeumeWatchWaisen(userId: string): Promise<number> {
  const profile = await getAthleteProfile(userId);
  // Entdoppeln und deckeln passiert HIER, nicht beim Anhaengen: dort wird
  // atomar angehaengt, ohne die Liste zu lesen (siehe merkeWatchWaisen).
  const gesehen = new Set<string>();
  const waisen = (profile.watchOrphans ?? [])
    .filter((e) => {
      const key = `${e.workoutId ?? ""}|${e.scheduleId ?? ""}`;
      if (key === "|" || gesehen.has(key)) return false;
      gesehen.add(key);
      return true;
    })
    .slice(-MAX_WAISEN);
  if (waisen.length === 0) return 0;

  const zugang = await oeffneUhr(userId).catch(() => ({ error: "Sitzung nicht wiederherstellbar" }));
  if ("error" in zugang) return 0;

  // ERLEDIGTE sammeln statt OFFENE.
  //
  // Vorher wurde die Restliste komplett zurueckgeschrieben. Der Aufraeumlauf
  // braucht einen Garmin-Sitzungsaufbau und mehrere Netzwerkaufrufe, dauert
  // also lange genug, dass in der Zwischenzeit ein neuer Eintrag dazukommt —
  // und der war danach weg. Jetzt wird nur entfernt, was wirklich abgearbeitet
  // ist; alles andere bleibt stehen, auch wenn es erst waehrenddessen kam.
  const erledigt: typeof waisen = [];
  let entfernt = 0;
  for (const w of waisen) {
    try {
      if (w.scheduleId) await zugang.uhr.ausplanen(w.scheduleId);
      if (w.workoutId) await zugang.uhr.loeschen(w.workoutId);
      erledigt.push(w);
      entfernt++;
    } catch (err) {
      if (schonWeg(err)) {
        // "Gibt es nicht mehr" ist genau der gewuenschte Zustand.
        erledigt.push(w);
        entfernt++;
        continue;
      }
      // Beim Rate-Limit sofort aufhoeren: alles Restliche bleibt in der Liste.
      if (istRatenlimit(err)) break;
    }
  }
  await entferneWatchWaisen(userId, erledigt);
  return entfernt;
}

/**
 * Die Tage, die der Sammel-Push nachbessert: ab morgen, hoechstens sechs Tage, und nur der genaue
 * Teil des Plans (wie pushEligibleWorkoutsToWatch). Mit "heute + 6" allein stiess ein Fund in der
 * Vorschau-Woche bei jedem proaktiven Lauf einen Push an, der nichts tat (Pruefer, 16.11.2026).
 * null, wenn kein Tag bleibt.
 */
export function nachbesserungsFenster(heuteIso: string, genauBis: string): { von: string; bis: string } | null {
  const sechs = shiftIsoDate(heuteIso, 6);
  const bis = genauBis < sechs ? genauBis : sechs;
  const von = shiftIsoDate(heuteIso, 1);
  return bis >= von ? { von, bis } : null;
}

/**
 * Liegt ab morgen eine Einheit mit falscher Struktur auf der Uhr? Fuer das
 * Aufhol-Netz im proaktiven Lauf (lib/proactive.ts): ohne diesen Anstoss
 * kaeme die Nachbesserung im Sammel-Push erst mit der naechsten
 * Planaenderung — und Erichs Long Run vom 12.11. stuende bis dahin mit 32
 * statt 88 Minuten auf der Uhr.
 */
export async function hatNachzubesserndeUhrEinheiten(userId: string, heuteIso: string): Promise<boolean> {
  const profil = await getAthleteProfile(userId);
  const fenster = nachbesserungsFenster(heuteIso, genauBisAm(todayIsoZurich(), profil.planLastRegeneratedAt));
  if (!fenster) return false;
  const zeilen = await getGepushteUhrZeilen(userId, fenster.von, fenster.bis);
  if (zeilen.length === 0) return false;
  const lage = await schwellenLage(userId);
  return zeilen.some((w) => stehtFalschAufDerUhr(w, lage));
}

/**
 * Muss eine Einheit, die schon auf der Uhr liegt, noch einmal hin? Ja bei einem Fehler in der gespeicherten
 * Struktur, und seit dem 29.12.2026 auch, wenn der Code aus demselben Text belegt, dass sie falsch ist (R-135).
 * Konvergiert: gespeichert wird danach genau das, was auf die Uhr geht.
 */
export function stehtFalschAufDerUhr(
  w: { title: string; detail: string; date?: string; sessionTyp?: string | null; durationMin?: number | null; arbeitMin?: number | null; watchEligible: boolean; watchPlan: WatchPlan | null },
  lage: SchwellenLage,
): boolean {
  return uhrNachbesserungNoetig(w, lage.schwellen) || neuerAblauf(w, { schwellen: lage.schwellen, fuehrt: vorgabeFuer(lage, w).fuehrt }) !== null;
}

// Nach einer erfolgreichen Regenerierung aufgerufen, wenn der Nutzer
// Auto-Push aktiviert hat (siehe repo.ts getGarminAutoPush, /verbindungen).
// Pusht alle watch-eligible Einheiten der naechsten sieben Tage, die zum genauen
// Teil des Plans gehoeren — die Vorschau-Woche kommt NIE auf die Uhr (siehe
// CLAUDE.md/Nutzeranweisung; die Grenze steht in lib/planFenster.ts).
export async function pushEligibleWorkoutsToWatch(userId: string): Promise<void> {
  // Ohne Garmin-Verbindung nichts zu pushen. syncPlanToWatch prueft das seit
  // dem 29.10.2026 schon vorher (wer die Funktion direkt ruft, nicht) — vorher
  // markierte jeder Abgleich, den ein Neuaufbau oder ein Kalender anstiess,
  // jede Einheit als fehlgeschlagen.
  if (await ohneGarminVerbindung(userId)) return;
  // "Heute" in der Zeitzone des ATHLETEN, nicht fest Zuerich: der Kalenderpfad
  // (lib/calendar/write.ts) rechnet laengst so, dieses Fenster nicht — fuer
  // einen Athleten in New York laege der Bulk-Push sonst bis zu sechs Stunden
  // daneben. Fuer die heutigen Konten (alle Zuerich) aendert sich nichts.
  const profil = await getAthleteProfile(userId);
  const today = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  // Bewusst nur die naechsten 7 Tage, und davon nur der genaue Teil. Die
  // Vorschau-Woche ist laut /plan eine grobe Vorschau und wird am Sonntagabend
  // davor neu geplant — sie jetzt schon auf die Uhr zu schreiben, hiesse eine
  // Struktur aus einem Satz und doppelt so viele Schreibzugriffe auf Garmins
  // INOFFIZIELLE Schnittstelle, deren Anti-Bot-Systeme in dieser Codebasis schon
  // einmal nach zwei Versuchen zugeschlagen haben.
  //
  // SEIT DEM 12.11.2026 KANN DIE VORSCHAU INNERHALB DER SIEBEN TAGE LIEGEN: der
  // Plan ist genau bis zum Sonntag der laufenden Woche (lib/planFenster.ts), am
  // Donnerstag also nur noch vier Tage. Deshalb endet das Fenster an genauBisAm —
  // derselben Grenze, die /plan und der Coach lesen. Die naechste Woche kommt mit
  // der Wochenplanung am Sonntagabend auf die Uhr; einzeln pushen geht jederzeit
  // ueber /plan oder push_workout_to_watch.
  //
  // shiftIsoDate statt setDate + toISOString: letzteres rechnete in der
  // Server-Zeitzone und schnitt dann UTC ab.
  const genauBis = genauBisAm(todayIsoZurich(), profil.planLastRegeneratedAt);
  const siebenTage = shiftIsoDate(today, 6);
  const endIso = genauBis < siebenTage ? genauBis : siebenTage;

  const workouts = await getPlannedWorkouts(userId);
  // Schwellen einmal fuer alle Einheiten holen, nicht pro Zeile — schon vor
  // der Auswahl, weil die Nachbesserung sie braucht.
  const lage = await schwellenLage(userId);
  // "pushed" ueberspringen (steht schon richtig auf der Uhr), aber ein
  // fehlgeschlagener Versuch wird wiederholt, solange Versuche uebrig sind.
  //
  // NACHBESSERN (07.11.2026): "pushed" hiess bisher "steht richtig auf der
  // Uhr" — gemessen stand dort teils ein 32-Min-Long-Run fuer 108 geplante
  // Minuten. Liegt eine Einheit ab MORGEN mit einer falschen Struktur auf der
  // Uhr (lib/uhr/strukturPruefung.ts uhrNachbesserungNoetig), geht sie noch
  // einmal hin. Heute nicht: die Einheit kann schon gelaufen sein oder gerade
  // laufen, und ein Austausch mitten drin hilft niemandem.
  const nachbessern = new Set(
    workouts
      .filter(
        (w) =>
          w.watchEligible &&
          w.watchStatus === "pushed" &&
          w.date > today &&
          w.date <= endIso &&
          stehtFalschAufDerUhr(w, lage),
      )
      .map((w) => w.id),
  );
  const eligible = workouts.filter(
    (w) =>
      nachbessern.has(w.id) ||
      (w.watchEligible &&
        w.date >= today &&
        w.date <= endIso &&
        w.watchStatus !== "pushed" &&
        (w.watchStatus !== "push_failed" || (w.watchPushAttempts ?? 0) < WATCH_PUSH_MAX_VERSUCHE)),
  );
  if (eligible.length === 0) return;
  if (nachbessern.size > 0) {
    console.warn(`pushEligibleWorkoutsToWatch: ${nachbessern.size} Einheit(en) auf der Uhr mit falscher Struktur — werden neu geschrieben.`);
  }

  // restoreGarminSession kann bei kaputten/unvollständigen Tokens auch
  // WERFEN statt {error} zu liefern (z.B. GarminSessionExpiredError, wenn gar
  // kein Refresh-Token vorliegt) — ohne das catch blieben die Einheiten dann
  // stumm auf "pending_approval" statt sichtbar auf "push_failed".
  let zugang: Awaited<ReturnType<typeof oeffneUhr>>;
  try {
    zugang = await oeffneUhr(userId);
  } catch (err) {
    zugang = {
      error: `Garmin-Sitzung nicht wiederherstellbar: ${err instanceof Error ? err.message : "unbekannter Fehler"} — bitte auf /verbindungen neu verbinden.`,
    };
  }
  if ("error" in zugang) {
    for (const w of eligible) {
      await merkeUhrFehlschlag(w.id, zugang.error);
    }
    return;
  }

  // Eigenes Zeitbudget: pro Einheit kommen ggf. Struktur-Aufrufe und zwei bis
  // vier Garmin-Requests dazu. Wer nicht mehr drankommt, bleibt "bereit für
  // die Uhr" — der Athlet kann ihn einzeln pushen, und der nächste Durchlauf
  // holt ihn ohnehin nach (die erzeugte Struktur ist dann schon gespeichert
  // und kostet nichts mehr).
  //
  // 40 s waren es, solange hier hoechstens zwei Aufrufe je Einheit liefen und
  // die Route 60 s hatte. Sie hat inzwischen 800 s (app/api/internal/
  // plan-regenerate), und seit dem 07.11.2026 kann eine Einheit drei Entwuerfe
  // brauchen, bis sie stimmt (lib/watchStepGen.ts mitNachbesserung).
  const startedAt = Date.now();
  const BUDGET_MS = 180_000;
  /** Hoechstens so lange je Einheit — die Erzeugung beginnt keinen Versuch, der darueber hinausliefe. */
  const JE_EINHEIT_MS = 70_000;
  for (const w of eligible) {
    if (Date.now() - startedAt > BUDGET_MS) {
      console.warn(`pushEligibleWorkoutsToWatch: Zeitbudget erreicht, ${eligible.length} Einheiten nicht alle gepusht.`);
      break;
    }
    // Mit den Schwellen als Zahlen: daran haengt die Zielwert-Bereinigung
    // (lib/uhr/zielPlausibilitaet.ts). Was dabei entfaellt, steht im Log —
    // der Bulk-Lauf hat keinen Athleten vor sich, dem er es sagen koennte;
    // beim bewussten Einzel-Push kommt es als Verlust zurueck.
    //
    // "einmal": eine gespeicherte Struktur mit Befund (Intervalle fehlen,
    // Kraft-Schritte ohne Uebungsnamen, Saetze gefaltet) wird EINMAL neu
    // gebaut, bevor sie auf die Uhr geht. Bis zum 23.09.2026 pushte der Bulk
    // sie unveraendert — so landete Fynns Krafteinheit vom 26.09. als zehnmal
    // "Interval 0:30" auf dem Handgelenk. Nur einmal, weil eine Struktur, die
    // beide Modelle nicht besser hinbekommen, sonst bei jedem Lauf zwei
    // Aufrufe kostete; der bewusste Einzel-Push baut immer neu.
    //
    // Der Renntag geht seinen eigenen Weg (renntagStruktur). Gehoert dort nichts auf die Uhr, faellt weg,
    // was von frueher noch liegt, und sonst gibt es nichts zu tun.
    const renntag = await renntagStruktur(userId, w);
    if (renntag && !renntag.auf) {
      if (w.garminWorkoutId || w.garminScheduleId) await removeWorkoutFromWatch(userId, w);
      continue;
    }
    const vorgabe = vorgabeFuer(lage, w);
    const resolved = renntag
      ? { ok: true as const, watchPlan: renntag.plan, erzeugt: true }
      : await ensureWatchPlan(w, vorgabe.text, userId, {
          fuehrt: vorgabe.fuehrt,
          schwellen: lage.schwellen,
          neuBeiUnvollstaendig: "einmal",
          bisMs: Math.min(startedAt + BUDGET_MS, Date.now() + JE_EINHEIT_MS),
        });
    if (!resolved.ok) {
      await merkeUhrFehlschlag(w.id, resolved.error);
      continue;
    }
    // Bei der Nachbesserung IMMER speichern, was auf die Uhr geht — auch eine
    // nur bereinigte Struktur (ohne die Rad-Watt). Sonst faende
    // uhrNachbesserungNoetig beim naechsten Lauf denselben Befund wieder, und
    // die Einheit ginge bei jedem Lauf neu auf die Uhr.
    let planInDerZeile = w.watchPlan;
    if (resolved.erzeugt || nachbessern.has(w.id)) {
      try {
        // Waehrend der Erzeugung umgeschrieben: diese Schritte gehoeren zur
        // alten Fassung. Der naechste Lauf baut die neue.
        if (!(await saveWatchPlan(w.id, resolved.watchPlan, { title: w.title, detail: w.detail }))) continue;
        planInDerZeile = resolved.watchPlan;
      } catch (err) {
        console.error(`pushEligibleWorkoutsToWatch: Speichern der Uhr-Struktur fehlgeschlagen für ${w.id}:`, err);
      }
    }
    const result = await pushWorkoutMitSperre(zugang.uhr, {
      id: w.id,
      title: w.title,
      detail: w.detail,
      date: w.date,
      watchPlan: resolved.watchPlan,
      planInDerZeile,
      // DIE BEIDEN ZEILEN SIND DER UNTERSCHIED ZWISCHEN EINEM UND VIER
      // TRAININGS AM SELBEN TAG.
      //
      // pushWorkoutMitSperre raeumt einen bestehenden Eintrag ab, BEVOR es neu
      // anlegt — aber nur, wenn es dessen IDs kennt. Dieser Aufrufer hat sie
      // nicht uebergeben, also lief das Aufraeumen bei jedem Bulk-Push ins
      // Leere und jeder Durchlauf legte ein weiteres Workout an. Der
      // Einzel-Push gab sie immer mit; deshalb war der Fehler nur hier.
      garminWorkoutId: w.garminWorkoutId,
      garminScheduleId: w.garminScheduleId,
      startTime: w.startTime,
      schwellen: lage.schwellen,
    });
    if (!result.ok && result.rateLimited) break;
  }
}
