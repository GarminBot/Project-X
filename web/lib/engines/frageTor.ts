// Das Frage-Tor: darf der Coach das jetzt fragen? (R-141 und R-151, Auftrag «Gespraech und
// Glaubwuerdigkeit», 24.12.2026)
//
// WARUM: er traegt sein Fruehstueck ein, und darunter steht wieder «Und wie geht es der Wade?», zum
// dritten Mal an diesem Tag und jedes Mal von einem anderen Schreiber. Gemessen an 5700 Nachrichten:
// 43-mal dieselbe Zustandsfrage am selben Tag ohne eine Antwort dazwischen, 42-mal nach zwei Tagen ohne
// Antwort weitergefragt, und rund die Haelfte davon in Antworten des Chats.
//
// DIE REGELN, je Thema (das Feld der Antwort, bei einer Beschwerde die Stelle, beim Empfinden die Einheit):
//   besprochen   er hat in den letzten 6 Stunden darueber geschrieben
//   heute        an diesem Tag schon gefragt, gleich von wem
//   beantwortet  seine Antwort gilt, bis die Stelle wieder belastet wurde oder drei Tage alt ist
//   ruht         seit zwei Tagen ohne Antwort; erst wieder, wenn er davon spricht, und einmal nach der
//                ersten Belastung der Stelle, seit die Frage ruht
// Belastet er die Stelle NACH seiner Antwort, ist das eine neue Frage, und am Morgen danach noch eine:
// «besser, gleich oder schlechter» entscheidet, ob die Sportart pausiert (lib/beschwerden.ts). Krankheit
// und Warnzeichen ruhen nie: bis zu seiner Antwort bleibt der Plan gesperrt (S-14).
//
// Im Chat gilt das nur fuer die angehaengte Frage: spricht er selbst davon, antwortet er gerade darauf,
// oder will er wissen, ob er trainieren soll, darf der Coach nachfragen.
//
// Rein, ohne Datenbank: die Regeln stehen in tests/frageTor.test.mjs, geladen wird in lib/gespraechsStand.ts.

import type { Beschwerde } from "@/db/schema";
import { betroffeneSportarten } from "../beschwerdeRueckkehr";
import { normalisiereBeschwerden, offeneBeschwerden } from "../beschwerden";
import { leseMarker } from "../chatMarker";
import { koerperStellen } from "../koerperRegion";
import { belastetStelle } from "../nachEinheitFrage";
import { passtZurEinheit, sportFamilie } from "../sportFamilie";
import { STARTWERTE } from "../startwerte";
import { textAehnlichkeit } from "../tonalitaet";
import { ortszeitAusStempel, ortszeitZuDate, shiftIsoDate, zonenTeile } from "../time";
import { BESCHWERDE_FELD, FELDER, KRANK_FELD, MORGEN_FELD, RPE_FELD, SCHLAF_FELD, feldDer, istNurSkala, klar, ohneFragen, ohneMarker, stelltFrage, teilfragen, type Teilfrage } from "./fragen";
import type { FadenZeile } from "./gespraechsFaden";

export type TorEinheit = { id: string; type: string; title?: string | null; date: string; startedAt?: string | null; durationMin?: number | null; createdAt?: Date | string | null; rpe?: number | null };

export type FrageStand = {
  /** Der Verlauf, aelteste zuerst. Seine aktuelle Nachricht darf schon darin stehen. */
  zeilen: readonly FadenZeile[];
  einheiten: readonly TorEinheit[];
  /** Roh aus dem Profil. */
  beschwerden: unknown;
  zone: string;
};

export type Sperrgrund = "besprochen" | "heute" | "beantwortet" | "ruht";
export type Sperre = { grund: Sperrgrund; seit: number };
export type GestricheneFrage = { frage: string; feld: string | null; grund: Sperrgrund };

export type TorOptionen = {
  /** Seine Nachricht, auf die gerade geantwortet wird. Ohne sie: eine Nachricht von sich aus. */
  aktuell?: string | null;
  /** Die Einheit, von der die Nachricht handelt. Sonst gilt die letzte, die vor der Frage endete. */
  einheit?: string | null;
  /** Nur zaehlen, was danach geschrieben wurde: eine geplante Nachricht entstand aus einem Gespraech. */
  nurNach?: Date | null;
};

const G = STARTWERTE.gespraech;
const STUNDE = 3_600_000;
const TAG = 24 * STUNDE;
/** Aehnlich lautende Fragen ohne Zustand («Was steht heute noch an?») zaehlen nur so lange als dieselbe. */
const AEHNLICH_TAGE = 7;
const AEHNLICH_AB = 0.6;

// ── DAS THEMA EINER FRAGE ───────────────────────────────────────────────────

type Thema = { feld: string | null; stellen: ReadonlySet<string>; einheit: string | null; text: string };

/** Uebungen, Pulssensor und tastende Finger nennen eine Stelle und meinen sie nicht: «Wadenheben 3x15», «wenn du mit dem Daumen drueckst». */
const NUR_NAME = /\bmit (?:dem|den|der|deinem|deinen|deiner) (?:daumen|finger\w*|h(?:a|ä|ae)nd\w*)|\b(?:waden?|schulter|r(?:ü|ue)cken|h(?:ü|ue)ft|bauch|bein|bizeps|trizeps|knie)-?(?:heb|dr(?:ü|ue)ck|streck|press|curl|beug|training|(?:ü|ue)bung)\w*|\bfinger-?(?:ruhe)?puls\w*/gi;
const ohneNamen = (text: string): string => text.replace(NUR_NAME, " ");

const ZUSTAND: ReadonlySet<string> = new Set([KRANK_FELD, BESCHWERDE_FELD, RPE_FELD, MORGEN_FELD, SCHLAF_FELD]);
const KEINE: ReadonlySet<string> = new Set();
const WARNZEICHEN = "warnzeichen";
const WARN = /atemnot|luftnot|brustdruck|brustschmerz|schwindel|ohnmacht|herzstolpern|herzrasen/;
const stellenIm = (text: string): ReadonlySet<string> => (WARN.test(klar(text)) ? new Set([WARNZEICHEN]) : koerperStellen(ohneNamen(text)));

/** «Wie war's?», «Wie lief der Lauf?»: gefragt ist das Empfinden, auch ohne das Wort. */
const UEBER_DIE_EINHEIT =
  /\bwie (?:war|waren|lief|liefen|ging|fandest du)\b(?:(?:'?s| es| das)?(?: heute| denn| so| fuer dich)*\W*$|[^?]{0,40}\b(?:\w*training|\w*einheit|\w*lauf|\w*fahrt|kraft\w*|\w*spiel|match|intervalle?|longrun|ride|rolle|session|workout)\b)/;

const zeit = (v: Date | string): number => (v instanceof Date ? v : new Date(v)).getTime();

/** Ohne Startzeit gilt der Moment, in dem die Einheit eintraf. */
function endeVon(e: TorEinheit, zone: string, jetzt: number): number {
  const uhr = ortszeitAusStempel(e.startedAt);
  const start = uhr ? ortszeitZuDate(`${e.date} ${uhr}`, zone) : null;
  const ende = start ? start.getTime() + Math.max(0, e.durationMin ?? 0) * 60_000 : e.createdAt ? zeit(e.createdAt) : (ortszeitZuDate(`${e.date} 23:59`, zone)?.getTime() ?? jetzt);
  return Math.min(ende, jetzt);
}

function gleichesThema(a: Thema, b: Thema): boolean {
  if (a.feld !== b.feld) return false;
  if (a.feld === RPE_FELD) return a.einheit === b.einheit;
  if (a.feld === BESCHWERDE_FELD) return beruehren(a.stellen, b.stellen);
  return (a.feld !== null && ZUSTAND.has(a.feld)) || textAehnlichkeit(klar(a.text), klar(b.text)) >= AEHNLICH_AB;
}
/** «Hast du noch Schmerzen?» meint jede Stelle. Ein Warnzeichen ist nie «die Wade». */
const beruehren = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.has(WARNZEICHEN) !== b.has(WARNZEICHEN) ? false : a.size === 0 || b.size === 0 || [...a].some((x) => b.has(x));

// ── WAS ER DAZU SCHRIEB ─────────────────────────────────────────────────────

/** Spricht dieser Text von sich aus vom Thema? */
function sprichtAn(text: string, t: Thema): boolean {
  const roh = ohneNamen(ohneMarker(text));
  const nennt = FELDER.find((f) => f.feld === t.feld)?.re.test(klar(roh)) ?? false;
  if (t.feld !== BESCHWERDE_FELD) return nennt;
  // «Ich spuere die Wade nicht mehr» redet davon, auch ohne das Wort Schmerz.
  const stellen = stellenIm(roh);
  return (nennt || stellen.size > 0) && beruehren(stellen, t.stellen);
}

/** Nur eine Quittung: sie beantwortet keine Frage nach seinem Zustand. */
const QUITTUNG = /^(?:ok|okay|okey|oki+|danke\w*|dir|merci|thx|verstanden|mach ich|👍|👌|🙏|✅|\s|[!.,:)])+$/u;
/** Woran man eine Antwort erkennt, die das Thema nicht nennt: «Alles gut», «Ruhiger geworden», «so 2». */
const ANTWORTWORT =
  /\d|\b(?:ja|jap|nein|nicht\w*|noch|gut|gar|super|top|besser|schlecht\w*|schlimm\w*|ruhig\w*|weg|leicht\w*|stark\w*|okay|passt|merk\w*|spuer\w*|fuehl\w*|geht|alles|normal|locker|easy|streng|hart|muede|zaeh|kaum|wenig|etwas|bisschen|immer|wieder)\b/;
const ESSEN = /\b(?:gegessen|getrunken|\w*essen|fruehstueck\w*|zmorg\w*|zmittag\w*|znacht\w*|znuni|zvieri)\b/;

/** Beantwortet diese Nachricht die Frage, auf die sie direkt folgt? */
function istAntwort(text: string, t: Thema): boolean {
  if (sprichtAn(text, t)) return true;
  const n = klar(ohneMarker(text));
  if (!n || n.includes("?") || QUITTUNG.test(n) || ESSEN.test(n) || feldDer(text) !== null) return false;
  return n.length <= 25 || (n.length <= 160 && ANTWORTWORT.test(n));
}

type Gestellt = { i: number; am: number; thema: Thema };

/** Alle Fragen, die der Coach in diesem Verlauf gestellt hat, die Skala und die Morgenkarte mitgezaehlt. */
function gestellt(v: Pick<Vorbereitet, "s" | "enden">): Gestellt[] {
  const out: Gestellt[] = [];
  v.s.zeilen.forEach((z, i) => {
    if (z.role === "user" || !/\?|\[\[/.test(z.content)) return;
    const am = zeit(z.createdAt);
    const m = leseMarker(z.content);
    const themen = teilfragen(z.content).map((f) => themaDer(f, v, am, m.rpe));
    if (m.rpe && !themen.some((t) => t.feld === RPE_FELD)) themen.push({ feld: RPE_FELD, stellen: KEINE, einheit: m.rpe, text: "" });
    if (m.morgenCheck && !themen.some((t) => t.feld === MORGEN_FELD)) themen.push({ feld: MORGEN_FELD, stellen: KEINE, einheit: null, text: "" });
    for (const thema of themen) out.push({ i, am, thema });
  });
  return out;
}

/** Was die Frage meint. `einheit`: die Einheit, von der die Nachricht handelt. */
function themaDer(f: Teilfrage, v: Pick<Vorbereitet, "s" | "enden">, am: number, einheit?: string | null): Thema {
  const text = ohneNamen(f.text);
  const stellen = stellenIm(f.text);
  let feld = text === f.text ? f.feld : feldDer(text);
  // «Wie hat sich die Kraft angefuehlt, oder hats gezwickt?» nennt keine Stelle: gefragt ist die Einheit.
  if (feld === null || (feld === BESCHWERDE_FELD && stellen.size === 0)) feld = nachEinheit(text) ? RPE_FELD : feld;
  if (feld !== RPE_FELD) return { feld, stellen: feld === BESCHWERDE_FELD ? stellen : KEINE, einheit: null, text: f.text };
  return { feld, stellen: KEINE, einheit: einheit ?? gemeinteEinheit(text, v, am), text: f.text };
}
const nachEinheit = (text: string): boolean => {
  const n = klar(text);
  return UEBER_DIE_EINHEIT.test(n) || FELDER.find((x) => x.feld === RPE_FELD)!.re.test(n);
};

/**
 * Die letzte Einheit, die vor der Frage zu Ende war und zur genannten Sportart passt. Liegt sie mehr als
 * einen Tag zurueck, ist eine gemeint, die (noch) nicht aufgezeichnet ist: dann zaehlt der Tag der Frage.
 */
function gemeinteEinheit(text: string, v: Pick<Vorbereitet, "s" | "enden">, am: number): string {
  const sport = sportFamilie(text);
  let id = "";
  let ende = am - TAG;
  for (const e of v.s.einheiten) {
    const x = v.enden.get(e.id)!;
    if (x <= am && x > ende && passtZurEinheit(sport, sportFamilie(e.type, e.title))) [id, ende] = [e.id, x];
  }
  return id || `${zonenTeile(new Date(am), v.s.zone).iso} ${sport ?? ""}`;
}

/** Seine naechste Nachricht, wenn zwischen der Frage und ihr hoechstens die Skala kam. */
function antwortDarauf(zeilen: readonly FadenZeile[], g: Gestellt): number | null {
  for (let j = g.i + 1; j < zeilen.length; j++) {
    const z = zeilen[j];
    if (z.role === "user") return istAntwort(z.content, g.thema) ? zeit(z.createdAt) : null;
    if (!istNurSkala(z.content)) return null;
  }
  return null;
}

// ── DAS TOR ─────────────────────────────────────────────────────────────────

/** Fuer einen Verlauf einmal gerechnet, danach je Frage gebraucht. */
type Vorbereitet = { s: FrageStand; enden: ReadonlyMap<string, number>; alle: Gestellt[]; liste: Beschwerde[]; berichtet: number | null };
function vorbereitet(stand: FrageStand, jetzt: Date, opt: TorOptionen): Vorbereitet {
  const ab = opt.nurNach ? opt.nurNach.getTime() : -Infinity;
  const frueh = Math.max(ab, jetzt.getTime() - G.fragenTage * TAG);
  const s: FrageStand = { ...stand, zeilen: stand.zeilen.filter((z) => zeit(z.createdAt) > frueh) };
  const enden = new Map(s.einheiten.map((e) => [e.id, endeVon(e, s.zone, jetzt.getTime())]));
  // «45 Min gespielt, RPE 4»: die Einheit ist gemacht, auch wenn die Uhr sie noch nicht geliefert hat.
  const berichtet = opt.aktuell != null && berichtetTraining(opt.aktuell) ? jetzt.getTime() : null;
  return { s, enden, alle: gestellt({ s, enden }), liste: normalisiereBeschwerden(s.beschwerden), berichtet };
}

/** Ab dieser Stunde ist es der Morgen danach. */
const MORGEN_UHR = "04:00";

/** Wann diese Stelle belastet wurde, aufsteigend. Ohne gemeldete Beschwerde zaehlt jede Einheit. */
function belastungen(t: Thema, v: Vorbereitet): number[] {
  if (t.feld !== BESCHWERDE_FELD) return [];
  const gemeint = (b: Beschwerde): boolean => (b.art === "warnzeichen") === t.stellen.has(WARNZEICHEN) && (t.stellen.size === 0 || b.art === "warnzeichen" || beruehren(koerperStellen(b.ort), t.stellen));
  const sportarten = offeneBeschwerden(v.liste).filter(gemeint).flatMap((b) => betroffeneSportarten(b, v.liste));
  return v.s.einheiten
    .filter((e) => belastetStelle(sportFamilie(e.type, e.title), sportarten))
    .map((e) => v.enden.get(e.id)!)
    .concat(v.berichtet ?? [])
    .sort((a, b) => a - b);
}

function sperreFuer(t: Thema, v: Vorbereitet, jetzt: Date): Sperre | null {
  const jetztMs = jetzt.getTime();
  const tag = (ms: number): string => zonenTeile(new Date(ms), v.s.zone).iso;
  const einheit = t.feld === RPE_FELD ? v.s.einheiten.find((e) => e.id === t.einheit) : undefined;
  if (einheit?.rpe != null) return { grund: "beantwortet", seit: v.enden.get(einheit.id) ?? jetztMs };
  // Was er vor dem Ende der Einheit schrieb, sagt nichts darueber, wie sie war.
  const erstAb = einheit ? v.enden.get(einheit.id)! : -Infinity;
  const fragen = v.alle.filter((g) => gleichesThema(g.thema, t) && ((t.feld !== null && ZUSTAND.has(t.feld)) || jetztMs - g.am <= AEHNLICH_TAGE * TAG));
  let erwaehnt = -Infinity;
  for (const z of v.s.zeilen) if (z.role === "user" && zeit(z.createdAt) >= erstAb && sprichtAn(z.content, t)) erwaehnt = Math.max(erwaehnt, zeit(z.createdAt));
  for (const g of fragen) erwaehnt = Math.max(erwaehnt, antwortDarauf(v.s.zeilen, g) ?? -Infinity);
  const last = belastungen(t, v);
  const morgenDanach = (x: number): number => ortszeitZuDate(`${shiftIsoDate(tag(x), 1)} ${MORGEN_UHR}`, v.s.zone)?.getTime() ?? Infinity;
  const neuBelastet = (seit: number): boolean => last.some((x) => x > seit || (morgenDanach(x) > seit && morgenDanach(x) <= jetztMs));
  const letzte = fragen.at(-1)?.am ?? null;

  if (jetztMs - erwaehnt <= G.themaStunden * STUNDE && !neuBelastet(erwaehnt)) return { grund: "besprochen", seit: erwaehnt };
  if (letzte == null) return null;
  const geantwortet = erwaehnt > letzte;
  if (tag(letzte) === tag(jetztMs) && !(geantwortet && neuBelastet(erwaehnt))) return { grund: "heute", seit: letzte };
  if (geantwortet) {
    if (t.feld === RPE_FELD) return { grund: "beantwortet", seit: erwaehnt };
    const gilt = t.feld === BESCHWERDE_FELD && jetztMs - erwaehnt < G.antwortGiltTage * TAG && !neuBelastet(erwaehnt);
    return gilt ? { grund: "beantwortet", seit: erwaehnt } : null;
  }
  if (t.feld === KRANK_FELD || t.stellen.has(WARNZEICHEN)) return null;
  const erste = fragen.find((g) => g.am > erwaehnt)!.am;
  const ruhtAb = erste + G.frageRuhtNachStunden * STUNDE;
  if (jetztMs < ruhtAb) return null;
  const ausloeser = last.find((x) => x > ruhtAb);
  return ausloeser != null && ausloeser > letzte ? null : { grund: "ruht", seit: erste };
}

// ── IM CHAT ─────────────────────────────────────────────────────────────────

const TRAINING =
  /\b(?:\w*lauf\w*|jog\w*|rad\w*|velo\w*|fahr\w*|\w*spiel\w*|\w*train\w*|einheit\w*|longrun\w*|intervall\w*|tempo\w*|schwell\w*|kraft\w*|plan\w*|wettkampf\w*|pause\w*|ruhetag\w*|sprung\w*|spring\w*|rudern|satz|wdh|gym)\b/;
/** Er erzaehlt von einer Einheit, die er gemacht hat. */
const GEMACHT =
  /\brpe\b|\b(?:gespielt|gelaufen|trainiert|gejoggt|gerannt|gefahren|geradelt|geschwommen|absolviert)\b|\b(?:\w*training|einheit|\w*lauf|\w*spiel|match|kraft)\b.{0,30}\b(?:war|lief|ging|gut|super|hart|streng|fertig|gemacht|geschafft|erledigt)\b/;
const berichtetTraining = (text: string): boolean => GEMACHT.test(klar(ohneMarker(text)));
/** Fragt er, ob und wie er trainieren soll, oder kuendigt er es an? Dann kann die Stelle entscheiden. */
const VORHABEN = /\b(?:geh|gehe|lauf|laufe|spiel|spiele|fahr|fahre|mach|mache|trainier\w*|will|moechte|wuerde|soll|kann|darf) (?:ich|heute|morgen|jetzt|dann)\b|\bich (?:geh|gehe|lauf|laufe|spiel|spiele|fahr|fahre|mach|mache|trainier\w*|will|moechte|wuerde|soll|kann|darf)\b/;
const willTrainieren = (text: string): boolean => {
  const n = klar(text);
  return TRAINING.test(n) && (n.includes("?") || VORHABEN.test(n));
};

/** Gehoert die Frage zu dem, was er gerade schrieb? */
function gehoertDazu(t: Thema, v: Vorbereitet, aktuell: string): boolean {
  if (sprichtAn(aktuell, t) || (t.feld === BESCHWERDE_FELD && willTrainieren(aktuell)) || (t.feld === RPE_FELD && TRAINING.test(klar(aktuell)))) return true;
  // Antwortet er gerade auf eine Frage danach, darf eine zweite dazu folgen («so 2» — «Und beim Gehen?»).
  let ende = v.s.zeilen.length;
  while (ende > 0 && v.s.zeilen[ende - 1].role === "user") ende--;
  let anfang = ende;
  while (anfang > 0 && v.s.zeilen[anfang - 1].role !== "user") anfang--;
  return v.alle.some((g) => g.i >= anfang && g.i < ende && gleichesThema(g.thema, t) && istAntwort(aktuell, g.thema));
}

/** Die Fragen dieses Texts, die jetzt keiner stellen soll. */
export function gesperrteFragen(text: string, stand: FrageStand, jetzt: Date, opt: TorOptionen = {}): GestricheneFrage[] {
  const fragen = teilfragen(text);
  if (fragen.length === 0) return [];
  const v = vorbereitet(stand, jetzt, opt);
  const out: GestricheneFrage[] = [];
  for (const f of fragen) {
    // «Meld dich mit den Symptomen (Fieber? Husten?)»: ein Teil einer Klammer laesst sich nicht herausnehmen.
    if (f.text.split("(").length !== f.text.split(")").length) continue;
    const t = themaDer(f, v, jetzt.getTime(), opt.einheit);
    // Im Chat ist eine Frage ohne Zustand Teil des Gespraechs.
    if (opt.aktuell != null && (t.feld === null || !ZUSTAND.has(t.feld) || gehoertDazu(t, v, opt.aktuell))) continue;
    const s = sperreFuer(t, v, jetzt);
    if (s) out.push({ frage: f.text, feld: t.feld, grund: s.grund });
  }
  return out;
}

/** So viel Text muss ohne die Frage noch dastehen. */
const GEHALT_ZEICHEN = 40;
const hatGehalt = (text: string): boolean => stelltFrage(text) || ohneMarker(text).replace(/[^a-zäöüA-ZÄÖÜ]/g, "").length >= GEHALT_ZEICHEN;

/**
 * Dieselbe Nachricht ohne die gesperrten Fragen. Bleibt nichts von Gehalt: eine Nachricht von sich aus
 * entfaellt (leerer Text), eine Antwort im Chat bleibt, wie sie ist.
 */
export function ohneGesperrte(text: string, stand: FrageStand, jetzt: Date, opt: TorOptionen = {}): { text: string; gestrichen: GestricheneFrage[] } {
  const gestrichen = gesperrteFragen(text, stand, jetzt, opt);
  if (gestrichen.length === 0) return { text, gestrichen };
  const weg = new Set(gestrichen.map((g) => g.frage));
  const rest = ohneFragen(text, (t) => weg.has(t.text));
  if (hatGehalt(rest)) return { text: rest, gestrichen };
  return opt.aktuell != null ? { text, gestrichen: [] } : { text: "", gestrichen };
}

/** Ist eine Frage nach dieser Stelle jetzt gesperrt? Fuer den Code, der die eine Frage selbst waehlt. */
export const beschwerdeGesperrt = (ort: string, stand: FrageStand, jetzt: Date): Sperre | null =>
  sperreFuer({ feld: BESCHWERDE_FELD, stellen: stellenIm(ort), einheit: null, text: ort }, vorbereitet(stand, jetzt, {}), jetzt);

/** Dasselbe fuer die Frage nach der Krankheit. */
export const krankheitGesperrt = (stand: FrageStand, jetzt: Date): Sperre | null =>
  sperreFuer({ feld: KRANK_FELD, stellen: KEINE, einheit: null, text: "" }, vorbereitet(stand, jetzt, {}), jetzt);

// ── FUER DAS MODELL ─────────────────────────────────────────────────────────

const NAMEN: Record<string, string> = {
  [KRANK_FELD]: "der Krankheit",
  [RPE_FELD]: "der Anstrengung der letzten Einheit",
  [MORGEN_FELD]: "Muedigkeit, Muskelkater, Stress und Motivation",
  [SCHLAF_FELD]: "dem Schlaf",
};
const STELLEN_NAMEN: Record<string, string> = {
  ruecken: "Rücken",
  huefte: "Hüfte",
  gesaess: "Gesäss",
  oberschenkelVorne: "Oberschenkel vorne",
  oberschenkelHinten: "Oberschenkel hinten",
  oberschenkelInnen: "Oberschenkel innen",
  warnzeichen: "Warnzeichen",
};
const stellenName = (s: string): string => STELLEN_NAMEN[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

const GRUND_TEXT: Record<Sperrgrund, (wann: string) => string> = {
  besprochen: (w) => `${w} hat er davon geschrieben`,
  heute: (w) => `${w} schon gefragt`,
  beantwortet: (w) => `beantwortet ${w}`,
  ruht: (w) => `seit ${w} ohne Antwort, die Frage ruht`,
};
/** So weit zurueck stehen Fragen in der Liste fuers Modell. Geprueft wird weiter zurueck. */
const LISTE_TAGE = 7;

/** Wonach die naechste Nachricht nicht fragen soll, eine Zeile je Thema. */
export function gesperrteThemen(stand: FrageStand, jetzt: Date, opt: TorOptionen = {}): string[] {
  const v = vorbereitet(stand, jetzt, opt);
  const heute = zonenTeile(jetzt, v.s.zone).iso;
  const wann = (ms: number): string => {
    const t = zonenTeile(new Date(ms), v.s.zone);
    const uhr = `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
    return t.iso === heute ? `heute ${uhr}` : t.iso === shiftIsoDate(heute, -1) ? `gestern ${uhr}` : `${t.iso.slice(8, 10)}.${t.iso.slice(5, 7)}.`;
  };
  const kandidaten: Thema[] = offeneBeschwerden(v.liste).map((b) => ({ feld: BESCHWERDE_FELD, stellen: b.art === "warnzeichen" ? new Set([WARNZEICHEN]) : koerperStellen(b.ort), einheit: null, text: b.ort }));
  for (const g of [...v.alle].reverse()) {
    if (g.thema.feld === null || !ZUSTAND.has(g.thema.feld) || jetzt.getTime() - g.am > LISTE_TAGE * TAG) continue;
    if (!kandidaten.some((k) => gleichesThema(k, g.thema))) kandidaten.push(g.thema);
  }
  // Beim Empfinden zaehlt nur die Einheit, um die es jetzt ginge.
  const jetzige = opt.einheit ?? gemeinteEinheit("", v, jetzt.getTime());
  const zeilen: string[] = [];
  for (const t of kandidaten) {
    if (t.feld === RPE_FELD && t.einheit !== jetzige) continue;
    if (opt.aktuell != null && gehoertDazu(t, v, opt.aktuell)) continue;
    const s = sperreFuer(t, v, jetzt);
    if (!s) continue;
    const was = t.feld === BESCHWERDE_FELD ? (t.stellen.size > 0 ? `der Stelle ${[...t.stellen].map(stellenName).join(", ")}` : "Beschwerden") : NAMEN[t.feld!];
    zeilen.push(`${was} (${GRUND_TEXT[s.grund](wann(s.seit))})`);
  }
  return zeilen;
}
