// Was die Antwort ueber Plan und Uhr sagt, muss dort stehen (R-145, 24.12.2026).
//
// ── DIE FAELLE ─────────────────────────────────────────────────────────────
// 1. «Liegt auf der Uhr»: gesendet war nichts.
// 2. «Morgen stehen 60 Min im Plan»: dort standen 40. «Heute ist Ruhetag»: dort stand ein Lauf.
// 3. «Das war schon so drin»: das Aenderungsprotokoll zeigt, dass es am Vortag anders war.
// 4. Wiederholungen an einem Tag, an dem ein langer Lauf stand; sie standen drei Tage spaeter. Auch
//    «der Longrun morgen» und «heute ist Ruhetag» nennen Tag und Inhalt, ohne «im Plan» zu sagen.
// 5. «Knapp unter dem Ziel, das ich dir gesetzt habe», mit dem oberen Ende der Kadenz-Spanne: der
//    Athlet lag mitten darin. In der Probe danach nannte das Modell als «im Plan» auch eine Spanne,
//    die dort gar nicht stand, sondern die allgemeine aus dem Trainingsdokument.
//
// Gelesen wird NACH den Werkzeugen dieses Zuges, also der Stand, den der Athlet gleich sieht.
//
// ── IM ZWEIFEL NICHTS MELDEN ───────────────────────────────────────────────
// Nur mit einem Tag im selben Satzteil, nur genau einer Dauer, nie bei Verneinung, Bedingung oder
// Vergangenheit. Ein Inhalt am falschen Tag zaehlt nur, wenn er direkt neben dem Tag steht und an
// einem ANDEREN Tag im Plan ist: sonst kann es ein Vorschlag sein. Nur wenn er in diesem Zug den Plan
// geaendert hat, zaehlt auch, was nirgends steht (zusageBefund). Rein, ohne Datenbank.

import { istTestZeile } from "../beschwerden";
import { einheitPasst } from "../festeRegelnPruefung";
import { betrifftKadenz, kadenzSpannen } from "../kadenz";
import { istRuhe } from "../planKlartext";
import { istGolf } from "../lastfrei";
import { STARTWERTE } from "../startwerte";
import { sportFamilie } from "../sportFamilie";
import { shiftIsoDate, weekdayShortZurich } from "../time";
import { uhrAbweichung } from "../uhr/zuruecklesen";
import { istKraftZeile } from "../wochenvertrag";
import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";
import { istAblehnung, type WerkzeugErgebnis } from "./speicherBehauptung";

export type PlanStand = {
  heute: string;
  /** Der Plan ab heute. */
  tage: readonly {
    date: string;
    title: string;
    detail?: string | null;
    sessionTyp?: string | null;
    durationMin?: number | null;
    watchSport?: string | null;
    outcome?: string | null;
    watchStatus?: string | null;
    watchPushError?: string | null;
  }[];
  /** Was sich in den letzten Tagen geaendert hat (lib/planProtokoll.ts), ohne neu angelegte Tage. */
  aenderungen: readonly { datum: string; text: string }[];
};

const WOCHENTAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
const TAGESZEIT = "(?:morgen|frueh|vormittag|mittag|nachmittag|abend|nacht)?";
const TAG = new RegExp(`\\b(heute|uebermorgen|morgen|(?:${WOCHENTAGE.join("|")})(?=${TAGESZEIT}\\b))`, "g");
/** «Heute Morgen» ist heute, nicht morgen, und «am Morgen» ist gar kein Tag. */
const ohneTageszeit = (t: string): string =>
  t.replace(/\b(heute|mittwoch|\w+tag) (?:am )?(?:morgen|frueh)\b/g, "$1").replace(/\b(?:am|jeden|guten) morgen\b|\bmorgens\b/g, "");

/** Die Tage, die ein Satzteil nennt, ab heute gerechnet. `t` normalisiert (lib/engines/aussagen.ts). */
export function tageIm(t: string, heute: string): string[] {
  const out = new Set<string>();
  for (const [wort] of ohneTageszeit(t).matchAll(TAG)) {
    if (wort === "heute") out.add(heute);
    else if (wort === "morgen") out.add(shiftIsoDate(heute, 1));
    else if (wort === "uebermorgen") out.add(shiftIsoDate(heute, 2));
    else {
      const w = WOCHENTAGE.indexOf(wort);
      for (let i = 0; i < 7; i++) if (new Date(`${shiftIsoDate(heute, i)}T12:00:00Z`).getUTCDay() === w) out.add(shiftIsoDate(heute, i));
    }
  }
  return [...out];
}

const AUF_UHR = /\b(?:liegt|liegen|ist|sind|steht|stehen)\b(?: [^\s.!?]+){0,8} auf (?:der|deiner) uhr\b/;
const IM_PLAN = /\b(?:steht|stehen)\b[^.!?]{0,80}\bim plan\b|\bim plan (?:steht|stehen)\b/;
const NICHT_SICHER = /\b(?:nicht|nichts|nirgends|kein\w*|ohne|wenn|falls|sobald|dann|wird|werden|wuerde\w*|koennte\w*|soll|sollte|war|waren|gestern|letzte\w*|nur noch|naechste\w*|kommende\w*|statt|erledigt|tss|jede\w*|immer)\b/;
/** Eine Wochensumme ist keine Einheit: «8 Std 15 Min in 6 Einheiten». */
const WOCHENSUMME = /\b(?:wochen?|insgesamt|einheiten|std|stunden)\b/;
/** «Schon drin» sagt er auch zu Mahlzeiten, Schlaf und eingetragenen Trainings; und wer die Aenderung selbst nennt, behauptet nichts Falsches. */
const NICHT_DER_PLAN = /\b(?:fruehstueck|mittagessen|abendessen|mahlzeit\w*|essen|schlaf\w*|eintrag|eintraege|erfasst|bewertung|bilanz|gedaechtnis|wieder|eingesetzt|geaendert|verschoben|ersetzt|umgestellt|gekuerzt)\b/;
const SCHON_SO =
  /\b(?:war|waren|stand|standen)\b[^.!?]{0,30}\b(?:schon|bereits|von anfang an|immer|vorher)\b[^.!?]{0,30}\b(?:so|drin|geplant|im plan)\b|\b(?:habe|hab) ich (?:da(?:ran)? |dort )?(?:nichts|nicht) (?:geaendert|angefasst|umgestellt|verschoben)\b/;

const teile = (satz: string): string[] => normalisiere(satz.replace(/[*_]+/g, "")).split(/[;:]\s+|\s+[—–-]\s+/).filter((t) => t.trim());
const tagText = (iso: string): string => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

// ── EIN INHALT AM FALSCHEN TAG ──────────────────────────────────────────────
//
// «Die 200er am Sonntag», «der Longrun morgen», «heute ist Ruhetag». In 95 Tagen Coach-Nachrichten
// standen rund 500 solche Stellen (24.12.2026).

type Zeile = PlanStand["tage"][number];
const inhaltVon = (z: Zeile): string => normalisiere(`${z.title} ${z.detail ?? ""}`);
/** Am Ruhetag darf stehen, was keiner ist: Dehnen, Spazieren, Golf (R-161), etwas Freiwilliges. */
const FAST_RUHE = /stretch|dehn|mobil|spazier|yoga|massage|freiwillig/;

/** Was er nennt, und ob es in einer Planzeile vorkommt. Muster im normalisierten Text. */
const INHALTE: readonly { muster: string; hat: (z: Zeile, wort: string) => boolean }[] = [
  {
    muster: String.raw`\d{1,2} ?[x×] ?\d{1,4}(?: ?(?:min\w*|sek\w*|km|m|s))?`,
    hat: (z, wort) => {
      const [mal, je] = wort.match(/\d+/g)!;
      return new RegExp(String.raw`(?<!\d)${mal} ?[x×] ?${je}(?!\d)`).test(inhaltVon(z));
    },
  },
  { muster: String.raw`(?:[1-9]\d{0,2}00|150)er`, hat: (z, wort) => new RegExp(String.raw`(?<!\d)${parseInt(wort, 10)}(?!\d)`).test(inhaltVon(z)) },
  { muster: String.raw`long ?runs?|longlauf|long ?rides?|lange[nrsm]? (?:dauerlauf|lauf|(?:rad-?)?ausfahrt|fahrt|einheit)`, hat: (z) => einheitPasst(z, "lang") },
  { muster: String.raw`kraft(?:training|einheit|block)?`, hat: (z) => istKraftZeile(z) || /kraft|rumpf|stabi/.test(inhaltVon(z)) },
  { muster: String.raw`(?:feld|ftp-?|stufen|rampen|schwellen|leistungs)-?test`, hat: (z) => istTestZeile(z) || /test/.test(inhaltVon(z)) },
  {
    muster: String.raw`schwelle|schwellen(?:lauf|einheit|training|reiz|intervalle|bloecke)|tempodauerlauf|sweet-?spot|over-?unders?`,
    hat: (z) => z.sessionTyp === "schwelle" || /schwelle|tempodauer|sweet|over|cruise/.test(inhaltVon(z)),
  },
  {
    muster: String.raw`(?:vo2max-?|kurz)?intervalle?n?|intervall(?:einheit|training)|vo2max-?(?:einheit|reiz|bloecke)`,
    hat: (z) => z.sessionTyp === "hit" || z.sessionTyp === "schwelle" || /intervall|vo2|\d ?[x×] ?\d/.test(inhaltVon(z)),
  },
  // Hat er die Einheit abgesagt, ist auch das ein Ruhetag.
  { muster: "ruhetag", hat: (z) => z.outcome === "ausgefallen" || istRuhe(z) || istGolf({ title: z.title }) || FAST_RUHE.test(normalisiere(z.title)) },
];
/** Mit der Tageszeit dahinter: «morgen früh ist die Schwelle dran». */
const EIN_TAG = `(?:heute|uebermorgen|morgen|(?:${WOCHENTAGE.join("|")})${TAGESZEIT})(?: (?:frueh|vormittag|mittag|nachmittag|abend))?`;
/** Ein paar Woerter dazwischen, aber nie ueber ein Komma oder «und» hinweg: «morgen ist Ruhetag und der Longrun folgt am Sonntag». */
const dazwischen = (n: number): string => String.raw`(?:(?!und\b)[^\s,]+\s+){0,${n}}`;
const NEBEN_DEM_TAG = INHALTE.map(({ muster, hat }) => ({
  hat,
  /** «die lockeren 200er am Sonntag» */
  ding: new RegExp(String.raw`\b(?:der|die|den|dem|das|dein\w*)\s+${dazwischen(2)}(?<was>${muster})\s+(?:am\s+)?(?<tag>${EIN_TAG})\b`),
  /** «morgen steht der Longrun an», «steht Samstag der lange Lauf» */
  aussage: new RegExp(
    String.raw`\b(?:(?<tag>${EIN_TAG})\s+(?:steht|stehen|kommt|kommen|folgt|folgen|ist|sind|bleibt|bleiben|wartet|warten)|(?:steht|stehen|kommt|kommen|folgt|folgen|wartet|warten|ist|sind)\s+(?:am\s+)?(?<tag2>${EIN_TAG}))\s+${dazwischen(3)}(?<was>${muster})\b`,
  ),
}));
/** Hier aendert er etwas, schlaegt etwas vor oder schaut zurueck. */
const KEIN_STAND = /\b(?:hat|hattest|hatte|haben|habe|hab|gestrichen|raus\w*|geworden|jetzt|umgestellt|ersetzt|gekuerzt|getauscht|tausch\w*|verschoben|verschieb\w*|schieb\w*|verleg\w*|lieber|vorschlag\w*|vom)\b/;
/** Weiter voraus liegt der gleiche Wochentag naeher in der Vergangenheit: am Montag ist «der Longrun am Sonntag» der von gestern. */
const NAH_TAGE = 3;

/** «Am Sonntag, 3. Januar» und «Sonntag in einer Woche» sind nicht der naechste Sonntag. */
const ANDERES_DATUM = /\d{1,2}\.\s?(?:\d{1,2}\b|jan|feb|maerz|apr|mai|jun|jul|aug|sep|okt|nov|dez)|\bin (?:einer|zwei|drei|\d) wochen?\b/;

const zeilenText = (zeilen: readonly Zeile[]): string => zeilen.map((z) => `"${z.title}"${z.durationMin ? ` (${z.durationMin} Min)` : ""}`).join(" und ");

// ── NACH EINER AENDERUNG: WAS ER AUFZAEHLT, STEHT DORT ──────────────────────
//
// «Ist korrigiert: Samstag Krafttraining (50 Min), Sonntag die lange Rad-Ausfahrt.» Am 24.12.2026
// stand an beiden Tagen nur noch das Dehnen: das Werkzeug hatte die neuen Einheiten gleich wieder
// ueberschrieben. Der Athlet merkte es am Abend davor. Hat in diesem Zug ein Werkzeug den Plan
// geaendert, ist eine Einheit neben einem Tag kein Vorschlag mehr, sondern eine Zusage: sie zaehlt
// auch, wenn sie nirgends im Plan steht.

const SPORTARTEN: readonly [string, "rad" | "lauf" | "schwimmen"][] = [
  [String.raw`rad(?:einheit|training|fahrt)?|(?:rad-?)?ausfahrt|velo|rolle`, "rad"],
  [String.raw`(?:dauer|grundlagen|berg|huegel)?lauf|laufeinheit`, "lauf"],
  [String.raw`schwimmen|schwimmeinheit`, "schwimmen"],
];
/** «Grundlage locker» sagt nicht, in welcher Sportart: eine solche Zeile passt zu jeder. */
const ohneSportart = (z: Zeile): boolean => !istRuhe(z) && !istKraftZeile(z) && !FAST_RUHE.test(normalisiere(z.title)) && sportFamilie(z.title, z.watchSport) == null;
const ZUGESAGT = [...INHALTE, ...SPORTARTEN.map(([muster, sport]) => ({ muster, hat: (z: Zeile) => einheitPasst(z, sport) || ohneSportart(z) }))].map(({ muster, hat }) => ({
  hat,
  wort: new RegExp(String.raw`^${dazwischen(5)}(?<was>${muster})(?![\w-])`),
}));
const MONATE = ["jan", "feb", "maerz", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
/** «Samstag, 26.12.», «Sa 26.12.», «Samstag, 2. Januar» oder nur der Tag. Was danach kommt, gehoert ihm bis zum naechsten. */
const TAG_MIT_DATUM = new RegExp(
  String.raw`\b(?<tag>heute|uebermorgen|morgen|(?:${WOCHENTAGE.join("|")})(?=${TAGESZEIT}\b)|(?:mo|di|mi|do|fr|sa|so)(?=,? \d{1,2}\.))${TAGESZEIT}(?:,? (?:den )?(?<dd>\d{1,2})\.\s?(?:(?<mm>\d{1,2})\.?|(?<monat>${MONATE.join("|")})[a-z]*),?)?:? `,
  "g",
);
/** Der Tag, den die Stelle meint. Mit Datum zaehlt das Datum, null = der Plan reicht nicht so weit. */
function tagDer(m: RegExpExecArray, stand: PlanStand): string | null {
  const { tag, dd, mm, monat } = m.groups!;
  if (!dd) {
    const am = tageIm(tag, stand.heute)[0];
    // Am Sonntag ist «Sonntag» heute oder in einer Woche.
    return am === stand.heute && tag !== "heute" ? null : am;
  }
  const ende = `-${(mm ?? String(MONATE.indexOf(monat) + 1)).padStart(2, "0")}-${dd.padStart(2, "0")}`;
  return stand.tage.find((z) => z.date.endsWith(ende))?.date ?? null;
}
/** Hier nimmt er etwas weg, vergleicht oder schaut zurueck. */
const KEINE_ZUSAGE = /\b(?:raus\w*|weg|gestrichen|faellt|entfaellt|entfernt|geloescht|abgesagt|ausgefallen|verschoben|verleg\w*|ersetzt|vom|von|anstatt|anstelle|bisher|vorher|hast|hattest|hatte|lieber|kannst|darfst|ob|bevor|nach|vor)\b/;
/** Hier schlaegt er im ganzen Satz etwas vor oder erzaehlt, was dort einmal stand. */
const KEIN_ZUSAGESATZ = /\b(?:vorschlag\w*|schlage|oder|moeglich\w*|wuerde\w*|koennte\w*|magst|willst|stand|standen|urspruenglich\w*)\b/;
/** «Freitag schonst du die Beine fuer den Lauf»: die Einheit steht an einem anderen Tag. */
const FUER_SPAETER = /\b(?:fuer|zum|zur)\b/;

function zusageBefund(satz: string, stand: PlanStand): string | null {
  const t = ohneTageszeit(satz);
  if (KEIN_ZUSAGESATZ.test(t)) return null;
  const stellen = [...t.matchAll(TAG_MIT_DATUM)];
  for (const [i, m] of stellen.entries()) {
    const danach = t.slice(m.index + m[0].length, stellen[i + 1]?.index ?? t.length);
    const satzteil = danach.split(/[,;:]|\bund\b|\s[—–-]\s/)[0];
    if (NICHT_SICHER.test(satzteil) || KEINE_ZUSAGE.test(satzteil)) continue;
    const am = tagDer(m, stand);
    const zeilen = stand.tage.filter((z) => z.date === am);
    if (am == null || zeilen.length === 0) continue;
    const treffer = ZUGESAGT.map(({ hat, wort }) => ({ hat, was: wort.exec(satzteil)?.groups?.was })).filter((x) => x.was != null && !FUER_SPAETER.test(satzteil.slice(0, satzteil.indexOf(x.was))));
    if (treffer.length === 0 || treffer.some((x) => zeilen.some((z) => x.hat(z, x.was!)))) continue;
    return `Im Plan steht am ${tagText(am)}: ${zeilenText(zeilen)}. «${treffer[0].was}» steht dort nicht. Trag es jetzt ein, oder sag, was wirklich dort steht.`;
  }
  return null;
}

function inhaltBefund(teil: string, stand: PlanStand): string | null {
  if (NICHT_SICHER.test(teil) || KEIN_STAND.test(teil)) return null;
  const t = ohneTageszeit(teil);
  for (const { hat, ding, aussage } of NEBEN_DEM_TAG) {
    const gesagt = aussage.exec(t);
    const m = gesagt ?? ding.exec(t);
    if (!m || ANDERES_DATUM.test(t.slice(m.index, m.index + m[0].length + 20))) continue;
    const { was, tag, tag2 } = m.groups!;
    const wort = tag ?? tag2;
    const am = tageIm(wort, stand.heute)[0];
    // «Das Krafttraining heute» kann das von heute Morgen sein, und am Sonntag ist «am Sonntag» heute oder in einer Woche.
    if (am === stand.heute && !(gesagt && wort.startsWith("heute"))) continue;
    if (!gesagt && am > shiftIsoDate(stand.heute, NAH_TAGE)) continue;
    const zeilen = stand.tage.filter((z) => z.date === am);
    if (zeilen.length === 0 || zeilen.some((z) => hat(z, was))) continue;
    const bis = shiftIsoDate(stand.heute, STARTWERTE.planAussage.vorausTage);
    const andere = [...new Set(stand.tage.filter((z) => z.date > stand.heute && z.date <= bis && hat(z, was)).map((z) => z.date))].sort();
    if (andere.length === 0) continue;
    return `Im Plan steht am ${tagText(am)}: ${zeilenText(zeilen)}. «${was}» steht dort nicht, sondern am ${andere.slice(0, 2).map(tagText).join(" und am ")} Nenn genau das, oder aendere zuerst den Plan.`;
  }
  return null;
}

// ── DAS KADENZ-ZIEL, FALSCH ZITIERT ─────────────────────────────────────────

const ANDERE_EINHEIT = String.raw`bpm|w\b|watt|min\b|minuten|sek|m\b|km|kcal|g\b|hm|%`;
const ZAHL = String.raw`(\d{2,3})(?!\d|\s*(?:[-–—]|bis\b|${ANDERE_EINHEIT}))`;
const SPANNE = String.raw`(\d{2,3})\s*(?:[-–—]|bis)\s*(\d{2,3})(?!\d|\s*(?:${ANDERE_EINHEIT}))`;
const zitate = (wert: string, plan: string): RegExp[] => [
  /** «knapp unter den 180, die ich dir als Ziel gesetzt habe» */
  new RegExp(String.raw`\b(?:unter|ueber|an|in|innerhalb|bei|von|auf|gegen)\s+(?:den|der|dem|deinen|deinem|deiner)\s+${wert}[^.!?]{0,70}\b(?:ziel\w*|vorgabe\w*|gesetzt|vorgegeben|geplant\w*${plan})\b`),
  /** «das Ziel von 180», «unter der Vorgabe von 180» */
  new RegExp(String.raw`\b(?:ziel\w*|vorgabe\w*${plan})\s+(?:(?:von|bei|waren?|sind|ist|lag\w*|steh\w+)\s+)?(?:(?:rund|etwa|ca\.?|mindestens)\s+)?${wert}`),
];
const ZIEL_ZITATE = zitate(ZAHL, "");
/** Eine ganze Spanne heisst auch mit «die im Plan stehen» Ziel: ihr Ende verwechselt niemand mit einer Dauer. */
const PLAN_WORT = "(?:im|aus dem|laut) plan";
const SPANNEN_ZITATE = [
  ...zitate(SPANNE, `|${PLAN_WORT}`),
  /** «Die 170–180 aus dem Plan gelten fuer die lockeren Laeufe» */
  new RegExp(String.raw`\b(?:die|diese)\s+${SPANNE}[^.!?]{0,40}\b${PLAN_WORT}\b`),
];
/** Hier schlaegt er ein neues Ziel vor. */
const NEUES_ZIEL = /\b(?:vorschlag\w*|schlage|lieber|kuenftig\w*|ab jetzt|neue[nrsm]?|naechste\w*|spaeter)\b/;
const zielZitat = (t: string): number[] | null => {
  const m = [...SPANNEN_ZITATE, ...ZIEL_ZITATE].map((r) => r.exec(t)).find(Boolean);
  return m ? m.slice(1).map(Number) : null;
};

/** Nennt er nur ein Ende der Kadenz-Spanne oder eine andere Spanne? Dann ist aus «getroffen» schnell «knapp verfehlt» geworden. */
function zielBefund(satz: string, text: string, stand: PlanStand): string | null {
  const zitat = zielZitat(satz);
  if (!zitat || !betrifftKadenz(text)) return null;
  const [von, bis = von] = zitat;
  const texte = stand.tage.map((z) => `${z.title}. ${z.detail ?? ""}`);
  const spannen = texte.flatMap(kadenzSpannen);
  if (spannen.some(([a, b]) => a === von && b === bis)) return null;
  if (von === bis) {
    const spanne = spannen.find(([a, b]) => a === von || b === von);
    return spanne ? `Als Ziel steht im Plan die Spanne ${spanne[0]}–${spanne[1]}, nicht ${von}. ${GANZE_SPANNE}` : null;
  }
  // Dieselbe Spanne kann fuer den Puls dastehen, und eine weit weg gehoert zu einer anderen Groesse.
  if (NEUES_ZIEL.test(satz) || texte.some((t) => new RegExp(`${von}\\s*(?:[-–—]|bis)\\s*${bis}`).test(t))) return null;
  const nah = STARTWERTE.planAussage.kadenzNah;
  const spanne = spannen.find(([a, b]) => a !== b && Math.abs(a - von) <= nah && Math.abs(b - bis) <= nah);
  return spanne ? `Als Kadenz steht im Plan ${spanne[0]}–${spanne[1]}, nicht ${von}–${bis}. ${GANZE_SPANNE}` : null;
}
const GANZE_SPANNE = "Nenn die ganze Spanne. Liegt sein Wert darin, hat er sie getroffen.";

/** Behauptet der Text ueberhaupt so etwas? Sonst wird nichts gelesen. */
export function behauptetPlanStand(text: string): boolean {
  const t = normalisiere(text.replace(/[*_]+/g, ""));
  if (AUF_UHR.test(t) || IM_PLAN.test(t) || SCHON_SO.test(t) || (zielZitat(t) != null && betrifftKadenz(text))) return true;
  const ohne = ohneTageszeit(t);
  return NEBEN_DEM_TAG.some(({ ding, aussage }) => ding.test(ohne) || aussage.test(ohne));
}

const NOCH_NICHT = "Auf deiner Uhr liegt die Einheit noch nicht.";
/** Der Tag gehoert zur Einheit: «der Lauf von morgen», «die Kraft fuer heute Abend». «Ab morgen» nicht. */
const TAG_DER_EINHEIT = new RegExp(String.raw`\b(?:von|vom|fuer|am) ${EIN_TAG}\b`);
/** Er nennt den freien Tag selbst, oder eine Aufzeichnung, die noch auf der Uhr liegt. */
const NICHT_GEPLANT = /\b(?:ruhetag\w*|frei|pause|aufzeichnung\w*|aufnahme\w*|aufgezeichnet\w*|gespeichert\w*|synchron\w*|gelaufen\w*|gefahren\w*)\b/;

function uhrBefund(teil: string, stand: PlanStand): { befund: string; ersatz: string } | null {
  if (!AUF_UHR.test(teil) || NICHT_SICHER.test(teil)) return null;
  const tage = tageIm(teil, stand.heute);
  const nah = shiftIsoDate(stand.heute, 7);
  const gemeint = stand.tage.filter((z) => z.sessionTyp !== "ruhe" && (tage.length > 0 ? tage.includes(z.date) : z.date <= nah));
  if (gemeint.length === 0) {
    // An dem Tag steht nur ein Ruhetag: dann liegt dafuer auch nichts auf der Uhr.
    const genannt = stand.tage.filter((z) => tage.includes(z.date));
    if (genannt.length === 0 || genannt.some((z) => z.watchStatus === "pushed") || !TAG_DER_EINHEIT.test(ohneTageszeit(teil)) || NICHT_GEPLANT.test(teil)) return null;
    const wann = `Am ${tage.map(tagText).join(" und ")}`;
    return { befund: `${wann} steht im Plan keine Einheit, also liegt dafuer auch keine auf der Uhr. Sag, was im Plan wirklich steht.`, ersatz: `${wann} steht keine Einheit im Plan.` };
  }
  if (gemeint.some((z) => z.watchStatus === "pushed" && !uhrAbweichung(z))) return null;
  const anders = gemeint.find((z) => uhrAbweichung(z));
  if (anders)
    return {
      befund: `Bei Garmin steht "${anders.title}" mit anderen Werten als im Plan: ${uhrAbweichung(anders)}. Sag das, und biet an, die Einheit neu zu senden.`,
      ersatz: "Auf deiner Uhr stehen für diese Einheit andere Werte als im Plan.",
    };
  const befund = `${tage.length > 0 ? `Von ${tage.map(tagText).join(" und ")}` : "Von den naechsten Tagen"} liegt laut Datenbank keine Einheit auf der Uhr. Sende sie jetzt mit push_workout_to_watch, oder sag, dass sie noch nicht dort ist.`;
  return { befund, ersatz: NOCH_NICHT };
}

function planBefund(teil: string, stand: PlanStand): string | null {
  if (!IM_PLAN.test(teil) || NICHT_SICHER.test(teil) || WOCHENSUMME.test(teil)) return null;
  const tage = tageIm(teil, stand.heute);
  if (tage.length !== 1) return null;
  const zeilen = stand.tage.filter((z) => z.date === tage[0]);
  if (zeilen.length === 0) return null;
  const steht = `Im Plan steht am ${tagText(tage[0])}: ${zeilenText(zeilen)}. Nenn genau das, oder aendere zuerst den Plan.`;
  if (/\bruhetag\b/.test(teil)) return zeilen.some((z) => z.sessionTyp === "ruhe" || /ruhetag/i.test(z.title)) ? null : steht;
  const dauern = [...teil.matchAll(/(?<![\d.,x×–-])(\d{1,3}) ?min(?:uten)?\b/g)].map((m) => Number(m[1]));
  if (dauern.length !== 1) return null;
  const summe = zeilen.reduce((n, z) => n + (z.durationMin ?? 0), 0);
  const passt = (n: number) => Math.abs(n - dauern[0]) <= Math.max(3, n * 0.05);
  const imText = new RegExp(String.raw`(?<!\d)${dauern[0]}(?!\d)`);
  return zeilen.some((z) => passt(z.durationMin ?? 0) || imText.test(`${z.title} ${z.detail ?? ""}`)) || passt(summe) ? null : steht;
}

function schonBefund(satz: string, stand: PlanStand): string | null {
  if (!SCHON_SO.test(satz) || (NICHT_DER_PLAN.test(satz) && !/\bich (?:da(?:ran)? |dort )?(?:nichts|nicht)\b/.test(satz))) return null;
  const tage = tageIm(satz, stand.heute);
  const dazu = stand.aenderungen.filter((a) => (tage.length > 0 ? tage.includes(a.datum) : a.datum >= stand.heute));
  return dazu.length === 0 ? null : `Das Aenderungsprotokoll zeigt etwas anderes: ${dazu.slice(0, 3).map((a) => a.text).join(" ")} Sag, was sich geaendert hat und warum.`;
}

const TAG_MIT_DATUM_EINMAL = new RegExp(TAG_MIT_DATUM.source);
/** Ein Neuaufbau laeuft im Hintergrund: was er aendert, steht jetzt noch nicht da. */
const aendertPlan = (werkzeuge: readonly WerkzeugErgebnis[] | null): boolean =>
  (werkzeuge ?? []).some((e) => e.name === "edit_planned_workouts" && !istAblehnung(e.text)) && !(werkzeuge ?? []).some((e) => e.name === "update_training_plan");

/** Was die Antwort ueber Plan und Uhr sagt und dort nicht steht. */
export async function pruefePlanAussagen(text: string, werkzeuge: readonly WerkzeugErgebnis[] | null, ladeStand: () => Promise<PlanStand>): Promise<Falschaussage[] | null> {
  if (!behauptetPlanStand(text) && !(aendertPlan(werkzeuge) && TAG_MIT_DATUM_EINMAL.test(normalisiere(text.replace(/[*_]+/g, ""))))) return null;
  const stand = await ladeStand();
  // Eben gesendet, vielleicht fuer einen Tag ausserhalb der naechsten sieben. Eine Abweichung, die
  // das Zuruecklesen dabei fand, steht in der Zeile und wird unten gefunden.
  const geaendert = aendertPlan(werkzeuge);
  const gesendet = (werkzeuge ?? []).some((e) => e.name === "push_workout_to_watch" && !istAblehnung(e.text));
  const out: Falschaussage[] = [];
  for (const { satz } of saetzeMitStelle(text)) {
    // Eine Frage behauptet nichts, und in den Vorschlaegen steht, was ER antworten koennte.
    if (/\?[\s»"“”)*_]*$/.test(satz) || satz.trimStart().startsWith("[[")) continue;
    const t = teile(satz);
    const uhr = t.map((x) => uhrBefund(x, stand)).find((b) => b && !(gesendet && b.ersatz === NOCH_NICHT));
    const flach = normalisiere(satz.replace(/[*_]+/g, ""));
    const befund =
      uhr?.befund ??
      t.map((x) => planBefund(x, stand)).find(Boolean) ??
      t.map((x) => inhaltBefund(x, stand)).find(Boolean) ??
      (geaendert ? zusageBefund(flach, stand) : null) ??
      zielBefund(flach, text, stand) ??
      schonBefund(normalisiere(satz), stand);
    if (!befund) continue;
    out.push({
      art: "plan",
      satz: satz.trim(),
      hinweis: `«${kurzZitat(satz)}» stimmt nicht mit dem ueberein, was gespeichert ist. ${befund}`,
      ersatz: uhr?.ersatz ?? "Schau für den genauen Stand kurz in deinen Plan.",
    });
  }
  return out.length > 0 ? out : null;
}
