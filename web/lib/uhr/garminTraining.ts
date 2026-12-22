// Ein Plan-Tag als Training fuer Garmins offizielle Training API.
//
// Der Netzteil steht in lib/garminTraining.ts, der Ablauf (raeumen, anlegen,
// Zeile fuehren) in lib/garminWorkouts.ts. REINE FUNKTIONEN: kein Netz, keine
// Datenbank — alles hier ist mit einem Plan in der Hand pruefbar.
//
// ── WAS GARMIN VERLANGT, UND WAS WIR DARAUS MACHEN ─────────────────────────
//  - Schritte sind ueber Bloecke hinweg durchnummeriert, hoechstens 100.
//  - Schwimmen hat keinen Zielbereich wie das Laufen: die Pace geht als
//    zweites Ziel mit, Puls und Watt entfallen. Die Pause heisst dort anders,
//    und die letzte im Block laesst die Uhr immer weg.
//  - Uebungen gibt es nur aus Garmins Liste. Sie ist enger als der Katalog der
//    Garmin-Connect-Seite, deshalb die kleine Tabelle KATALOG_ERSATZ.
//  - Wandern, Gehen, Rudern, Crosstrainer und HIIT gibt es als Trainingsart
//    nicht. Die allgemeine Art nehmen nur einzelne Uhren an, deshalb gehen sie
//    unter der naechsten, die jede Uhr kennt.
//
// Garmins Dokumente sind vertraulich und gehoeren nicht ins Repo.
import type { WatchPlan, WatchSingleStep, WatchSport, WatchStep } from "@/db/schema";
import type { Verlust } from "./abbildung";
import {
  brauchbaresZiel,
  paceMinPerKmToMps,
  pruefeBlock,
  schrittMass,
  WatchPlanValidationError,
  workoutMarker,
} from "./garminGemeinsam";
import { findeUebung, gewichtFuer, istKraftFamilie, kraftVerluste, letztePauseEntfaellt, repsFuer, type GarminUebung } from "./garminKraft";

type TrainingsArt = "RUNNING" | "CYCLING" | "LAP_SWIMMING" | "STRENGTH_TRAINING" | "CARDIO_TRAINING" | "YOGA" | "PILATES";

/** `statt`: so nennt die Uhr eine Art, die Garmin hier nicht fuehrt. */
const ARTEN: Record<WatchSport, { art: TrainingsArt; statt?: string }> = {
  running: { art: "RUNNING" },
  cycling: { art: "CYCLING" },
  swimming: { art: "LAP_SWIMMING" },
  walking: { art: "RUNNING", statt: "Laufen" },
  hiking: { art: "RUNNING", statt: "Laufen" },
  strength: { art: "STRENGTH_TRAINING" },
  cardio: { art: "CARDIO_TRAINING" },
  hiit: { art: "CARDIO_TRAINING" },
  yoga: { art: "YOGA" },
  pilates: { art: "PILATES" },
  rowing: { art: "CARDIO_TRAINING", statt: "Cardio" },
  elliptical: { art: "CARDIO_TRAINING", statt: "Cardio" },
  other: { art: "CARDIO_TRAINING", statt: "Cardio" },
};

/** So viele Schritte nimmt Garmin je Training. */
export const MAX_SCHRITTE = 100;
/** Was der Athlet auf der Uhr als Herkunft sieht (hoechstens 20 Zeichen). */
const ANBIETER = "Sniixx Coach";

/**
 * Uebungen aus lib/uhr/garminKraft.ts, die es in der Liste der Training API
 * nicht gibt: der gueltige Name daneben, oder null, wenn keiner dieselbe
 * Uebung meint — dann bleibt der Name in der Notiz. Alle uebrigen Eintraege
 * sind gegen die Liste geprueft (22.12.2026).
 */
const KATALOG_ERSATZ: Record<string, GarminUebung | null> = {
  "BATTLE_ROPE/BATTLE_ROPE": { category: "BATTLE_ROPE", exerciseName: "ALTERNATING_WAVE" },
  "BENCH_PRESS/BENCH_PRESS": { category: "BENCH_PRESS", exerciseName: "BARBELL_BENCH_PRESS" },
  "CARRY/CARRY": { category: "CARRY", exerciseName: "FARMERS_CARRY" },
  "DEADLIFT/DEADLIFT": { category: "DEADLIFT", exerciseName: "BARBELL_DEADLIFT" },
  "HYPEREXTENSION/HYPEREXTENSION": { category: "HYPEREXTENSION", exerciseName: "SPINE_EXTENSION" },
  "LEG_RAISE/LEG_RAISE": { category: "LEG_RAISE", exerciseName: "LYING_STRAIGHT_LEG_RAISE" },
  "OLYMPIC_LIFT/SNATCH": { category: "OLYMPIC_LIFT", exerciseName: "BARBELL_SNATCH" },
  "WARM_UP/OPPOSITE_ARM_AND_LEG_BALANCE": { category: "HIP_STABILITY", exerciseName: "QUADRUPED" },
  "WARM_UP/WALKOUT": { category: "CORE", exerciseName: "INCHWORM" },
  "WARM_UP/ARM_CIRCLES": null,
  "WARM_UP/FORWARD_AND_BACKWARD_LEG_SWINGS": null,
};

/** Die Uebung zu einem Text, mit einem Namen, den die Training API kennt. */
export function findeUebungOffiziell(text: string | null | undefined): GarminUebung | null {
  const u = findeUebung(text);
  if (!u) return null;
  const k = `${u.category}/${u.exerciseName}`;
  return k in KATALOG_ERSATZ ? KATALOG_ERSATZ[k] : u;
}

type Schritt = Record<string, unknown>;

const INTENSITAET: Record<WatchSingleStep["stepType"], string> = {
  warmup: "WARMUP",
  interval: "INTERVAL",
  recovery: "RECOVERY",
  cooldown: "COOLDOWN",
  rest: "REST",
};

const istPause = (s: WatchSingleStep | undefined) => s?.stepType === "rest" || s?.stepType === "recovery";
const rund = (v: number, stellen: number) => Math.round(v * 10 ** stellen) / 10 ** stellen;
/** Garmin schneidet laengere Texte ab; wir tun es an einer Stelle, die wir kennen. */
const text = (t: string | null | undefined, max: number) => t?.trim().slice(0, max) || null;

/** Der Zielbereich eines Schritts ausserhalb des Beckens. */
function ziel(step: WatchSingleStep, art: TrainingsArt): Schritt {
  const t = brauchbaresZiel(step.target);
  if (!t) return { targetType: "OPEN" };
  const [u, o] = t.min <= t.max ? [t.min, t.max] : [t.max, t.min];
  if (t.type === "heart_rate") return { targetType: "HEART_RATE", targetValueLow: Math.round(u), targetValueHigh: Math.round(o) };
  // Watt und Tempo gibt es nur, wo die Uhr sie misst.
  if (art !== "RUNNING" && art !== "CYCLING") return { targetType: "OPEN" };
  if (t.type === "power") return { targetType: "POWER", targetValueLow: Math.round(u), targetValueHigh: Math.round(o) };
  // Die langsamere Pace ist die kleinere Geschwindigkeit.
  return {
    targetType: art === "RUNNING" ? "PACE" : "SPEED",
    targetValueLow: rund(paceMinPerKmToMps(o), 4),
    targetValueHigh: rund(paceMinPerKmToMps(u), 4),
  };
}

const SCHLAG: [RegExp, string][] = [
  [/kraul|freistil|freestyle|front crawl/i, "FREESTYLE"],
  [/r(?:ü|ue)cken(?!strecker)|backstroke/i, "BACKSTROKE"],
  [/brust|breaststroke/i, "BREASTSTROKE"],
  [/delfin|delphin|schmetterling|butterfly/i, "BUTTERFLY"],
  [/\blagen\b|\bim\b/i, "IM"],
];

/** Der Schwimmstil aus dem Schrittnamen — nur, wenn genau einer genannt ist. */
function schlag(step: WatchSingleStep): string | null {
  const treffer = SCHLAG.filter(([m]) => m.test(step.description ?? ""));
  return treffer.length === 1 ? treffer[0][1] : null;
}

/**
 * Schwimm-Pace in m/s. Unsere Ziele sind min/km; beim Schwimmen schreibt das
 * Modell gelegentlich die uebliche Pace je 100 m. Unter 6 min/km schwimmt kein
 * Mensch, also ist eine so kleine Zahl eine 100-m-Pace.
 */
function schwimmTempo(step: WatchSingleStep): number | null {
  const t = brauchbaresZiel(step.target);
  if (t?.type !== "pace") return null;
  const mitte = (Number(t.min) + Number(t.max)) / 2;
  return rund(paceMinPerKmToMps(mitte < 6 ? mitte * 10 : mitte), 4);
}

function schwimmSchritt(step: WatchSingleStep, position: string, einfach: boolean): Schritt {
  const mass = schrittMass(step, position);
  const basis = { description: text(step.description, 512) };
  if (istPause(step) && "sekunden" in mass) {
    return { ...basis, intensity: "REST", durationType: "FIXED_REST", durationValue: mass.sekunden, targetType: null };
  }
  // Ein Zeitschritt geht von 1 bis 59 Minuten. Darunter schwimmt man auf
  // Tastendruck, die Dauer steht in der Notiz.
  const dauer =
    "meter" in mass
      ? { durationType: "DISTANCE", durationValue: mass.meter, durationValueType: "METER" }
      : mass.sekunden < 60
        ? { durationType: "OPEN", description: text(`${mass.sekunden} s ${step.description ?? ""}`, 512) }
        : { durationType: "TIME", durationValue: Math.min(mass.sekunden, 59 * 60) };
  const tempo = einfach ? null : schwimmTempo(step);
  return {
    ...basis,
    // Eine Pause in Metern wird geschwommen: als Ruhe liesse die Uhr sie am
    // Ende eines Blocks weg.
    intensity: step.stepType === "rest" ? "RECOVERY" : INTENSITAET[step.stepType],
    ...dauer,
    targetType: null,
    ...(tempo ? { secondaryTargetType: "PACE_ZONE", secondaryTargetValueLow: tempo } : {}),
    ...(einfach ? {} : { strokeType: schlag(step) }),
  };
}

function kraftSchritt(step: WatchSingleStep, position: string, sport: WatchSport): Schritt {
  const mass = schrittMass(step, position);
  const zeit = "sekunden" in mass ? { durationType: "TIME", durationValue: mass.sekunden } : { durationType: "DISTANCE", durationValue: mass.meter, durationValueType: "METER" };
  // Die Satzpause heisst "rest"; "recovery" ist der Lauf-Begriff.
  if (istPause(step)) return { intensity: "REST", description: text(step.description, 512), ...zeit, targetType: "OPEN" };
  const uebung = findeUebungOffiziell(step.uebung) ?? findeUebungOffiziell(step.description);
  const satz = step.stepType === "interval";
  const reps = satz ? repsFuer(step) : null;
  const kg = satz && sport === "strength" ? gewichtFuer(step) : null;
  return {
    intensity: satz ? "ACTIVE" : INTENSITAET[step.stepType],
    description: text(step.description, 512),
    ...(reps ? { durationType: "REPS", durationValue: reps, targetType: "OPEN" } : { ...zeit, ...ziel(step, ARTEN[sport].art) }),
    ...(uebung ? { exerciseCategory: uebung.category, exerciseName: uebung.exerciseName } : {}),
    ...(kg ? { weightValue: kg, weightDisplayUnit: "KILOGRAM" } : {}),
  };
}

function einzelSchritt(step: WatchSingleStep, position: string, sport: WatchSport, einfach: boolean, imBlock: boolean): Schritt {
  if (sport === "swimming") return schwimmSchritt(step, position, einfach);
  if (istKraftFamilie(sport) && !einfach) return kraftSchritt(step, position, sport);
  const mass = schrittMass(step, position);
  return {
    // Ein Dauerlauf ist kein Intervall: so heisst eine Belastung nur im Block.
    intensity: step.stepType === "interval" && !imBlock ? "ACTIVE" : INTENSITAET[step.stepType],
    description: text(step.description, 512),
    ...("sekunden" in mass
      ? { durationType: "TIME", durationValue: mass.sekunden }
      : { durationType: "DISTANCE", durationValue: mass.meter, durationValueType: "METER" }),
    ...(einfach ? { targetType: "OPEN" } : ziel(step, ARTEN[sport].art)),
  };
}

/**
 * Die fertige Nutzlast. `einfach` ist der zweite Versuch nach einer Ablehnung:
 * dieselben Schritte ohne Zielbereiche, Uebungskatalog und Schwimmstil.
 */
export function baueTraining(title: string, plan: WatchPlan, plannedWorkoutId: string, opts: { einfach?: boolean } = {}): Record<string, unknown> {
  const einfach = Boolean(opts.einfach);
  const { art } = ARTEN[plan.sport] ?? ARTEN.other;
  const schwimmen = art === "LAP_SWIMMING";
  let nr = 0;
  const einzeln = (s: WatchSingleStep, position: string, imBlock = false): Schritt => {
    const stepOrder = ++nr;
    return { type: "WorkoutStep", stepOrder, ...einzelSchritt(s, position, plan.sport, einfach, imBlock) };
  };

  const steps = (plan.steps ?? []).flatMap((s: WatchStep, i): Schritt[] => {
    const position = `Schritt ${i + 1}`;
    if (s.kind !== "repeat") return [einzeln(s, position)];
    pruefeBlock(s, position);
    // Ein "Block" mit einer Runde ist keiner.
    if (s.iterations === 1) return s.steps.map((k, j) => einzeln(k, `${position}.${j + 1}`));
    const letzter = s.steps[s.steps.length - 1];
    const ohneLetzte = letztePauseEntfaellt(plan.steps, i);
    const stepOrder = ++nr;
    const block: Schritt = {
      type: "WorkoutRepeatStep",
      stepOrder,
      description: text(s.description, 512),
      repeatType: "REPEAT_UNTIL_STEPS_CMPLT",
      repeatValue: s.iterations,
      // Beim Laufen und Radfahren gehoert auch die letzte Trabpause zum Plan;
      // bei Kraft entfaellt sie, wo sie nichts trennt (letztePauseEntfaellt).
      skipLastRestStep: schwimmen || (istKraftFamilie(plan.sport) && istPause(letzter) && ohneLetzte),
      steps: s.steps.map((k, j) => einzeln(k, `${position}.${j + 1}`, true)),
    };
    // Im Becken laesst die Uhr die letzte Pause im Block immer weg. Trennt sie
    // zwei Saetze, muss sie danach einzeln stehen. Das gilt nur fuer eine Pause
    // auf Zeit: 50 m locker schwimmt der Athlet in jeder Runde.
    const letzteIstRuhe = schwimmen && (block.steps as Schritt[]).at(-1)?.durationType === "FIXED_REST";
    return letzteIstRuhe && !ohneLetzte ? [block, einzeln(letzter, `${position}.${s.steps.length}`)] : [block];
  });
  if (steps.length === 0) throw new WatchPlanValidationError("Diese Einheit hat keine Schritte für die Uhr.");
  if (nr > MAX_SCHRITTE) {
    throw new WatchPlanValidationError(`Diese Einheit hat ${nr} Schritte. Auf eine Garmin-Uhr passen höchstens ${MAX_SCHRITTE}.`);
  }

  const mitTempo = JSON.stringify(steps).includes('"PACE_ZONE"');
  return {
    workoutName: title.trim().slice(0, 80) || "Training",
    // Der Rueckbezug auf die Planzeile (lib/uhr/garminGemeinsam.ts).
    description: workoutMarker(plannedWorkoutId),
    sport: art,
    // Die Bahnlaenge kennen wir nicht: ohne Angabe passt das Training in jedes
    // Becken. Die Einheit braucht Garmin, sobald eine Pace dabei ist.
    poolLength: null,
    poolLengthUnit: mitTempo ? "METER" : null,
    workoutProvider: ANBIETER,
    workoutSourceId: ANBIETER,
    isSessionTransitionEnabled: false,
    segments: [{ segmentOrder: 1, sport: art, poolLength: null, poolLengthUnit: null, steps }],
  };
}

const einzelSchritte = (plan: WatchPlan): WatchSingleStep[] => plan.steps.flatMap((s) => (s.kind === "repeat" ? (s.steps ?? []) : [s]));

/** Was der Athlet ueber die Uebersetzung wissen muss. */
export function trainingVerluste(plan: WatchPlan): Verlust[] {
  const v: Verlust[] = [];
  const { art, statt } = ARTEN[plan.sport] ?? ARTEN.other;
  if (statt) v.push({ art: "struktur", text: `Garmin führt diese Trainingsart nicht. Auf der Uhr steht die Einheit unter «${statt}».` });
  v.push(...kraftVerluste(plan, findeUebungOffiziell));
  const weg = new Set<string>();
  for (const s of einzelSchritte(plan)) {
    const t = s.target;
    if (!t || istPause(s)) continue;
    if (art === "LAP_SWIMMING" ? t.type !== "pace" : t.type !== "heart_rate" && art !== "RUNNING" && art !== "CYCLING") {
      weg.add(t.type === "heart_rate" ? "Puls" : t.type === "power" ? "Watt" : "Pace");
    }
  }
  if (weg.size > 0) v.push({ art: "ziel-entfaellt", text: `Garmin nimmt bei dieser Trainingsart keine ${[...weg].join("- und ")}-Vorgabe an, die Schritte liegen ohne sie auf der Uhr.` });
  return v;
}

/** Was fehlt, wenn dieselbe Einheit einfacher geht; null, wenn sie schon die einfachste ist. */
export function einfacherVerlust(plan: WatchPlan): Verlust | null {
  if (istKraftFamilie(plan.sport)) {
    return {
      art: "uebung",
      text: "Garmin hat den Übungskatalog abgelehnt — die Einheit liegt als Zeitschritte mit Notizen auf der Uhr, ohne Wiederholungszähler.",
    };
  }
  if (plan.sport !== "swimming" && !einzelSchritte(plan).some((s) => s.target)) return null;
  return { art: "ziel-entfaellt", text: "Garmin hat die Zielbereiche abgelehnt — die Schritte liegen ohne Puls-, Watt- und Pace-Vorgabe auf der Uhr." };
}
