// Welche Tage und Einheiten meint er? (R-148, 24.12.2026)
//
// ── DIE FAELLE ─────────────────────────────────────────────────────────────
// 1. «Stell die Schwelle auf Tempo um»: geaendert waren danach auch zwei andere Tage, weil eine
//    Regel es verlangte. Gefragt hat ihn niemand.
// 2. «Ändere noch nichts, sag mir zuerst, was du anpassen würdest»: der Plan war danach umgebaut.
// 3. Eine Bitte zu einem Tag liess den ganzen Plan neu schreiben (update_training_plan).
// 4. «Warum habe ich keine Longruns?»: statt einer Antwort stand ein Longrun im Plan (R-152).
// 5. «Schieb den Longrun auf Samstag»: dort stand die Schwelle. Der Coach tauschte beide und schrieb
//    danach selbst, der Sonntag sei dafuer der schlechteste Platz. Gefragt hat er nicht.
//
// ── LIEBER ZU WENIG ALS FALSCH AUFHALTEN ───────────────────────────────────
// Aufgehalten wird nur, was sicher ist: er nennt einen Tag oder eine Einheit, und die Aenderung
// trifft weder das eine noch das andere. Nennt er nichts Bestimmtes, die Woche, Ferien oder einen
// Infekt, gilt der ganze Plan. Der Athlet verliert nichts: der Coach nennt die Aenderung und fragt.
//
// Gemessen an 2184 echten Nachrichten. Rein, ohne Datenbank.

import { leseMarker } from "../chatMarker";
import { sportFamilie, type SportFamilie } from "../sportFamilie";
import { verlangtTausch } from "../planTausch";
import { shiftIsoDate } from "../time";
import { normalisiere, saetzeMitStelle } from "./aussagen";

export type Umfang = {
  /** Er will ausdruecklich (noch) keine Aenderung: dieser Aufruf schreibt nichts. */
  nichts: boolean;
  /** Er will nur etwas wissen: zuerst die Antwort, dann das Angebot (R-152). */
  frage: boolean;
  /** Er spricht vom ganzen Plan, einer Zeitspanne oder seiner Gesundheit. */
  ganz: boolean;
  /** Nur diese Tage und Einheiten. null, wenn er nichts Bestimmtes nennt oder `ganz` gilt. */
  nur: { tage: ReadonlySet<string>; familien: ReadonlySet<SportFamilie>; worte: ReadonlySet<string> } | null;
  /** Er spricht von einem Tausch, oder er antwortet auf die Frage, was mit einer Einheit werden soll. */
  tausch: boolean;
  /** Was er gerade sagt. Stimmt er dem Coach zu, auch dessen Nachricht. */
  jetzt: string;
};

const WOCHENTAGE = ["so", "mo", "di", "mi", "do", "fr", "sa"];
/** «nächsten Dienstag» kann in zwei Tagen sein oder in neun: beide zaehlen. */
const TAGE_VORAUS = 13;

const LANG = /\b(sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag)/g;
/** Kurz geschrieben nur dort, wo es einen Tag meint: «so» und «do» sind sonst Woerter. */
const KURZ_GROSS = /(?<![\p{L}\p{N}-])(Mo|Di|Mi|Do|Fr|Sa)(?![\p{L}\p{N}])/gu;
const KURZ_KLEIN = /\b(?:am|auf|vom|den|ab|bis|statt|naechsten|kommenden|und|oder) (mo|di|mi|do|fr|sa|so)\b(?= *(?:$|[.,;:!?/+-]|und|oder|auf|statt|mit))|\b(mo|di|mi|do|fr|sa|so)\.(?= |$)/g;
const DATUM = /(?<![\d.,])(\d{1,2})\.\s?(\d{1,2})\.?(?:20\d\d|2\d)?(?![\d,])(?!\s*(?:min|km|kg|std|h\b|w\b|%|m\b))/g;
const TAG_NUMMER = /\b(?:am|vom|den|der|auf den|bis) (\d{1,2})\.(?! ?\d)/g;

/** Alle Tage ab heute, die der Text meinen kann. */
export function genannteTage(text: string, heute: string): Set<string> {
  const out = new Set<string>();
  const n = normalisiere(text);
  const kommende = Array.from({ length: TAGE_VORAUS + 1 }, (_, i) => shiftIsoDate(heute, i));
  const wochentag = (w: string) => kommende.filter((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === WOCHENTAGE.indexOf(w)).forEach((d) => out.add(d));
  if (/\bheute\b/.test(n)) out.add(heute);
  // «Heute Morgen» und «am Morgen» meinen nicht morgen.
  if (/\bmorgen\b/.test(n.replace(/\b(?:heute|mittwoch|\w+tag)(?: am)? morgen\b|\b(?:am|jeden|guten|diesen|den) morgen\b/g, ""))) out.add(shiftIsoDate(heute, 1));
  if (/\buebermorgen\b/.test(n)) out.add(shiftIsoDate(heute, 2));
  for (const [w] of n.matchAll(LANG)) wochentag(w.slice(0, 2));
  for (const [, w] of text.matchAll(KURZ_GROSS)) wochentag(w.toLowerCase());
  for (const m of n.matchAll(KURZ_KLEIN)) wochentag(m[1] ?? m[2]);
  if (/\bSa ?(?:und|oder|[/+&,–-]) ?So\b/.test(text)) wochentag("so");
  if (/\bwochenende?\b|\bweekend\b/.test(n)) for (const w of ["sa", "so"]) wochentag(w);
  const alsDatum = (tag: number, monat: number) => {
    if (tag < 1 || tag > 31 || monat < 1 || monat > 12) return;
    const jahr = Number(heute.slice(0, 4));
    const iso = (j: number) => `${j}-${String(monat).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;
    out.add(iso(jahr) < heute ? iso(jahr + 1) : iso(jahr));
  };
  for (const [, t, m] of n.matchAll(DATUM)) alsDatum(Number(t), Number(m));
  for (const [, t] of n.matchAll(TAG_NUMMER)) {
    const d = kommende.concat(Array.from({ length: 21 }, (_, i) => shiftIsoDate(heute, TAGE_VORAUS + 1 + i))).find((x) => Number(x.slice(8, 10)) === Number(t));
    if (d) out.add(d);
  }
  return out;
}

const UNSCHARF = new Set(["einheit", "training", "trainings", "woche", "heute", "morgen", "minuten", "statt", "ruhetag", "locker", "lockere", "lockerer", "lockeres", "ganzkoerper", "easy"]);
const worteIn = (t: string): string[] => normalisiere(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^\d/.test(w) && !UNSCHARF.has(w));
/** Woerter, die eine Einheit meinen, ohne die Sportart zu nennen. */
const EINHEIT = /\b(?:schwelle\w*|intervall\w*|tempo(?:lauf|einheit|training|dauerlauf)\w*|hit\b|vo2\w*|longrun|long run|lange[nr]? (?:lauf|ausfahrt|einheit)|ausfahrt|mobility|yoga|dehnen|stretching|(?:feld|stufen|leistungs|rampen|ftp|lauf|rad|schwellen|cooper)?-?tests?|sprints?|fahrtspiel|koppel\w*|ruhetag\w*)\b/g;

function genannteEinheiten(text: string): { familien: Set<SportFamilie>; worte: Set<string> } {
  const familien = new Set<SportFamilie>();
  // Ohne Umlaute: «Kraftübungen» erkennt sportFamilie sonst nicht. Eine Ausfahrt ist eine Einheit auf dem Rad: «die
  // Ausfahrt länger, dafür fällt der Lauf weg» nannte sonst nur den Lauf.
  for (const w of normalisiere(text).replace(/\bfahrrad|\bausfahrt(?:en)?\b/g, "rad").split(/[^a-z0-9]+/)) {
    const f = w.length > 1 ? sportFamilie(w) : null;
    if (f && f !== "sonst") familien.add(f);
  }
  return { familien, worte: new Set([...normalisiere(text).matchAll(EINHEIT)].flatMap(([w]) => worteIn(w))) };
}

/** Er will den Plan neu geordnet haben: dann darf sich darin alles bewegen. */
const UMPLANEN = [
  /\b(?:umplan\w*|neu(?:er|en)? plan\w*|plan\w* neu|umbau\w*|ueberarbeit\w*)\b/,
  /\b(?:ganze[rnms]?|restliche[rnms]?|gesamte[rnms]?|komplette?[rnms]?) (?:\w+ )?(?:plan|woche|trainingsplan|planung)\b/,
  /\balle[sn]?\b.{0,40}\b(?:\w*schieb\w*|rutsch\w*|verleg\w*)\b|\b(?:\w*schieb\w*|rutsch\w*|verleg\w*)\b.{0,30}\balle[sn]?\b/,
];
/** Er meint mehr als einen Tag: die Woche, eine Zeitspanne, etwas Dauerhaftes, oder es geht um seine Gesundheit. */
const GANZER_PLAN = [
  ...UMPLANEN,
  /\bplan\w*\b.{0,40}\b(?:anpass\w*|aender\w*|umstell\w*|um)\b|\b(?:pass|aender\w*|stell)\b.{0,30}\bplan\w*\b/,
  /\b(?:diese[rn]?|naechste[rn]?|kommende[rn]?|jede[rn]?|pro|der|die|ganze[rn]?|letzte[rn]?|eine[rn]?|zwei|drei|vier|\d+) wochen?\b/,
  // Wochenstunden, Doppeltage, eine Vorbereitung: das trifft immer mehrere Tage.
  /\b(?:[4-9]|[12]\d)(?:[.,]\d)? ?(?:h|std|stunden)\b|\bdoppel(?:tag|einheit)\w*\b|\b(?:bereite?|vorbereit\w*|normalen? plan)\b/,
  /\b(?:alles|alle|allen|ueberall|jede[rnms]?|immer|generell|grundsaetzlich|kuenftig|zukunft|dauerhaft|woechentlich|taeglich)\b/,
  /\bab (?:jetzt|sofort|heute|morgen|naechste\w*|dem|\w+tag|\d)|\bbis (?:zum|zur|ende|naechste\w*|und mit|\w+tag|mittwoch|\d{1,2}\. ?\d|\d{1,2}\. \w)/,
  /\b(?:ferien|urlaub|reise|verreis\w*|krank\w*|erkaelte\w*|fieber\w*|grippe|corona|verletz\w*|schmerz\w*|weh)\b/,
  /\b(?:reduzier\w*|oefters?|haeufiger|seltener)\b|\b(?:mehr|weniger) (?:einheiten|training\w*|kraft\w*|lauf\w*|jogg\w*|rad\w*|velo\w*|schwimm\w*|umfang|volumen|ausdauer\w*|intervall\w*|hart\w*|km|kilometer|stunden|ruhetage?)\b/,
  // «Ich mag nicht mehr laufen» gilt auf Dauer, «heute nicht mehr aufs Rad» nur heute.
  /^(?![\s\S]*\b(?:heute|morgen|gestern)\b)[\s\S]*\b(?:nicht|keine?n?(?: \w+)?) mehr\b/,
  /\b\d ?(?:x|mal) (?:pro|die|in der) woche\b/,
];

/** «Ändere noch nichts», «nichts ändern», «den Plan nicht anpassen», «lass den Plan so». */
const NICHTS_AENDERN =
  /\b(?:aender|aendere|aendern|anpassen|pass|umstellen|umplanen|verschieb|verschiebe|verschieben)\b[^.!?,;]{0,25}\b(?:noch |bitte |jetzt |erst(?: ?mal)? )*nichts\b|(?<!\bich )\bmache? (?:bitte )?(?:noch|erst(?: ?mal)?|vorerst) nichts\b|\bnichts (?:aendern|anpassen|umstellen|verschieben|umplanen|am plan (?:aendern|machen))\b|\bplan\b[^.!?,;]{0,15}\bnicht (?:aendern|anpassen|umstellen|umplanen|anfassen)\b|\b(?:noch|jetzt) nicht (?:aendern|anpassen|umstellen|umplanen|eintragen|verschieben)\b|\blass den plan (?:bitte )?(?:so|wie er ist|stehen)\b/;
/** Eine Bitte daneben: «am Dienstag nichts ändern, aber schieb den Longrun auf Sonntag». */
const AUFTRAG = /\b(?:verschieb|schieb|tausch|streich|kuerz|verlaenger|trag|setz|leg|nimm|ersetz|wechsl?e?l?|stell|mach)e?\b(?![^.!?]{0,40}\bnichts\b)/;

/** «Ändere noch nichts, sag mir zuerst, was du anpassen würdest.» */
export const willNichts = (text: string): boolean => {
  const teile = normalisiere(text).split(/[.!?\n]+|,? (?:aber|sondern|dafuer|jedoch) /).filter((t) => t.trim());
  return teile.some((t) => NICHTS_AENDERN.test(t)) && !teile.some((t) => !NICHTS_AENDERN.test(t) && AUFTRAG.test(t));
};

/** So beginnt eine Frage, die nur eine Auskunft will. */
const AUSKUNFT =
  /^\W*(?:(?:und|aber|also|oder|ah+|hm+|ok(?:ay)?|hey|hallo|hoi|hi|sag mal|noch eine|eine|kurze|frage)\b\W*)*(?:\w+ ){0,3}?(?:warum|wieso|weshalb|was (?:heisst|bedeutet|ist|sind|bringt|genau|meinst|denkst|haeltst|sagst)|wie (?:meinst|kommst|rechnest|ist|sind|war|hoch|viel\w*|lang\w*|weit|schnell|sieht|steht)|wann|welche\w*|wozu|wofuer|stimmt|stimmen|ist (?:das|es|der|die|dies\w*|mein\w*)|sind (?:das|die|meine)|macht (?:das|es) sinn|lohnt|passt das|reicht das)\b/;
/** Eine Bitte, ein Wunsch, eine Einschraenkung oder seine Gesundheit: dann darf der Coach handeln. */
const MEHR_ALS_FRAGE = [
  /\b(?:kannst|koennt\w*|kann|koennen|darf|duerf\w*|soll\w*|geht|ginge|gehts|moechte\w*|will|wollen|wuerde\w*|haette\w*|waere\w*|muss|bitte|lieber|besser|statt|stattdessen|gern\w*)\b/,
  /\b(?:nicht|kein\w*|nie)\b[^?]*\b(?:geaendert|angepasst|verschoben|eingetragen|gestrichen|drin|raus|uebernommen|auf der uhr|auf meiner uhr|synch\w*)\b|\b(?:immer ?noch|schon wieder|noch immer|trotzdem|abgemacht|besprochen|gesagt|vergessen)\b|\b(?:warum|wieso|weshalb) (?:nicht\b|[^?]*\bnoch\b)/,
  /krank|erkaelt|fieber|grippe|infekt|verletz|schmerz|\bweh\b|\btut\b|\bhals|huste|schnupf|atemnot|schwindel|muede|erschoepf|kaputt|\bzieh/,
];
/** «Sag ehrlich», «danke»: aendert nichts daran, dass es eine Frage ist. */
const BEIWERK = /^\W*(?:sag (?:mir )?(?:bitte )?(?:ehrlich|mal)|ehrlich|danke\w*|merci|gruss|hallo|hey|hoi|hi)\b[^.!?]{0,20}$/;

/** «Warum habe ich am Dienstag Kraft?», «Ist das eine gute Idee? Sag ehrlich.» Im Zweifel nein. */
export const nurFrage = (text: string): boolean => {
  const saetze = [...normalisiere(text).matchAll(/([^.!?\n]+)([.!?\n]*)/g)].map(([, s, z]) => ({ s: s.trim(), frage: z.includes("?") })).filter((x) => /[a-z]/.test(x.s));
  const fragen = saetze.filter((x) => AUSKUNFT.test(x.s) && (x.frage || /^\W*(?:warum|wieso|weshalb)\b/.test(x.s)));
  return fragen.length > 0 && saetze.every((x) => fragen.includes(x) || BEIWERK.test(x.s)) && !MEHR_ALS_FRAGE.some((r) => saetze.some((x) => r.test(x.s))) && !AUFTRAG.test(normalisiere(text));
};
/** Hat er eben davor um etwas gebeten? Dann ist «Warum steht da noch …?» die Erinnerung daran. */
const batEben = (davor: readonly string[]): boolean => davor.some((t) => !nurFrage(t) && (MEHR_ALS_FRAGE.some((r) => r.test(normalisiere(t))) || AUFTRAG.test(normalisiere(t))));

/** «Dort steht die Schwelle, die müsste auf den Sonntag. Passt das?» Was er danach schreibt, ist die Antwort. */
const WOHIN =
  /\b(?:\w*tausch\w*|rutsch\w*|\w*schieb\w*|\w*schoben|verleg\w*|umleg\w*|streich\w*|gestrichen|wegf\w*|weglass\w*|faellt|ausfall\w*|woanders\w*|weich\w*|platz)\b|\bauf (?:den )?(?:\w+tag|mittwoch|morgen|uebermorgen)\b/;
/** Die Frage selbst oder der Satz daneben: im Morgenbericht steht oft irgendwo ein «fällt» und am Ende eine Frage. */
const fragtWohin = (coach: string): boolean => {
  const saetze = saetzeMitStelle(coach).map((s) => normalisiere(s.satz));
  return saetze.some((s, i) => s.includes("?") && saetze.slice(Math.max(0, i - 1), i + 2).some((x) => WOHIN.test(x)));
};
/** «Ja», «ok, aber Kraft lieber am Freitag»: er antwortet auf den Vorschlag des Coachs. */
const ZUSTIMMUNG = /^\W*(?:ja+|jo+|jep|jap|yes|yep|ok(?:ay|ey|ei|i)?|passt|gut|genau|klar|sicher|gern\w*|einverstanden|abgemacht|mach\w*|super|perfekt|top|voll|stimmt|bitte|option|variante)\b|^[^\p{L}\p{N}]*[👍👌✅🙏]/u;

const nurWorteIn = (t: string): string => normalisiere(t).replace(/[^a-z0-9]+/g, " ").trim();
/**
 * Tippt er einen Knopf dieser Nachricht an, nimmt er an, was darin steht, auch wenn der Knopf selbst eine
 * Einheit nennt: «Intervalle statt Kraft» stand am Dienstag, und dass dafuer der Samstag kuerzer wird, stand im
 * Text darueber (28.12.2026).
 */
export const istKnopf = (text: string, coach: string): boolean => {
  const seins = nurWorteIn(text);
  return seins !== "" && leseMarker(coach).chips.some((c) => nurWorteIn(c.text) === seins);
};

/**
 * Der Umfang seiner Bitte aus der aktuellen Nachricht und dem, was er eben davor schrieb.
 * `coach` ist die letzte Nachricht des Coachs: stimmt er ihr zu, gilt auch, was dort steht.
 * `seither`: seine Nachrichten seit dieser, oft schickt er zwei hintereinander.
 */
export function anfrageUmfang(p: { text: string; davor?: readonly string[]; seither?: readonly string[]; coach?: string | null; heute: string }): Umfang {
  const text = p.text.trim();
  const eigene = [text, ...(p.davor ?? [])];
  const seins = (ts: readonly string[]) => {
    const einheiten = ts.map(genannteEinheiten);
    return {
      tage: new Set(ts.flatMap((t) => [...genannteTage(t, p.heute)])),
      familien: new Set(einheiten.flatMap((e) => [...e.familien])),
      worte: new Set(einheiten.flatMap((e) => [...e.worte])),
    };
  };
  const leer = (u: NonNullable<Umfang["nur"]>) => u.tage.size + u.familien.size + u.worte.size === 0;
  const nichts = willNichts(text);
  const frage = nurFrage(text) && !batEben((p.davor ?? []).filter((t) => t.trim() !== text));
  // Nennt er selbst nichts und antwortet kurz, spricht er von dem, was der Coach eben schrieb.
  const nenntNichts = leer(seins([text]));
  const zumCoach = p.coach && (ZUSTIMMUNG.test(normalisiere(text)) || (text.length <= 60 && nenntNichts) || istKnopf(text, p.coach));
  const worte = zumCoach && p.coach ? [...eigene, p.coach] : eigene;
  const coach = p.coach ?? "";
  const antwortet = fragtWohin(coach) && (!!zumCoach || [...genannteEinheiten(text).worte].every((w) => normalisiere(coach).includes(w)));
  const tausch = antwortet || worte.some(verlangtTausch);
  const jetzt = [text, ...(p.seither ?? []), ...(nenntNichts ? (p.davor ?? []) : []), ...(zumCoach && p.coach ? [p.coach] : [])].join("\n");
  if (worte.some((t) => GANZER_PLAN.some((r) => r.test(normalisiere(t))))) return { nichts, frage, ganz: true, nur: null, tausch, jetzt };
  const nur = seins(worte);
  return { nichts, frage, ganz: false, nur: leer(nur) ? null : nur, tausch, jetzt };
}

/** Eine Einheit, die von der Aenderung betroffen ist: die bestehende oder die neue. */
export type Betroffen = { date: string; title?: string | null; detail?: string | null; watchSport?: string | null; sessionTyp?: string | null };

const familieVon = (z: Betroffen): SportFamilie | null => sportFamilie(z.title, z.watchSport, z.sessionTyp === "kraft" ? "kraft" : null);
/** «Langer Lauf», «long run» und «Longrun» sind dieselbe Einheit. */
const LANGER_LAUF = /\blong ?runs?\b|\blange[nrsm]? (?:dauer)?(?:lauf|laeufe|ausfahrt|einheit)\b/g;
/** Die Sportart allein nennt keine bestimmte Einheit, wenn beide dieselbe haben. */
const KEIN_NAME = /^(?:einheit(?:en)?|trainings?|woche|heute|morgen|abend|minuten|statt|plan|lauf(?:en)?|laeufe|joggen|run|rad(?:fahren)?|velo|bike|kraft(?:training|einheit)?|schwimm\w*)$/;
/** Wortanfaenge: «Schwellenlauf» und «Schwelle», «lockeren» und «Lockerer», aber nicht «schwer» und «Schwelle». */
const anfaenge = (t: string): string[] =>
  normalisiere(t).replace(LANGER_LAUF, "longrun").split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^\d/.test(w) && !KEIN_NAME.test(w)).map((w) => w.slice(0, 6));
const FAELLT_WEG = /\b(?:stattdessen|ersetz\w*|streich\w*|gestrichen|loesch\w*|weglass\w*|(?:kann|darf|soll|faellt|lass\w*|nimm)\b[^,;]{0,25}\b(?:weg|aus|raus))\b/;
/** «Die Einheit dort kannst du streichen»: gemeint ist dieser Tag, nicht «streich den Sonntag». */
const sagtWeg = (text: string, tag: string, heute: string): boolean =>
  text.split(/[.,;!?\n]+|\bund\b/).some((t) => {
    const tage = genannteTage(t, heute);
    return FAELLT_WEG.test(normalisiere(t)) && (tage.size === 0 || tage.has(tag));
  });

/**
 * Eine Einheit kommt auf den Tag einer anderen, und die andere muss weichen. Von welchen hat er
 * nicht gesprochen? Die Sportart zaehlt nur, wenn sie die Beteiligten unterscheidet: «schieb den
 * Longrun auf Samstag» nennt einen Lauf, nicht die Schwelle, die dort steht.
 */
export function ungenannt<T extends Betroffen>(umfang: Umfang, weichen: readonly { zeile: T; durch: T; nach: string | null }[], heute: string): { zeile: T; durch: T; nach: string | null }[] {
  const n = normalisiere(umfang.jetzt);
  if (umfang.tausch || UMPLANEN.some((r) => r.test(n))) return [];
  const beteiligt = [...new Set(weichen.flatMap((w) => [w.zeile, w.durch]))];
  const worte = anfaenge(umfang.jetzt);
  const { familien } = genannteEinheiten(umfang.jetzt);
  const genannt = (z: T): boolean => {
    const f = familieVon(z);
    if (f != null && f !== "sonst" && familien.has(f) && beteiligt.filter((x) => familieVon(x) === f).length === 1) return true;
    return anfaenge(z.title ?? "").some((a) => worte.some((w) => a.startsWith(w) || w.startsWith(a)));
  };
  // «Ich bin in den Ferien», «ab jetzt nur am Morgen»: er nennt keine Einheit und ueberlaesst es dem Coach.
  if (!beteiligt.some(genannt) && GANZER_PLAN.some((r) => r.test(n))) return [];
  return weichen.filter((w) => !genannt(w.zeile) && !(w.nach == null && sagtWeg(umfang.jetzt, w.zeile.date, heute)));
}

/** Trifft die Aenderung nichts, was er genannt hat? `tage` sind Quelle und Ziel, `einheiten` alles, was sich dort aendert. */
export function ausserhalb(umfang: Umfang, tage: readonly string[], einheiten: readonly Betroffen[]): boolean {
  const nur = umfang.nur;
  if (!nur) return false;
  if (tage.some((d) => nur.tage.has(d))) return false;
  return !einheiten.some((z) => {
    const f = familieVon(z);
    return (f != null && (f === "sonst" || nur.familien.has(f))) || worteIn(z.title ?? "").some((w) => nur.worte.has(w));
  });
}
