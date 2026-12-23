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
// ── AUS DEM SCHRITTNAMEN GELESEN ───────────────────────────────────────────
// Schwimmstil, Hilfsmittel, Anstrengung, Abgangszeit, Trittfrequenz und Haltung
// haben im Plan kein eigenes Feld, das Modell schreibt sie in den Namen ("Beine
// mit Brett", "85-95 U/min"). Als Angabe geht nur mit, was EINDEUTIG dasteht:
// eine falsche Vorgabe waere schlimmer als keine. Der ganze Name steht ohnehin
// in der Notiz, dort liest der Athlet auch den Rest (etwa die Schrittfrequenz
// beim Laufen).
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
import { findeUebung, gewichtFuer, istKraftFamilie, kraftVerluste, letztePauseEntfaellt, normiere, repsFuer, type GarminUebung } from "./garminKraft";
import { kadenzBaender } from "./zielPlausibilitaet";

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

/**
 * Fuer Namen, die auch Alltagswoerter sind ("Baum", "Boot"): nur am Anfang oder
 * als naechste Station einer Folge, nicht mitten im Satz.
 */
const station = (namen: string) => new RegExp(`(?:^ *|[,;:+.(>] *|\\b(?:und|dann|zu|oder) )(?:${namen})\\b`);
/** "Krieger 2" — nicht "Krieger 1 Min" und nicht "Krieger 1 und 2". */
const OHNE_EINHEIT = "(?! ?(?:min|sek|s|x|mal|atemzuege?|wdh)\\b)";
const krieger = (nr: string) =>
  new RegExp(`\\b(?:krieger|warrior|virabhadrasana) (?:${nr})\\b${OHNE_EINHEIT}(?!,? ?(?:und |bis |oder )?(?:[123]|i{1,3})\\b${OHNE_EINHEIT})`);

/**
 * Yoga und Pilates: die gaengigen Haltungen, damit die Uhr zeigt, was gemeint
 * ist. Gesucht wird im vereinheitlichten Text (normiere), Spezielles vor
 * Allgemeinem. Was hier fehlt, bleibt ein Zeitschritt mit Notiz: eine aehnliche
 * Haltung auf dem Display waere die falsche.
 */
const HALTUNGEN: [RegExp, string, string][] = [
  // ── Hund, Katze, Kind ──
  [/(?:dreibeinig|einbeinig|three legged|one legged)\w* (?:herabschau\w* )?(?:hund|down(?:ward)?(?: facing)? dog)|down dog split/, "POSE", "DOWN_DOG_SPLIT"],
  [/(?:herabschau|abwaerts ?schau|nach unten schau)\w* hund|down(?:ward)?(?: facing)? dog|adho mukha svanasana/, "POSE", "DOWNWARD_FACING_DOG"],
  [/(?:heraufschau|aufwaerts ?schau|nach oben schau)\w* hund|up(?:ward)?(?: facing)? dog|urdhva mukha svanasana/, "POSE", "UP_DOG"],
  [/\bwelpe\w*|puppy pose/, "POSE", "EXTENDED_PUPPY"],
  [/katze (?:und )?kuh|cat (?:and )?cow|cat camel/, "CORE", "CAT_COW"],
  [/kuhgesicht|cow face|gomukhasana/, "POSE", "COW_FACE"],
  [/\bkatze\b|katzenbuckel|\bcat pose\b/, "POSE", "CAT"],
  [station("kuh|kuhhaltung|cow pose"), "POSE", "COW"],
  [/kind(?:e?s|er)?(?:haltung|stellung|position|pose)|(?:haltung|stellung) des kindes|child.{0,2} pose|balasana/, "POSE", "CHILDS"],
  // ── Rueckbeugen und Umkehrhaltungen ──
  [/(?:baby|kleine) ?(?:kobra|cobra)/, "POSE", "BABY_COBRA"],
  [/\b(?:kobra|cobra)\b|bhujangasana/, "HYPEREXTENSION", "COBRA"],
  [/\bsphinx\b/, "POSE", "SPHINX"],
  [/heuschrecke|locust pose|sh?alabhasana/, "POSE", "LOCUST"],
  [/radhaltung|^rad$|wheel pose|urdhva dhanurasana/, "POSE", "WHEEL"],
  [station("bogen|bogenhaltung|bow pose|dhanurasana"), "POSE", "BOW"],
  [/schulterstand|shoulder ?stand|sarvangasana/, "POSE", "SHOULDER_STAND"],
  [station("pflug|pflughaltung|plow pose|halasana"), "POSE", "PLOW"],
  [/(?:einbeinig|one leg|single leg)\w* (?:schulter|shoulder )?(?:bruecke|bridge)/, "PLANK", "BRIDGE_ONE_LEG_BRIDGE"],
  [/\b(?:schulter|shoulder )?(?:bruecke|bridge)\b|setu bandha\w*|beckenheben/, "POSE", "BRIDGE"],
  [station("fisch|fischhaltung|fish pose|matsyasana"), "POSE", "FISH"],
  // ── Stand ──
  [/(?:friedvoll|friedlich|umgekehrt)\w* krieger|(?:peaceful|reverse) warrior/, "POSE", "PEACEFUL_WARRIOR"],
  [/demuetig\w* krieger|(?:humble|devotional) warrior/, "POSE", "DEVOTIONAL_WARRIOR"],
  [krieger("3|iii|drei|three"), "POSE", "WARRIOR_THREE"],
  [krieger("2|ii|zwei|two"), "POSE", "WARRIOR_TWO"],
  [krieger("1|i|eins|one"), "POSE", "WARRIOR_ONE"],
  [/(?:gedreht\w*|revolved) (?:dreieck|triangle)\w*/, "POSE", "REVOLVED_TRIANGLE"],
  [/\bdreieck(?:shaltung)?\b|triangle pose|trikonasana/, "POSE", "TRIANGLE"],
  [/seitlich\w* winkel|seitwinkel|side angle|parsvakonasana/, "POSE", "EXTENDED_SIDE_ANGLE"],
  [/(?:gedreht\w*|revolved) (?:halbmond|half moon)/, "POSE", "REVOLVED_HALF_MOON"],
  [/\bhalbmond\b|half moon|ardha chandrasana/, "POSE", "HALF_MOON"],
  [station("baum|baumhaltung|tree pose|vrksasana|vrikshasana"), "POSE", "TREE"],
  [station("adler|adlerhaltung|eagle pose|garudasana"), "POSE", "EAGLE"],
  [station("stuhl(?! yoga)|stuhlhaltung|chair pose|utkatasana"), "POSE", "CHAIR"],
  [station("berg|berghaltung|mountain pose|tadasana"), "POSE", "MOUNTAIN"],
  [/girlande|yog[ai] ?hocke|garland pose|malasana/, "POSE", "SQUAT_PALM_PRESS"],
  // ── Ausfallschritt und Huefte ──
  [/tief\w* ausfallschritt\b[^,;]*(?:drehung|twist)|low lunge twist/, "POSE", "LOW_LUNGE_TWIST"],
  [/laeufer ?ausfallschritt|runner.{0,2} lunge/, "POSE", "RUNNERS_LUNGE"],
  [/hoh\w* ausfallschritt|(?:high|crescent) lunge/, "POSE", "HIGH_LUNGE"],
  [/tief\w* ausfallschritt|low lunge|anjaneyasana/, "POSE", "LOW_LUNGE"],
  [/seitlich\w* ausfallschritt|side lunge/, "POSE", "WIDE_SIDE_LUNGE"],
  [station("taube|taubenhaltung|pigeon(?: pose)?|(?:eka pada raja)?kapotasana"), "POSE", "ONE_LEGGED_PIGEON"],
  [/eidechse|lizard/, "POSE", "LIZARD"],
  [/stehspagat|standing split/, "POSE", "STANDING_SPLIT"],
  [/\bspagat\b|hanumanasana/, "POSE", "FULL_SPLIT"],
  // ── Vorbeugen ──
  [/kopf (?:zum|ans) knie|head to knee|janu sirsasana/, "POSE", "HEAD_TO_KNEE"],
  [/halbe\w* (?:stehende\w* )?(?:vorbeuge|vorwaertsbeuge)|half ?way lift|ardha uttanasana/, "POSE", "STANDING_FORWARD_BEND_HALFWAY_UP"],
  [/(?:vorbeuge|vorwaertsbeuge) im graetschstand|prasarita(?: padottanasana)?/, "POSE", "STANDING_WIDE_LEG_FORWARD_BEND"],
  [/(?:vorbeuge|vorwaertsbeuge) im graetschsitz|\bgraetschsitz|upavistha(?: konasana)?/, "POSE", "SEATED_WIDE_LEG_FORWARD_BEND"],
  [/sitzende\w* (?:vorbeuge|vorwaertsbeuge)|(?:vorbeuge|vorwaertsbeuge) im (?:lang)?sitz\w*|seated forward (?:bend|fold)|paschimottanasana/, "POSE", "SEATED_LONG_LEG_FORWARD_BEND"],
  [/stehende\w* (?:vorbeuge|vorwaertsbeuge)|(?:vorbeuge|vorwaertsbeuge) im stehen|standing forward (?:bend|fold)|uttanasana/, "POSE", "STANDING_FORWARD_BEND"],
  [/\bvorbeuge|\bvorwaertsbeuge|forward fold/, "MOVE", "FORWARD_FOLD"],
  // ── Sitzen und Liegen ──
  [/(?<!(?:liegend\w*|reclin\w*|supta) )(?:schmetterling|butterfly|bound angle|baddha konasana)|schustersitz/, "POSE", "BOUND_ANGLE"],
  [station("boot|bootshaltung|boat pose|navasana"), "POSE", "BOAT"],
  [/drehsitz|sitzende\w* (?:wirbelsaeulen ?)?(?:drehung|rotation)|(?:drehung|rotation) im sitz\w*|seated twist|matsyendrasana/, "MOVE", "SEATED_TWIST"],
  [/liegende\w* (?:wirbelsaeulen ?)?(?:drehung|rotation)|(?:drehung|rotation) (?:im liegen|in rueckenlage)|supine (?:spinal )?twist|\bkrokodil/, "POSE", "SUPINE_SPINAL_TWIST"],
  [/wirbelsaeulen ?(?:drehung|rotation)|spin(?:e|al) twist/, "MOVE", "SPINAL_TWIST"],
  [/\bfaden\b[^,;]*nadel\w*|thread the needle/, "POSE", "THREAD_THE_NEEDLE"],
  [/supta padangusthasana|reclined hand to/, "POSE", "RECLINED_HAND_TO_FOOT"],
  [/sh?avasana|totenstellung|corpse pose|(?:schluss|end)entspannung/, "POSE", "CORPSE"],
  // ── Stuetz ──
  [/leg pull back/, "PLANK", "REVERSE_PLANK_WITH_LEG_PULL"],
  [/leg pull (?:front|down)/, "PLANK", "PLANK_WITH_LEG_LIFT"],
  [/(?:umgekehrt\w*|reverse) (?:planke?|brett)\b|purvottanasana|rueckstuetz/, "POSE", "UPWARD_FACING_PLANK"],
  [/chaturanga(?: dandasana)?|tiefe\w* (?:planke?|brett)\b/, "POSE", "FOUR_LIMBED_STAFF"],
  [/unterarmstuetz|(?:unterarm|forearm|dolphin|delfin) ?planke?\b/, "POSE", "DOLPHIN_PLANK"],
  [/seitstuetz|(?:seitlich\w*|side) (?:planke?|brett|stuetz)\b|vasisthasana/, "PLANK", "SIDE_PLANK"],
  [/\b(?:planke?|brett(?:haltung|position|stellung)?|liegestuetz(?:haltung|position|stellung))\b/, "PLANK", "PLANK"],
  [station("stabhaltung|staff pose|dandasana"), "POSE", "STAFF"],
  [/\bdel(?:f|ph)in(?:haltung)?\b|dolphin pose/, "POSE", "DOLPHIN"],
  [/bird ?dog|vierfuessler\w*[^;]*diagonal|diagonal[^;]*vierfuessler/, "CORE", "ARM_AND_LEG_EXTENSION_ON_KNEES"],
  // ── Pilates ──
  [/\bhundert(?:er)?\b|\bhundreds?\b/, "CORE", "THE_HUNDRED"],
  [/(?:half|halber) roll up/, "MOVE", "HALF_ROLL_UP"],
  [/\broll up\b|^aufrollen\b/, "CORE", "ROLL_UP"],
  [/\broll down\b|^abrollen\b/, "MOVE", "ROLL_DOWN"],
  [/\broll over\b/, "CORE", "ROLL_OVER"],
  [/rolling like a ball|roll\w* wie ein ball/, "CORE", "ROLLING"],
  [/double leg stretch/, "CORE", "DOUBLE_LEG_STRETCH"],
  [/single leg stretch/, "CORE", "SINGLE_LEG_STRETCH"],
  [/\b(?:single )?leg circles?\b|\bbeinkreise\w*/, "CORE", "SINGLE_LEG_CIRCLES"],
  [/criss ?cross/, "CORE", "CRISS_CROSS"],
  [/\bscissors?\b|\bschere\b/, "CORE", "SCISSORS"],
  [/\bbicycle\b/, "CORE", "BICYCLE"],
  [/\bswan(?: dive)?\b|\bschwan\b/, "CORE", "SWAN"],
  [/\bswimming\b|\bschwimmer\b/, "CORE", "SWIMMING"],
  [/\bteaser\b/, "CORE", "TEASER"],
  [/corkscrew|korkenzieher/, "CORE", "CORKSCREW"],
  [/\bneck pull\b/, "CORE", "NECK_PULL"],
  [/\bsaw\b|\bsaege\b/, "MOVE", "SAW"],
  [/spine stretch(?: forward)?/, "MOVE", "SPINE_STRETCH_FORWARD"],
  [/mermaid|meerjungfrau/, "MOVE", "MERMAID_STRETCH"],
  [/\bknee folds?\b/, "CORE", "KNEE_FOLDS"],
  [/pelvic clocks?|beckenuhr/, "CORE", "PELVIC_CLOCKS"],
  [/\bclams?\b|clam ?shells?|\bmuschel\b/, "HIP_RAISE", "CLAMS"],
  [/\bliegestuetz(?:e|en)?\b|\bpush ?ups?\b/, "PUSH_UP", "PILATES_PUSHUP"],
];
/** Was gedehnt oder geatmet wird, zaehlt nur ohne Haltung: "Taube, Piriformis dehnen" ist die Taube. */
const DEHNEN_UND_ATMEN: [RegExp, string, string][] = [
  [/piriformis/, "MOVE", "PIRIFORMIS_STRETCH"],
  [/(?:psoas|hueftbeuger|hip flexor) ?(?:dehn|stretch)/, "MOVE", "PSOAS_LUNGE_STRETCH"],
  [/(?:beinrueckseiten?|oberschenkelrueckseiten?|beinbeuger|hamstrings?) ?(?:dehn|stretch)/, "MOVE", "HAMSTRING_STRETCH"],
  [/hueft(?:en)? ?(?:dehnung|dehnen|oeffner|oeffnung)|hip (?:stretch|opener)/, "MOVE", "HIP_STRETCH"],
  [/stehende\w* seitbeuge|seitbeuge im stehen|standing side (?:stretch|bend)/, "MOVE", "STANDING_SIDE_STRETCH"],
  [/sitzende\w* seitbeuge|seitbeuge im (?:schneider)?sitz\w*|seated side bend/, "POSE", "SEATED_EASY_SIDE_BEND"],
  [/\bseitbeuge|\bseitneigung/, "MOVE", "LATERAL_FLEXION"],
  [/bauchatmung|zwerchfellatmung|belly breath/, "MOVE", "BELLY_BREATHING"],
  [/(?:flanken|rippen|brustkorb)atmung|ribcage breath/, "MOVE", "RIBCAGE_BREATHING"],
  [/\barmkreis\w*|\barm circles?\b/, "LATERAL_RAISE", "ARM_CIRCLES"],
];
/** Ausgangslagen erst, wenn sonst nichts dasteht: "Schneidersitz, Bauchatmung" ist die Atmung. */
const AUSGANGSLAGEN: [RegExp, string, string][] = [
  [station("vierfuessler\\w*|all fours"), "POSE", "ALL_FOURS"],
  [station("tisch|tischhaltung"), "POSE", "TABLE_TOP"],
  [station("schneidersitz|easy pose|sukhasana"), "POSE", "EASY_SEATED"],
  [station("fersensitz|donnerkeil|vajrasana"), "POSE", "THUNDERBOLT"],
  [station("heldensitz|hero.{0,2} pose|virasana"), "POSE", "HEROS"],
  [station("langsitz"), "POSE", "STAFF"],
];

/** Die Haltung zu einem Text — null, wenn keine dasteht oder eine ganze Folge. */
export function findeHaltung(text: string | null | undefined): GarminUebung | null {
  if (!text) return null;
  const voll = normiere(text);
  for (const liste of [HALTUNGEN, DEHNEN_UND_ATMEN, AUSGANGSLAGEN]) {
    let rest = voll;
    const treffer: GarminUebung[] = [];
    for (const [muster, category, exerciseName] of liste) {
      if (!muster.test(rest)) continue;
      treffer.push({ category, exerciseName });
      // Was gelesen ist, faellt heraus: "Babykobra" ist nicht auch noch eine Kobra.
      rest = rest.replace(new RegExp(muster, "g"), " ");
    }
    if (treffer.length > 0) return treffer.length === 1 ? treffer[0] : null;
  }
  return null;
}

const haltungFuer = (step: WatchSingleStep, sport: WatchSport): GarminUebung | null =>
  (sport === "yoga" || sport === "pilates") && !istPause(step) ? (findeHaltung(step.uebung) ?? findeHaltung(step.description)) : null;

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
/** Lange Texte kuerzen wir selbst: an einer Stelle, die wir kennen, und nie mitten in einem Emoji. */
const text = (t: string | null | undefined, max: number) => t?.trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, "") || null;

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

/**
 * Die Trittfrequenz neben dem Watt- oder Pulsziel. Nur auf dem Rad, und nur bei
 * genau einem Band im Namen: "um 90 U/min" waere als Vorgabe ein Piepton bei
 * jeder Umdrehung daneben.
 */
function trittfrequenz(step: WatchSingleStep, art: TrainingsArt): Schritt {
  if (art !== "CYCLING") return {};
  const name = (step.description ?? "").replace(/Trittfrequenz:?/gi, "Kadenz").replace(/(\d)\s*bis\s*(\d)/g, "$1-$2");
  const baender = [...kadenzBaender(name)].map((b) => b.split("-").map(Number));
  const [u, o] = baender.length === 1 ? baender[0] : [0, 0];
  if (u < 40 || o > 150 || u >= o) return {};
  return { secondaryTargetType: "CADENCE", secondaryTargetValueLow: u, secondaryTargetValueHigh: o };
}

// ── Im Becken ──────────────────────────────────────────────────────────────

const VERNEINT = /\b(?:ohne|kein(?:e[nrms]?)?|nicht|statt)\b[^,;.:()]*?(?=[,;.:()]|$| (?:mit|sondern|aber|dafuer|nur|dann)\b)/g;
/** Der Schrittname zum Lesen: vereinheitlicht und ohne das, was er ausschliesst ("ohne Flossen", "statt Kraul"). */
const lesbar = (t: string | null | undefined): string =>
  normiere(
    (t ?? "")
      .replace(/\s[-–—]\s/g, ", ")
      // "1:55/100 m" ist eine Pace, keine zweite Strecke.
      .replace(/(\d|min)\s*\/\s*100\s*m\b/gi, "$1"),
  ).replace(VERNEINT, " ");

const STILE: [RegExp, string][] = [
  [/(?<!ruecken)kraul|freistil|freestyle|front crawl/, "FREESTYLE"],
  [/\bruecken(?!strecker|lage|muskel|schonend|freundlich)|backstroke/, "BACKSTROKE"],
  [/(?<!\b(?:vor|an|ueber) der )\bbrust(?!kraul|korb|bein\b|muskel|wirbel)|breaststroke/, "BREASTSTROKE"],
  // "3 Delfinkicks nach jeder Wende" gehoert zum Abstoss, auch beim Kraulen.
  [/(?<!\b\d )del(?:f|ph)in(?! ?kicks? (?:nach|ab|an) (?:der|jeder)\b)|schmetterling|butterfly/, "BUTTERFLY"],
];
const LAGEN = /\blagen(?:schwimmen)?\b/;
/** Nur gross und hinter einer Strecke: "im" ist sonst ein Wort, und "IM-Tempo" meint den Ironman. */
const LAGEN_IM = /\d\s*(?:m|er)?\s*\bIM\b(?!\s*-?\s*(?:Tempo|Pace|Renn|Distanz|Bike|Marathon|\d))/;
const GEMISCHT = /(?<!tempo )\bgemischt(?!\w* tempo)|\b(?:verschiedene|wechselnde)\w* (?:lagen|stile|schwimmarten)\b/;
const IM_WECHSEL = /\bim wechsel\b|\babwechselnd\b/;
const FREIE_WAHL =
  /\b(?:schwimm)?(?:stil|art|lage) (?:nach (?:\w+ )?wahl|frei|egal|beliebig)\b|\bbeliebige\w* (?:schwimm)?(?:stil|art|lage)\b|\bfreie (?:stil)?wahl\b/;
const ARME_UND_BEINE = /\barm(?:e|en|zug)? (?:und )?bein|\bbein(?:e|en|schlag)? (?:und )?arm/;

/** Der Schwimmstil — nur, wenn einer eindeutig dasteht. */
function schlag(name: string, original: string): string | null {
  const stile = STILE.filter(([m]) => m.test(name)).map(([, stil]) => stil);
  if (GEMISCHT.test(name)) return stile.length === 1 || ARME_UND_BEINE.test(name) ? null : "MIXED";
  if (stile.length > 1 && stile.length < 4 && IM_WECHSEL.test(name)) return "MIXED";
  if (LAGEN.test(name) || LAGEN_IM.test(original)) return stile.length === 0 || stile.length === 4 ? "IM" : null;
  if (stile.length === 0 && FREIE_WAHL.test(name)) return "CHOICE";
  return stile.length === 1 ? stile[0] : null;
}

/**
 * "50 m Kraulbeine, 50 m Kraul" oder "letzte 25 m schnell": die Angabe gilt nur
 * einem Teil des Schritts. Als Vorgabe stuende sie ueber dem ganzen.
 */
const istGeteilt = (name: string) => (name.match(/(?<!\d)\d{2,4} ?m\b/g) ?? []).length > 1 || /\b(?:letzte|erste|davon|dann|danach|anschliessend)/.test(name);

/**
 * Nur Beine oder nur Arme: "Kraulbeine", "nur Armzug", "50 m Beinschlag",
 * "Beine mit Brett". Ein Hinweis zur Ausfuehrung ist keine Teiluebung:
 * "6er-Beinschlag", "Beine locker lassen", "3 Delfinkicks nach der Wende".
 */
const nurMit = (glied: string, geraet: string) =>
  new RegExp(
    [
      `(?<!\\b\\d )\\b(?:kraul|freistil|ruecken|brust|del(?:f|ph)in|schmetterling|lagen) ?(?:${glied})`,
      `\\bnur (?:mit (?:den )?)?(?:${glied})`,
      `^(?:[a-z ]+: ?)?(?:\\d+ ?x ?)?(?:\\d+ ?(?:m|meter)\\b,? ?)?(?:(?:technik|drill|uebung)\\w*[:,]? ?)?(?:${glied})`,
      `\\b(?:${glied}) mit (?:\\w+ )?(?:${geraet})`,
    ]
      .map((m) => `${m}\\b(?!(?: \\w+)? (?:lassen|halten|haengen|nachziehen|ausschuetteln|hochlegen|strecken|geschlossen|schleifen|fixier\\w*)\\b| (?:nach|ab|an) (?:der|jeder) )`)
      .join("|"),
  );
const BEINE = nurMit("beinen?|beinschlag|beinarbeit|kicks?", "brett|flossen");
const ARME = nurMit("armen?|armzug|armarbeit|pull(?! ?(?:buoy|boy|bouy|boj))", "pull ?buoy|paddles?");
const DELFIN = /\bdel(?:f|ph)in ?(?:uebung|welle|technik|drill|bewegung)/;

/** Beinschlag, Armzug oder Delfin-Uebung. "Technik" allein bleibt in der Notiz: welche Uebung gemeint ist, sagt erst der ganze Satz. */
function teiluebung(name: string): string | null {
  if (ARME_UND_BEINE.test(name)) return null;
  const beine = BEINE.test(name);
  if (beine !== ARME.test(name)) return beine ? "KICK" : "PULL";
  return !beine && DELFIN.test(name) ? "BUTTERFLY" : null;
}

const HILFSMITTEL: [RegExp, string][] = [
  [/\b(?:kurz|lang|schwimm)?flossen\b|\bfins\b/, "SWIM_FINS"],
  // "Brett" allein ist auch eine Koerperspannung: "lang wie ein Brett".
  [/\b(?:schwimm|kick ?)brett\b|\bkick ?board\b|\b(?:mit|am|auf) (?:dem |einem )?brett\b/, "SWIM_KICKBOARD"],
  // "Paddeln" ist Schwimmen wie ein Hund, kein Geraet.
  [/(?<!dog |hunde ?)\b(?:hand|finger)?paddles?\b|\bmit paddels?\b|\bhand ?paddel[ns]?\b/, "SWIM_PADDLES"],
  [/\bpull ?(?:buoy|boy|bouy|boje)s?\b/, "SWIM_PULL_BUOY"],
  [/schnorchel\b|\bsnorkel\b/, "SWIM_SNORKEL"],
];
const FREIGESTELLT =
  /\b(?:optional|evtl|eventuell|falls|wenn|oder|nach wunsch|bei bedarf|ggf|gegebenenfalls|wer|gerne?)\b|\b(?:flossen|brett|paddles|buoy|schnorchel) (?:aus|weg|ab)(?:ziehen|legen)?\b/;

/** Das Hilfsmittel. Bei zweien oder "optional" bleibt es bei der Notiz: eines allein saehe aus, als brauche es nur dieses. */
function hilfsmittel(name: string, uebung: string | null): string | null {
  if (FREIGESTELLT.test(name)) return null;
  const da = new Set(HILFSMITTEL.filter(([m]) => m.test(name)).map(([, geraet]) => geraet));
  if (uebung === "KICK" && /(?<!wie (?:ein )?)\bbrett\b/.test(name)) da.add("SWIM_KICKBOARD");
  return da.size === 1 ? [...da][0] : null;
}

/** Was der Koerper nebenbei tut, ist keine Anstrengung: "lockere Schultern", "Ellbogen leicht gebeugt". */
const nebenbei = (koerper: string) => {
  const wie = "(?:locker|leicht|ruhig|entspannt|schnell|hart|zuegig|maximal)(?:e[nrsm]?)?";
  return new RegExp(`\\b${wie}(?: \\w+)? (?:${koerper})\\b|\\b(?:${koerper})(?: \\w+)? ${wie}\\b|\\bleicht (?:ge|an|ab|ver|er)\\w+`, "g");
};
const KOERPER = "schulter\\w*|nacken|haenden?|hand|kopf\\w*|huefte|ellbogen|knie|fuesse|\\w*gelenke?|\\w*atm\\w*|atem\\w*|zug|zuege|wende\\w*|start|rhythmus|frequenz|\\w*lage|gleit\\w*";
const NEBENBEI = nebenbei(KOERPER);
/** Sind Beine oder Arme selbst die Uebung, gilt die Angabe ihnen. */
const NEBENBEI_GLIEDER = nebenbei(`${KOERPER}|armen?|armzug|beinen?|beinschlag`);

/**
 * Erkannt, aber keine Stufe: dann geht gar keine mit. "Ansteigend" und
 * "abfallend" bleiben in der Notiz, weil die Schwimmsprache sie verdreht:
 * "descend" meint dort die ZEIT (jede Wiederholung schneller), also das
 * Gegenteil der Uebersetzung. Eine verkehrte Vorgabe waere schlimmer als keine.
 */
const VERLAUF = /\b(?:an|ab)steigend|\bsteiger|\bgesteigert|\bprogressiv|\b(?:zu|ab)nehmend|\babfallend|\b(?:schneller|langsamer|haerter|lockerer|leichter|ruhiger)\b|\b(?:fast|nahezu|beinahe) (?:maximal|all ?out|vollgas)/;
/** Anstrengung in Worten und die Stufe, die auf der Uhr stehen soll. Spezielles vor Allgemeinem. */
const STUFEN: [RegExp, number][] = [
  [/\bregenerativ/, 1],
  [/\b(?:sehr|ganz|super) (?:locker|leicht|ruhig|entspannt)(?:e[ns]?)?\b/, 2],
  [/\b(?:locker|leicht|ruhig|entspannt)(?:e[ns]?)?\b/, 3],
  [/\b(?:moderat|zuegig)(?:e[ns]?)?\b|\bmittel\b|\bmittlere/, 4],
  [/\bsehr (?:hart|intensiv)(?:e[ns]?)?\b/, 6],
  [/\b(?:hart|intensiv)(?:e[ns]?)?\b/, 5],
  [/\bsprints? (?:maximal|vollgas|all ?out)\b|\b(?:maximal(?:e[ns]?)?(?! ?\d)|vollgas|all ?out|voller? kraft|so schnell wie moeglich)\b(?: (?:sprints?|tempo)\b)?/, 7],
  [/\bschnell(?:e[ns]?)?\b|\bsprints?\b/, 8],
];

/** "locker", "zügig", "hart" — nur, wenn genau eine Stufe dasteht. */
function anstrengung(name: string, uebung: string | null): number | null {
  let rest = name.replace(uebung ? NEBENBEI : NEBENBEI_GLIEDER, " ");
  if (VERLAUF.test(rest)) return null;
  const da: number[] = [];
  for (const [muster, stufe] of STUFEN) {
    if (!muster.test(rest)) continue;
    da.push(stufe);
    rest = rest.replace(new RegExp(muster, "g"), " ");
  }
  return da.length === 1 ? da[0] : null;
}

const TECHNIK = /technik|drill|uebung|abschlag|reissverschluss|seit(?:en)?lage|\bfaust|\beinarmig|\bcatch ?up\b|\bscull|\bhunde|\bwasserballkraul/;

/**
 * Was der Name eines geschwommenen Schritts ueber Zeit und Strecke hinaus
 * hergibt. Steht eine Pace im Plan, bleibt "locker" in der Notiz: sie ist die
 * genauere Vorgabe, und zwei nebeneinander koennten sich widersprechen.
 */
function schwimmAngaben(step: WatchSingleStep): Schritt {
  const name = lesbar(step.description);
  const geteilt = istGeteilt(name);
  const uebung = geteilt ? null : teiluebung(name);
  const geraet = geteilt ? null : hilfsmittel(name, uebung);
  const tempo = schwimmTempo(step);
  const stufe = tempo || geteilt ? null : anstrengung(name, uebung);
  return {
    // Der Athlet soll den Hauptteil als solchen erkennen; eine Technikuebung ist keiner.
    ...(step.stepType === "interval" && !uebung && !TECHNIK.test(name) ? { intensity: "MAIN" } : {}),
    ...(tempo ? { secondaryTargetType: "PACE_ZONE", secondaryTargetValueLow: tempo } : {}),
    ...(stufe ? { secondaryTargetType: "SWIM_INSTRUCTION", secondaryTargetValueLow: stufe } : {}),
    strokeType: schlag(name, step.description ?? ""),
    ...(uebung ? { drillType: uebung } : {}),
    ...(geraet ? { equipmentType: geraet } : {}),
  };
}

const ZEIT = "(?:(\\d{1,2}):([0-5]\\d)|(\\d{1,3}) ?(min|sek|s)(?:ute|unde)?n?)\\b";
const ABGANG = [
  `\\babg(?:a|ae)ng(?:e|szeit(?:en)?)?:? ?(?:(?:alle|nach|bei|von|auf) )?${ZEIT}(?! ?(?:\\d|bis\\b|oder\\b))`,
  `\\b(?:start|starten|los) alle ${ZEIT}(?! ?(?:\\d|bis\\b|oder\\b))`,
  `\\balle ${ZEIT}(?: min\\w*)? (?:abgang|starten|start|los)\\b`,
].map((m) => new RegExp(m, "g"));

/** "8x100 m, Abgang 2:00" in Sekunden — nur, wenn genau eine Zeit dasteht. */
function abgangszeit(namen: (string | null | undefined)[]): number | null {
  const zeiten = new Set<number>();
  for (const name of namen.map(lesbar)) {
    for (const [, min, sek, zahl, einheit] of ABGANG.flatMap((m) => [...name.matchAll(m)])) {
      zeiten.add(min ? Number(min) * 60 + Number(sek) : Number(zahl) * (einheit === "min" ? 60 : 1));
    }
  }
  return zeiten.size === 1 ? [...zeiten][0] : null;
}

/**
 * Macht aus der Pause im Block eine Abgangszeit: der Athlet soll die Zeit bis
 * zum naechsten Start sehen, nicht eine Pause, die nur bei der geplanten Pace
 * aufgeht.
 *
 * Nur bei "eine Strecke, eine Pause", und nur, wenn die Zeit zum Plan passt:
 * was nach Abzug der Pause bleibt, muss jemand schwimmen koennen.
 */
function mitAbgang(schritte: Schritt[], namen: (string | null | undefined)[]): void {
  const [bahn, pause] = schritte;
  if (schritte.length !== 2 || bahn.durationType !== "DISTANCE" || pause.durationType !== "FIXED_REST") return;
  const abgang = abgangszeit(namen);
  if (!abgang) return;
  const meter = Number(bahn.durationValue);
  const tempo = meter / (abgang - Number(pause.durationValue));
  if (!(tempo >= 0.3 && tempo <= 2.5)) return;
  if (bahn.secondaryTargetType === "PACE_ZONE" && meter / Number(bahn.secondaryTargetValueLow) >= abgang) return;
  pause.durationType = "FIXED_REPETITION";
  pause.durationValue = abgang;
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
  return {
    ...basis,
    // Eine Pause in Metern wird geschwommen: als Ruhe liesse die Uhr sie am
    // Ende eines Blocks weg.
    intensity: step.stepType === "rest" ? "RECOVERY" : INTENSITAET[step.stepType],
    ...dauer,
    targetType: null,
    ...(einfach ? {} : schwimmAngaben(step)),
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
  const { art } = ARTEN[sport] ?? ARTEN.other;
  const erstes = einfach ? { targetType: "OPEN" } : ziel(step, art);
  const haltung = einfach ? null : haltungFuer(step, sport);
  return {
    // Ein Dauerlauf ist kein Intervall: so heisst eine Belastung nur im Block.
    intensity: step.stepType === "interval" && !imBlock ? "ACTIVE" : INTENSITAET[step.stepType],
    description: text(step.description, 512),
    ...("sekunden" in mass
      ? { durationType: "TIME", durationValue: mass.sekunden }
      : { durationType: "DISTANCE", durationValue: mass.meter, durationValueType: "METER" }),
    ...erstes,
    // Die Trittfrequenz ergaenzt ein Ziel; allein bleibt sie in der Notiz.
    ...(erstes.targetType === "OPEN" ? {} : trittfrequenz(step, art)),
    ...(haltung ? { exerciseCategory: haltung.category, exerciseName: haltung.exerciseName } : {}),
  };
}

/**
 * Die fertige Nutzlast. `einfach` ist der zweite Versuch nach einer Ablehnung:
 * dieselben Schritte ohne Zielbereiche und Uebungen und ohne alles, was nur aus
 * dem Schrittnamen gelesen ist.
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
    // Danach, damit die einzelne Pause ihre geplante Laenge behaelt.
    if (schwimmen && !einfach) mitAbgang(block.steps as Schritt[], [s.description, ...s.steps.map((k) => k.description)]);
    return letzteIstRuhe && !ohneLetzte ? [block, einzeln(letzter, `${position}.${s.steps.length}`)] : [block];
  });
  if (steps.length === 0) throw new WatchPlanValidationError("Diese Einheit hat keine Schritte für die Uhr.");
  if (nr > MAX_SCHRITTE) {
    throw new WatchPlanValidationError(`Diese Einheit hat ${nr} Schritte. Auf eine Garmin-Uhr passen höchstens ${MAX_SCHRITTE}.`);
  }

  const mitEinheit = /"(?:PACE_ZONE|FIXED_REPETITION)"/.test(JSON.stringify(steps));
  return {
    workoutName: text(title, 80) ?? "Training",
    // Der Rueckbezug auf die Planzeile (lib/uhr/garminGemeinsam.ts).
    description: workoutMarker(plannedWorkoutId),
    sport: art,
    // Die Bahnlaenge kennen wir nicht: ohne Angabe passt das Training in jedes
    // Becken. Pace und Abgangszeit rechnen wir in Metern, dann steht die
    // Einheit dabei.
    poolLength: null,
    poolLengthUnit: mitEinheit ? "METER" : null,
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
  if (einzelSchritte(plan).some((s) => haltungFuer(s, plan.sport))) {
    return { art: "uebung", text: "Garmin hat die Haltungen abgelehnt — die Einheit liegt als Zeitschritte mit Notizen auf der Uhr." };
  }
  if (plan.sport === "swimming") {
    return {
      art: "ziel-entfaellt",
      text: "Garmin hat die Zusatzangaben abgelehnt — Pace, Schwimmstil und Hilfsmittel fehlen auf der Uhr, soweit sie nicht im Namen des Schritts stehen.",
    };
  }
  if (!einzelSchritte(plan).some((s) => s.target)) return null;
  return { art: "ziel-entfaellt", text: "Garmin hat die Zielbereiche abgelehnt — die Schritte liegen ohne Puls-, Watt- und Pace-Vorgabe auf der Uhr." };
}
