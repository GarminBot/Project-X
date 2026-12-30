// Einheiten ohne Trainingslast: Stretching, Mobilitaet, Spaziergang, Golf.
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
//
// ── GOLF (R-161, Entscheid Fynn, 30.12.2026) ─────────────────────────────────
// Eine Runde gilt wie ein Spaziergang: vier Stunden Gehen mit Pausen. Ohne Puls
// rechnete die Last die ganze Dauer wie eine Ausdauereinheit, und das
// Ueberlastungsurteil riet nach einem Tag auf dem Golfplatz zum Kuerzen. Anders
// als ein Spaziergang ist sie aber lang genug, um jede Summe zu verschieben:
// sie zaehlt deshalb nirgends zum Umfang (zaehltZumUmfang, lib/pistentag.ts),
// und was Muedigkeit an der Dauer misst, fragt istGolf.

import { sportFamilie } from "./sportFamilie";

/** Typen, mit denen eine Quelle selbst sagt: das ist Dehnen, Mobilitaet oder Gehen. */
const LASTFREI_TYP = /^(gehen|walking|casual_walking|spaziergang|mobilit(?:ä|ae)t|mobility|stretching|dehnen|flexibility|cooldown|breathwork|meditation)$/i;

/** Dehn-, Mobilitaets- und Spazier-Woerter im Titel. */
const LASTFREI_WORT = /stretch\w*|(?<![a-zäöüß])dehn\w*|mobilit\w*|mobility|mobilis\w*|blackroll|faszien\w*|spazier\w*/i;

/** Golf im Titel. Nicht gemeint: der Golfplatz als Laufstrecke, der Golferarm und das Krafttraining fuer Golfer. */
const GOLF_WORT = /golf(?!platz|pl(?:ä|ae)tze|anlage|arm|er|o(?![a-zäöüß])|[- ]?(?:kraft|fitness|athletik))/i;

/** Woerter, die den Titel einer ANDEREN Art von Einheit zuordnen. «Runde» ist kein «Run». */
const ANDERE_EINHEIT = /lauf|(?<![a-zäöüß])run(?!d)|jog|(?<![a-zäöüß])rad(?![a-zäöüß])|ride|cycl|bike|velo|rolle|schwimm|swim|kraft|strength|athletik|hyrox|fussball|football|motocross|(?<![a-zäöüß])mx(?![a-zäöüß])|(?<![a-zäöüß])motos?(?![a-zäöüß])|intervall|schwelle|tempo|wander|ski|langlauf/i;

/** Wo das Wort im Titel zuerst steht; fehlt es, hinter allen anderen. */
const stelle = (wort: RegExp, titel: string | null | undefined): number => wort.exec(titel ?? "")?.index ?? Infinity;

/**
 * Ist das eine Runde Golf? Der Typ der Quelle entscheidet; nur wenn er keine
 * Sportart nennt (ein Eintrag von Hand, jede Planzeile), der Titel.
 */
export function istGolf(e: { type?: string | null; title?: string | null }): boolean {
  if (/golf/i.test(e.type ?? "")) return true;
  return sportFamilie(e.type) == null && stelle(GOLF_WORT, e.title) < Math.min(stelle(ANDERE_EINHEIT, e.title), stelle(LASTFREI_WORT, e.title));
}

/** Was der Coach nach einer Runde Golf wissen muss, bevor er sie einordnet. */
export const GOLF_FAKT =
  "Golf: Die Runde gilt wie ein Spaziergang. Sie zaehlt weder zur Belastung noch zum Wochenumfang und ersetzt keine geplante Einheit. " +
  "Lob sie nicht als lange Einheit, und leite daraus weder Muedigkeit noch eine Aenderung am Plan ab. " +
  "Ein freundlicher Satz zur Runde genuegt. Red sie nicht klein («kein Training»), und erklaer nicht ungefragt, dass sie nicht zaehlt: Steht heute noch eine Einheit an, sag einfach das.";

/**
 * Ist das dem Titel nach eine Einheit ohne Trainingslast? Fuer Planzeilen und
 * fuer Aufzeichnungen, deren Typ nichts sagt.
 */
export function istLastfreiTitel(titel: string | null | undefined): boolean {
  return Math.min(stelle(LASTFREI_WORT, titel), stelle(GOLF_WORT, titel)) < stelle(ANDERE_EINHEIT, titel);
}

/**
 * Traegt diese Aufzeichnung keine Trainingslast? Der Typ der Quelle entscheidet;
 * nur wenn er keine Sportart nennt, der Titel.
 */
export function istLastfrei(type: string | null | undefined, titel?: string | null): boolean {
  const typ = (type ?? "").trim();
  if (LASTFREI_TYP.test(typ) || istGolf({ type: typ, title: titel })) return true;
  return sportFamilie(typ) == null && istLastfreiTitel(titel);
}
