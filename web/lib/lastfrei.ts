// Einheiten ohne Trainingslast: Stretching, Mobilitaet, Spaziergang.
//
// ── WARUM ────────────────────────────────────────────────────────────────────
// Die Trainingslast (lib/trainingLoad.ts) kannte fuer alles dieselbe Formel:
// Stunden × Intensitaet² × 100. Eine halbe Stunde Dehnen bekam so eine Last —
// aufgezeichnet ueber den Puls, geplant sogar ueber den Faktor einer lockeren
// Ausdauereinheit, weil der Plan keinen Typ fuer Mobilitaet hat und das Modell
// sie als "z1z2" fuehrt. Ein geplantes Stretching zaehlte damit mehr als eine
// kurze, harte Einheit mit tiefer Selbsteinschaetzung. Die Trainingsgrundlagen
// sagen es ausdruecklich: Stretching, Mobilitaet und Spaziergaenge tragen keine
// Last, sie erscheinen nur im Umfang.
//
// ── WORAN ES ERKANNT WIRD ────────────────────────────────────────────────────
// Am TYP, wo die Quelle einen eigenen hat (Garmin "mobility", Apple und Strava
// "Mobilität" bzw. "Gehen"). Sagt der Typ nichts (Garmin "other", Strava
// "Sonstiges", jede Planzeile), am TITEL — und dort nur, wenn das Dehn-Wort
// VOR jedem Wort einer Sportart steht: "Stretching nach dem Lauf" ist
// Stretching, "Lockerer Lauf mit Dehnen" ist ein Lauf. Dieselbe Regel wie beim
// Fahrtag am Titel (lib/rennserie.ts): der Titel sagt, was es ist, der Rest
// erzaehlt drumherum.
//
// Bewusst NICHT lastfrei: Wandern (das ist Ausdauer), Yoga und Pilates (die
// koennen fordern, und die Grundlagen nennen sie nicht).

import { sportFamilie } from "./sportFamilie";

/** Typen, mit denen eine Quelle selbst sagt: das ist Dehnen, Mobilitaet oder Gehen. */
const LASTFREI_TYP = /^(gehen|walking|casual_walking|spaziergang|mobilit(?:ä|ae)t|mobility|stretching|dehnen|flexibility|cooldown|breathwork|meditation)$/i;

/** Dehn-, Mobilitaets- und Spazier-Woerter im Titel. */
const LASTFREI_WORT = /stretch\w*|(?<![a-zäöüß])dehn\w*|mobilit\w*|mobility|mobilis\w*|blackroll|faszien\w*|spazier\w*/i;

/** Woerter, die den Titel einer ANDEREN Art von Einheit zuordnen. */
const ANDERE_EINHEIT = /lauf|(?<![a-zäöüß])run|jog|(?<![a-zäöüß])rad(?![a-zäöüß])|ride|cycl|bike|velo|rolle|schwimm|swim|kraft|strength|athletik|hyrox|fussball|football|motocross|(?<![a-zäöüß])mx(?![a-zäöüß])|(?<![a-zäöüß])motos?(?![a-zäöüß])|intervall|schwelle|tempo|wander|ski|langlauf/i;

/**
 * Ist das dem Titel nach eine Einheit ohne Trainingslast? Fuer Planzeilen und
 * fuer Aufzeichnungen, deren Typ nichts sagt.
 */
export function istLastfreiTitel(titel: string | null | undefined): boolean {
  if (!titel) return false;
  const wort = LASTFREI_WORT.exec(titel);
  if (!wort) return false;
  const andere = ANDERE_EINHEIT.exec(titel);
  return !andere || andere.index > wort.index;
}

/**
 * Traegt diese Aufzeichnung keine Trainingslast? Der Typ der Quelle entscheidet;
 * nur wenn er keine Sportart nennt, der Titel.
 */
export function istLastfrei(type: string | null | undefined, titel?: string | null): boolean {
  const typ = (type ?? "").trim();
  if (LASTFREI_TYP.test(typ)) return true;
  return sportFamilie(typ) == null && istLastfreiTitel(titel);
}
