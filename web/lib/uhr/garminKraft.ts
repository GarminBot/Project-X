// Kraft auf der Garmin-Uhr — so, wie Garmin selbst ein Kraft-Workout beschreibt.
//
// ── WARUM ES DAS BRAUCHT ─────────────────────────────────────────────────────
// Bis zum 23.09.2026 ging eine Krafteinheit als Folge zeitbasierter
// "interval"-Schritte auf die Uhr: der Uebungsname stand nur in der Notiz,
// die Uhr zaehlte einen Countdown von "2:00" fuer "Kniebeuge 4 Wdh." und zeigte
// als Schrittnamen "Interval". Garmin kennt Kraft anders: jeder Schritt ist
// eine UEBUNG aus dem eigenen Katalog (category + exerciseName), endet nach
// WIEDERHOLUNGEN (endCondition "reps") statt nach Zeit, traegt optional ein
// Gewicht, und die Satzpause ist ein "rest"-Schritt. So zeigt die Uhr
// "Kniebeuge · 4 Wdh. · 55 kg", zaehlt die Wiederholungen und laeuft nach dem
// Satz in die Pause.
//
// ── QUELLEN (nichts davon ist geraten) ───────────────────────────────────────
//   - Garmins Uebungskatalog: https://connect.garmin.com/web-data/exercises/Exercises.json
//     (47 Kategorien, 1531 Uebungen; jede Kennung unten steht dort, geprueft
//     am 23.09.2026 mit scripts-freiem Abgleich in der Session, siehe
//     tests/garminKraft.test.mjs fuer die Form).
//   - Deutsche Anzeigenamen: .../web-translations/exercise_types/exercise_types_de.properties
//   - Nutzlast-Form: github.com/n1t3k/garmin-strength-api (inoffizielle
//     Dokumentation) und die Garmin-Connect-Fixtures in
//     github.com/dugganm24/workout_editor (PR 17): endCondition "reps" hat die
//     conditionTypeId 10; "recovery" als Pausentyp zeigt in der App "--", die
//     Pause ist "rest" (5); ein unbekannter exerciseName wird angenommen und
//     leer gespeichert (kein 400); Gewicht als weightValue in der Einheit
//     weightUnit (kilogram: unitId 8, factor 1000).
//
// ── WAS HIER NICHT STEHT ─────────────────────────────────────────────────────
// Keine Garmin-Kennung im Datenmodell. Der Plan (WatchPlan) bleibt
// geraeteneutral — Uebungsname als Text, Wiederholungen als Zahl — und die
// Uebersetzung in Garmins Katalog passiert beim Push, deterministisch, aus dem
// Text. So gilt sie rueckwirkend fuer jede gespeicherte Struktur, und der
// .fit-Export sowie Intervals.icu/Wahoo/COROS bleiben unberuehrt.
//
// REINE FUNKTIONEN: kein Netz, keine Datenbank.

import type { WatchPlan, WatchSingleStep, WatchSport, WatchStep } from "@/db/schema";
import type { Verlust } from "./abbildung";
import { laeuftNurMit } from "./koppel";

/** Trainingsarten, bei denen Garmin Uebungen aus dem Katalog kennt. */
export const KRAFT_FAMILIE: ReadonlySet<WatchSport> = new Set<WatchSport>(["strength", "hiit", "cardio"]);

export function istKraftFamilie(sport: WatchSport): boolean {
  return KRAFT_FAMILIE.has(sport);
}

export type GarminUebung = { category: string; exerciseName: string };

/** Umlaute, Bindestriche und Gross-/Kleinschreibung vereinheitlicht — die Muster unten stehen so. */
export function normiere(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[-–_/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Muster = [RegExp, string, string];

/**
 * Die Zuordnung: das ERSTE passende Muster gewinnt, deshalb stehen die
 * spezifischen (Bulgarian Split Squat) vor den allgemeinen (Kniebeuge).
 *
 * Aufgenommen ist, was der Coach in diesem Projekt tatsaechlich verordnet
 * (aus den Trainingstexten der Produktion abgeschrieben) plus die gaengigen
 * Nachbarn. Was nicht drinsteht, geht als Zeitschritt mit Notiz auf die Uhr —
 * und wird dem Athleten als "ohne Katalog-Eintrag" gemeldet. Lieber kein
 * Eintrag als ein falscher: "Nacken isometrisch" hat bei Garmin kein
 * Gegenstueck, und ein erfundenes wuerde auf der Uhr eine andere Uebung nennen.
 */
const UEBUNGEN: Muster[] = [
  // ── Beine: spezifisch vor allgemein ──
  // "lunge" nur als Wort: "Wiederho-lunge-n" enthaelt es auch — gemessen.
  [/bulgarian|bulgarisch|hinterer fuss erhoeht|rear foot elevated/, "LUNGE", "DUMBBELL_BULGARIAN_SPLIT_SQUAT"],
  [/split squat|split kniebeuge/, "LUNGE", "BARBELL_SPLIT_SQUAT"],
  [/(sprung|jump).*(ausfallschritt|\blunges?\b)|(ausfallschritt|\blunges?\b).*(sprung|jump)/, "PLYO", "ALTERNATING_JUMP_LUNGE"],
  [/(ausfallschritt|\blunges?\b).*(gehen|walking)|walking lunge/, "LUNGE", "WALKING_LUNGE"],
  [/(seitlich|lateral|side).*(ausfallschritt|\blunges?\b)/, "LUNGE", "SIDE_LUNGE"],
  [/ausfallschritt|\blunges?\b/, "LUNGE", "LUNGE"],
  [/pistol|einbeinige kniebeuge|single leg squat/, "SQUAT", "PISTOL_SQUAT"],
  [/goblet/, "SQUAT", "GOBLET_SQUAT"],
  [/front squat|frontkniebeuge|kniebeuge vorne/, "SQUAT", "BARBELL_FRONT_SQUAT"],
  [/sumo (squat|kniebeuge)/, "SQUAT", "SUMO_SQUAT"],
  [/overhead squat|ueberkopf kniebeuge/, "SQUAT", "OVERHEAD_SQUAT"],
  [/wall sit|wandsitz|kniebeuge an der wand/, "SQUAT", "BODY_WEIGHT_WALL_SQUAT"],
  [/wall ball/, "SQUAT", "WALL_BALL"],
  [/jump squat|sprungkniebeuge|kniebeuge.*sprung|squat jump|sprung.*kniebeuge/, "PLYO", "JUMP_SQUAT"],
  [/box jump|kastensprung|kastenaufsprung|sprung auf (die|den) (box|kasten)/, "PLYO", "BOX_JUMP"],
  [/step up|stepup|aufsteigen|aufstieg/, "SQUAT", "STEP_UP"],
  [/beinpresse|leg press/, "SQUAT", "LEG_PRESS"],
  [/(kettlebell|kugelhantel).*(kniebeuge|squat)|(kniebeuge|squat).*(kettlebell|kugelhantel)/, "SQUAT", "KETTLEBELL_SQUAT"],
  [/back squat|kniebeuge hinten|(langhantel|barbell).*(kniebeuge|squat)|(kniebeuge|squat).*(langhantel|barbell)/, "SQUAT", "BARBELL_BACK_SQUAT"],
  [/air squat|(kniebeuge|squat).*(koerpergewicht|bodyweight|eigengewicht)/, "SQUAT", "AIR_SQUAT"],
  [/kniebeuge|squat/, "SQUAT", "SQUAT"],
  // ── Hueftdominant ──
  [/(einbeinig|single leg|one leg).*(rumaenisch|romanian|rdl|kreuzheben|deadlift)|(rumaenisch|romanian|rdl|kreuzheben|deadlift).*(einbeinig|single leg|one leg)/, "DEADLIFT", "SINGLE_LEG_ROMANIAN_DEADLIFT_WITH_DUMBBELL"],
  [/rumaenisch|romanian|\brdl\b/, "DEADLIFT", "ROMANIAN_DEADLIFT"],
  [/sumo (kreuzheben|deadlift)/, "DEADLIFT", "SUMO_DEADLIFT"],
  [/trap bar|trapbar|hex bar/, "DEADLIFT", "TRAP_BAR_DEADLIFT"],
  [/kettlebell (kreuzheben|deadlift)/, "DEADLIFT", "KETTLEBELL_DEADLIFT"],
  [/(langhantel|barbell).*(kreuzheben|deadlift)|(kreuzheben|deadlift).*(langhantel|barbell)/, "DEADLIFT", "BARBELL_DEADLIFT"],
  [/kreuzheben|deadlift/, "DEADLIFT", "DEADLIFT"],
  [/hip thrust|hueftstoss/, "HIP_RAISE", "BARBELL_HIP_THRUST_WITH_BENCH"],
  [/(einbeinig|single leg).*(glute bridge|beckenheben|bruecke|bridge|hueftheben)|(glute bridge|beckenheben|bruecke|bridge|hueftheben).*(einbeinig|single leg)/, "HIP_RAISE", "SINGLE_LEG_HIP_RAISE"],
  [/glute bridge|beckenheben|beckenlift|hueftheben|hueftstrecken|\bbruecke\b|\bbridge\b/, "HIP_RAISE", "HIP_RAISE"],
  [/kettlebell swing|kugelhantel.*schwing|kb swing|\bswing\b/, "HIP_RAISE", "KETTLEBELL_SWING"],
  [/good morning/, "LEG_CURL", "GOOD_MORNING"],
  // Nordic Hamstring Curl hat bei Garmin keinen eigenen Eintrag — Beinbeugen
  // ist der naechste Verwandte, der Name bleibt in der Notiz.
  [/nordic|beinbeugen|beinbeuger|leg curl|hamstring curl/, "LEG_CURL", "LEG_CURL"],
  [/(einbeinig|single leg).*(wadenheben|calf raise)|(wadenheben|calf raise).*(einbeinig|single leg)/, "CALF_RAISE", "SINGLE_LEG_STANDING_CALF_RAISE"],
  [/(sitzend|seated).*(wadenheben|calf raise)|(wadenheben|calf raise).*(sitzend|seated)/, "CALF_RAISE", "SEATED_CALF_RAISE"],
  [/wadenheben|calf raise|wadenheber/, "CALF_RAISE", "STANDING_CALF_RAISE"],
  // ── Rumpf ──
  [/seitstuetz|side plank|seitlicher (unterarm|ellbogen)stuetz|copenhagen/, "PLANK", "SIDE_PLANK"],
  [/bergsteiger|mountain climber/, "PLANK", "MOUNTAIN_CLIMBER"],
  [/bear crawl|baerengang/, "PLANK", "BEAR_CRAWL"],
  [/(plank|stuetz).*(gestreckt|straight arm|hohe|high)|straight arm plank|high plank/, "PLANK", "STRAIGHT_ARM_PLANK"],
  [/\bplank\b|unterarmstuetz|frontstuetz|ellbogenstuetz|liegestuetz halten/, "PLANK", "PLANK"],
  [/dead bug/, "HIP_STABILITY", "DEAD_BUG"],
  [/bird dog|vierfuessler|quadruped/, "WARM_UP", "OPPOSITE_ARM_AND_LEG_BALANCE"],
  [/superman/, "HYPEREXTENSION", "SUPERMAN_FROM_FLOOR"],
  [/rueckenstrecker|rueckenstrecken|back extension|hyperextension/, "HYPEREXTENSION", "HYPEREXTENSION"],
  [/pallof/, "CORE", "CABLE_CORE_PRESS"],
  [/russian twist|russischer twist/, "CORE", "RUSSIAN_TWIST"],
  [/hollow/, "CRUNCH", "HOLLOW_ROCK"],
  [/\bl sit\b|winkelstuetz/, "CORE", "L_SIT"],
  [/sit up|situp/, "SIT_UP", "SIT_UP"],
  [/bicycle crunch|fahrrad crunch/, "CRUNCH", "BICYCLE_CRUNCH"],
  [/reverse crunch|umgekehrte crunch/, "CRUNCH", "REVERSE_CRUNCH"],
  [/crunch/, "CRUNCH", "CRUNCH"],
  [/toes to bar/, "CRUNCH", "TOES_TO_BAR"],
  [/flutter|beinschere/, "CRUNCH", "FLUTTER_KICKS"],
  [/(haengend|hanging).*(knieheben|knee raise)|(knieheben|knee raise).*(haengend|hanging)/, "LEG_RAISE", "HANGING_KNEE_RAISE"],
  [/(haengend|hanging).*(beinheben|leg raise)|(beinheben|leg raise).*(haengend|hanging)/, "LEG_RAISE", "HANGING_LEG_RAISE"],
  [/(seitlich|side lying|seitenlage).*(beinheben|leg raise)|(beinheben|leg raise).*(seitlich|seitenlage)/, "HIP_STABILITY", "SIDE_LYING_LEG_RAISE"],
  [/beinheben|leg raise/, "LEG_RAISE", "LEG_RAISE"],
  [/ab wheel|ab roller|bauchroller/, "CORE", "KNEELING_AB_WHEEL"],
  [/turkish get/, "CORE", "TURKISH_GET_UP"],
  [/inchworm|raupe/, "CORE", "INCHWORM"],
  // ── Tragen, Haengen, Griff ──
  [/farmer/, "CARRY", "FARMERS_CARRY"],
  [/overhead carry|ueberkopf tragen/, "CARRY", "OVERHEAD_CARRY"],
  [/suitcase|koffer|\bcarry\b|tragen/, "CARRY", "CARRY"],
  [/dead hang|halter haengen|an der stange haengen|bar hold|\bhaengen\b/, "CARRY", "BAR_HOLDS"],
  [/handgelenk|wrist curl/, "CURL", "DUMBBELL_WRIST_CURL"],
  // ── Druecken ──
  [/diamond|diamant/, "PUSH_UP", "DIAMOND_PUSH_UP"],
  [/pike (push|liegestuetz)/, "PUSH_UP", "PIKE_PUSH_UP"],
  [/handstand/, "PUSH_UP", "HANDSTAND_PUSH_UP"],
  [/(liegestuetz|push up|pushup).*(erhoeht|incline|schraeg|an der wand|wand)|incline push/, "PUSH_UP", "INCLINE_PUSH_UP"],
  [/(liegestuetz|push up|pushup).*(fuesse erhoeht|decline|negativ)|decline push/, "PUSH_UP", "DECLINE_PUSH_UP"],
  [/(liegestuetz|push up|pushup).*(breit|wide)|wide push/, "PUSH_UP", "WIDE_GRIP_PUSH_UP"],
  [/liegestuetz|push up|pushup/, "PUSH_UP", "PUSH_UP"],
  [/(schraeg|incline).*(bankdruecken|bench press).*(kurzhantel|dumbbell)|(kurzhantel|dumbbell).*(schraeg|incline).*(bankdruecken|bench)/, "BENCH_PRESS", "INCLINE_DUMBBELL_BENCH_PRESS"],
  [/(schraeg|incline).*(bankdruecken|bench press)|(bankdruecken|bench press).*(schraeg|incline)/, "BENCH_PRESS", "INCLINE_BARBELL_BENCH_PRESS"],
  [/(kurzhantel|dumbbell).*(bankdruecken|bench press)|(bankdruecken|bench press).*(kurzhantel|dumbbell)/, "BENCH_PRESS", "DUMBBELL_BENCH_PRESS"],
  [/(langhantel|barbell).*(bankdruecken|bench press)|(bankdruecken|bench press).*(langhantel|barbell)/, "BENCH_PRESS", "BARBELL_BENCH_PRESS"],
  [/bankdruecken|bench press/, "BENCH_PRESS", "BENCH_PRESS"],
  [/arnold press/, "SHOULDER_PRESS", "ARNOLD_PRESS"],
  [/thruster/, "SHOULDER_PRESS", "BARBELL_FRONT_SQUAT_TO_PUSH_PRESS"],
  [/push press|schwungdruecken/, "SHOULDER_PRESS", "BARBELL_PUSH_PRESS"],
  [/military press|strict press|(langhantel|barbell).*(schulterdruecken|overhead|shoulder press)|(schulterdruecken|overhead press|shoulder press).*(langhantel|barbell)/, "SHOULDER_PRESS", "OVERHEAD_BARBELL_PRESS"],
  [/schulterdruecken|overhead press|shoulder press|ueberkopfdruecken|frontdruecken/, "SHOULDER_PRESS", "DUMBBELL_SHOULDER_PRESS"],
  [/(bench|bank).*dip|dip.*(bench|bank)/, "TRICEPS_EXTENSION", "BENCH_DIP"],
  [/\bdips?\b/, "TRICEPS_EXTENSION", "BENCH_DIP"],
  [/trizeps|triceps/, "TRICEPS_EXTENSION", "TRICEPS_PRESSDOWN"],
  [/seitheben|lateral raise/, "LATERAL_RAISE", "BENT_OVER_LATERAL_RAISE"],
  [/frontheben|front raise/, "LATERAL_RAISE", "FRONT_RAISE"],
  [/face pull/, "ROW", "FACE_PULL"],
  // ── Ziehen ──
  // "Klimmzuege" (Mehrzahl, ue aus ü) enthaelt "klimmzug" nicht.
  [/chin up|chinup|klimmz(ug|uege).*untergriff|untergriff.*klimmz(ug|uege)/, "PULL_UP", "CHIN_UP"],
  [/latzug|latziehen|lat pulldown|pulldown/, "PULL_UP", "LAT_PULLDOWN"],
  [/klimmz(ug|uege)|pull up|pullup/, "PULL_UP", "PULL_UP"],
  [/inverted row|umgekehrtes rudern|australian pull/, "ROW", "INVERTED_ROW"],
  [/(trx|schlingen|ring).*(rudern|row)|(rudern|row).*(trx|schlingen|ring)/, "ROW", "TRX_INVERTED_ROW"],
  [/(kabelzug|zugapparat|seated|sitzend|cable).*(rudern|row)|(rudern|row).*(kabelzug|zugapparat|seated|sitzend|cable)/, "ROW", "SEATED_CABLE_ROW"],
  [/(vorgebeugt|bent over|langhantel|barbell).*(rudern|row)|(rudern|row).*(vorgebeugt|bent over|langhantel|barbell)/, "ROW", "BENT_OVER_ROW_WITH_BARBELL"],
  [/(kurzhantel|dumbbell|einarmig|one arm|single arm).*(rudern|row)|(rudern|row).*(kurzhantel|dumbbell|einarmig|one arm|single arm)/, "ROW", "DUMBBELL_ROW"],
  // Rudern am Geraet ist Ausdauer, keine Katalog-Uebung — ausgenommen.
  [/(?<!(?:ergo|maschine|geraet|machine)\s)\b(rudern|row)\b(?!\s*(?:ergo|maschine|geraet|machine|erg\b))/, "ROW", "ROW"],
  [/hammer curl/, "CURL", "DUMBBELL_HAMMER_CURL"],
  [/(langhantel|barbell).*(curl|bizeps)|(curl|bizeps).*(langhantel|barbell)/, "CURL", "BARBELL_BICEPS_CURL"],
  [/bizeps|biceps|\bcurl/, "CURL", "DUMBBELL_BICEPS_CURL"],
  // ── Ganzkoerper, Kondition, Sprung ──
  [/burpee/, "TOTAL_BODY", "BURPEE"],
  [/seilspringen|sprungseil|jump rope|skipping/, "CARDIO", "JUMP_ROPE"],
  [/hampelmann|jumping jack/, "CARDIO", "JUMPING_JACKS"],
  [/tiefensprung|depth jump|drop jump/, "PLYO", "DEPTH_JUMP"],
  [/skater/, "PLYO", "LATERAL_LEAP_AND_HOP"],
  [/medizinball.*(slam|werfen|wurf)|ball slam/, "PLYO", "MEDICINE_BALL_SLAM"],
  [/battle rope/, "BATTLE_ROPE", "BATTLE_ROPE"],
  [/clean and jerk|stossen/, "OLYMPIC_LIFT", "CLEAN_AND_JERK"],
  [/power clean|umsetzen|\bclean\b/, "OLYMPIC_LIFT", "BARBELL_POWER_CLEAN"],
  [/snatch|reissen/, "OLYMPIC_LIFT", "SNATCH"],
  // ── Huefte, Band, Aufwaermen ──
  [/clamshell|clam shell|muschel/, "BANDED_EXERCISES", "CLAM_SHELLS"],
  [/monster walk|band walk|seitliches gehen mit band|lateral walk/, "HIP_STABILITY", "LATERAL_WALKS_WITH_BAND_AT_ANKLES"],
  [/fire hydrant|feuerhydrant/, "HIP_STABILITY", "FIRE_HYDRANT_KICKS"],
  [/adduktion|adduktoren|adductor/, "HIP_STABILITY", "STANDING_ADDUCTION"],
  [/abduktion|abduktoren|abductor/, "HIP_STABILITY", "STANDING_HIP_ABDUCTION"],
  [/armkreisen|arm circle/, "WARM_UP", "ARM_CIRCLES"],
  [/beinschwingen|beinschwuenge|leg swing/, "WARM_UP", "FORWARD_AND_BACKWARD_LEG_SWINGS"],
  [/katze kuh|cat cow|cat camel/, "WARM_UP", "STRETCH_CAT_COW"],
  [/walkout|walk out/, "WARM_UP", "WALKOUT"],
  [/nackenkreisen|neck rotation/, "WARM_UP", "NECK_ROTATIONS"],
];

/** Die Garmin-Uebung zu einem Schrittnamen — oder null, wenn der Katalog nichts Passendes hat. */
export function findeUebung(text: string | null | undefined): GarminUebung | null {
  if (!text) return null;
  const t = normiere(text);
  for (const [muster, category, exerciseName] of UEBUNGEN) {
    if (muster.test(t)) return { category, exerciseName };
  }
  return null;
}

/**
 * Wiederholungen je Satz aus dem Schrittnamen: "5 Wdh.", "8-12 Wdh." (die
 * untere Zahl), "3x5" (die ZWEITE Zahl — Saetze mal Wiederholungen),
 * "10 kontrollierte Wiederholungen", "6 reps". Nichts bei Zeitangaben
 * ("3x60s", "45 Sek") und nichts bei Gewicht ("55 kg").
 */
export function repsAusText(text: string | null | undefined): number | null {
  if (!text) return null;
  // NICHT normiere(): die nimmt Bindestriche heraus, und aus "8-12 Wdh."
  // wuerde "8 12 Wdh." — dann traefe die 12 statt der 8 (gemessen).
  const t = text.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
  // "N x M" mit M als Wiederholungen — sofern M keine Zeit oder Strecke ist.
  const nxm = t.match(/(?<![\d,.:])\d{1,2}\s*[x×]\s*(\d{1,3})(?![\d,.:])(?!\s*(?:s\b|sek|sec|min|m\b|km|kg))/);
  if (nxm) return Number(nxm[1]);
  // "M Wdh." / "M-N Wdh." / "M reps" / "M (Adjektiv) Wiederholungen"
  const wdh = t.match(/(?<![\d,.:])(\d{1,3})(?:\s*[-–]\s*\d{1,3})?\s*(?:[a-z]+\s+)?(?:wdh|wiederholung|wiederholungen|reps?\b|rep\b)/);
  if (wdh) return Number(wdh[1]);
  // "x5" am Anfang oder nach Leerzeichen: "Kniebeuge x5"
  const x = t.match(/(?:^|\s)[x×]\s*(\d{1,3})(?![\d,.:])(?!\s*(?:s\b|sek|sec|min|m\b|km|kg))/);
  if (x) return Number(x[1]);
  return null;
}

/** Gewicht in kg aus dem Schrittnamen: "55 kg", "55-kg-Klasse", "22,5 kg". */
export function gewichtAusText(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = text.toLowerCase().match(/(?<![\d,.])(\d{1,3}(?:[.,]\d)?)\s*-?\s*kg\b/);
  if (!m) return null;
  const kg = Number(m[1].replace(",", "."));
  return Number.isFinite(kg) && kg > 0 ? kg : null;
}

// ── Garmins Nutzlast-Bausteine (siehe Quellen im Kopf) ────────────────────────
export const GARMIN_REPS = { conditionTypeId: 10, conditionTypeKey: "reps", displayOrder: 10, displayable: true } as const;
export const GARMIN_REST = { stepTypeId: 5, stepTypeKey: "rest", displayOrder: 5 } as const;
export const GARMIN_KILOGRAMM = { unitId: 8, unitKey: "kilogram", factor: 1000.0 } as const;

type RohSchritt = Record<string, unknown> & { type?: string; workoutSteps?: RohSchritt[] };

/** Wiederholungen eines Schritts: das Feld zuerst, sonst der Text. */
export function repsFuer(step: WatchSingleStep): number | null {
  if (typeof step.reps === "number" && Number.isInteger(step.reps) && step.reps > 0) return step.reps;
  return repsAusText(step.description);
}

/** Gewicht eines Schritts: das Feld zuerst, sonst der Text. */
export function gewichtFuer(step: WatchSingleStep): number | null {
  if (typeof step.gewichtKg === "number" && Number.isFinite(step.gewichtKg) && step.gewichtKg > 0) return step.gewichtKg;
  return gewichtAusText(step.description);
}

function bereichereEinzeln(roh: RohSchritt, step: WatchSingleStep): RohSchritt {
  const neu: RohSchritt = { ...roh };
  // Die Satzpause heisst bei Garmin "rest". "recovery" ist der Lauf-Begriff;
  // in einem Kraft-Workout zeigt die App dafuer "--".
  if (step.stepType === "recovery" || step.stepType === "rest") {
    neu.stepType = { ...GARMIN_REST };
    return neu;
  }
  // Der reine Name zuerst (seit 23.09.2026 ein eigenes Feld), sonst die
  // Uhr-Beschriftung — aeltere Strukturen tragen nur die.
  const uebung = findeUebung(step.uebung) ?? findeUebung(step.description);
  if (uebung) {
    neu.category = uebung.category;
    neu.exerciseName = uebung.exerciseName;
  }
  if (step.stepType === "interval") {
    const reps = repsFuer(step);
    if (reps) {
      neu.endCondition = { ...GARMIN_REPS };
      neu.endConditionValue = reps;
    }
    const kg = gewichtFuer(step);
    if (kg) {
      neu.weightValue = kg;
      neu.weightUnit = { ...GARMIN_KILOGRAMM };
      neu.weightDisplayUnit = { ...GARMIN_KILOGRAMM };
    }
  }
  return neu;
}

const istPause = (s: WatchSingleStep | undefined) => s?.stepType === "rest" || s?.stepType === "recovery";

/**
 * Darf die Uhr die Pause nach dem LETZTEN Satz des Blocks `i` weglassen?
 *
 * Garmins `skipLastRestStep` streicht genau diese eine Pause, nicht die
 * zwischen den Saetzen. Bis zum 09.10.2026 stand es an JEDEM Block mit Pause
 * am Ende — die Uhr sprang nach dem letzten Satz einer Uebung sofort in den
 * ersten Satz der naechsten, und die Zeit zum Umbauen und Erholen lief als
 * Satz mit. Bei Fynns Einheit vom 05.10. (je 2 Saetze) fehlte so nach jeder
 * Uebung die Pause; Garmin meldete den ersten Satz von Bulgarian Split Squat
 * mit 297 s und den der Nordic Curls mit 200 s, den zweiten je mit 64 s.
 *
 * Wegfallen darf sie nur, wo sie nichts trennt: am Ende, wenn hoechstens noch
 * der Ausklang folgt, und vor einer eigenen Pause, sonst stuenden zwei
 * hintereinander.
 */
export function letztePauseEntfaellt(steps: WatchStep[], i: number): boolean {
  const danach = steps.slice(i + 1).flatMap((s) => (s.kind === "repeat" ? (s.steps ?? []) : [s]));
  if (istPause(danach[0])) return true;
  return !danach.some((s) => !istPause(s) && s.stepType !== "cooldown");
}

/**
 * Reichert das vom SDK gebaute Roh-Payload mit Garmins Kraft-Feldern an —
 * Schritt fuer Schritt parallel zum Plan, dessen Reihenfolge und
 * Verschachtelung das SDK unveraendert uebernimmt.
 *
 * Gibt ein NEUES Objekt zurueck; das Eingangs-Payload bleibt unangetastet
 * (der Rueckfall ohne Katalog baut ohnehin neu).
 */
export function bereichereKraftPayload<T extends { workoutSegments?: unknown }>(payload: T, plan: WatchPlan): T {
  const segmente = payload.workoutSegments;
  if (!Array.isArray(segmente) || segmente.length === 0) return payload;
  const segment = segmente[0] as { workoutSteps?: RohSchritt[] };
  const roh = segment.workoutSteps ?? [];
  const neu = roh.map((r, i) => {
    const step = plan.steps[i] as WatchStep | undefined;
    if (!step) return r;
    if (step.kind === "repeat") {
      const kinder = (r.workoutSteps ?? []).map((k, j) => (step.steps[j] ? bereichereEinzeln(k, step.steps[j]) : k));
      return {
        ...r,
        workoutSteps: kinder,
        // Auch false ausdruecklich, statt das Feld wegzulassen: laut Garmins
        // Forum laesst der Workout-Editor die letzte Pause bei neuen Workouts
        // inzwischen von selbst weg. Ob der Server ein fehlendes Feld genauso
        // liest, ist nicht belegt.
        ...(istPause(step.steps[step.steps.length - 1]) ? { skipLastRestStep: letztePauseEntfaellt(plan.steps, i) } : {}),
      };
    }
    return bereichereEinzeln(r, step);
  });
  return { ...payload, workoutSegments: [{ ...segment, workoutSteps: neu }, ...segmente.slice(1)] };
}

/**
 * Was der Athlet ueber die Uebersetzung wissen muss: welche Belastungsschritte
 * KEINEN Katalog-Eintrag haben (sie laufen als Zeitschritt mit Notiz) —
 * eine Meldung, mit den Namen. `finde`: die Training API kennt weniger
 * Uebungen als die Garmin-Connect-Seite (lib/uhr/garminTraining.ts).
 */
export function kraftVerluste(plan: WatchPlan, finde: (text: string | null | undefined) => GarminUebung | null = findeUebung): Verlust[] {
  if (!istKraftFamilie(plan.sport)) return [];
  const ohne: string[] = [];
  const pruefe = (s: WatchSingleStep) => {
    if (s.stepType !== "interval") return;
    const name = s.uebung?.trim() || s.description?.trim();
    if (!name || laeuftNurMit(name) || finde(name) || finde(s.description)) return;
    const kurz = name.split(/[:,(–—-]/)[0].trim().slice(0, 30) || name.slice(0, 30);
    if (!ohne.includes(kurz)) ohne.push(kurz);
  };
  for (const s of plan.steps) {
    if (s.kind === "repeat") s.steps.forEach(pruefe);
    else pruefe(s);
  }
  if (ohne.length === 0) return [];
  return [
    {
      art: "uebung",
      text: `${ohne.length === 1 ? "Eine Übung hat" : `${ohne.length} Übungen haben`} keinen Eintrag in Garmins Übungskatalog und ${ohne.length === 1 ? "läuft" : "laufen"} als Zeitschritt mit Notiz: ${ohne.join(", ")}.`,
    },
  ];
}
